import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appDb, comoUsuario, fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";
import { GET } from "@/app/api/jobs/notificacoes-prazo/route";
import { enviarEmail } from "@/lib/email";
import { listarProjetosPortal } from "@/lib/portal-cliente";

vi.mock("@/lib/email", () => ({ enviarEmail: vi.fn() }));
const email = vi.mocked(enviarEmail);
const primeiroDia = "2027-01-04T11:00:00Z"; // 08:00 em Brasília
const referencia = new Date("2026-12-01");
const segredo = "segredo-do-cron-do-resumo";
let preferenciasOriginais: Awaited<ReturnType<typeof ownerDb.preferenciaNotificacao.findMany>>;
let configOriginal: { horarioEnvio: number; ultimoSucessoPrazoEm: Date | null; ultimoSucessoResumoMensalEm: Date | null };

function chamarCron(agora = primeiroDia, autorizado = true) {
  vi.setSystemTime(new Date(agora));
  return GET(new Request("https://app.teste/api/jobs/notificacoes-prazo", {
    headers: autorizado ? { authorization: `Bearer ${segredo}` } : {},
  }));
}

function preferencia(perfil: "ADMIN" | "CLIENTE", ligado: boolean) {
  return ownerDb.preferenciaNotificacao.update({
    where: { perfil_evento: { perfil, evento: "RESUMO_MENSAL" } },
    data: { email: ligado },
  });
}

async function cadastrarCliente(nome: string, ativo = true) {
  const cliente = await ownerDb.cliente.create({ data: { razaoSocial: nome, segmento: "Teste", origemContato: "Teste", ativo } });
  const conta = await ownerDb.usuario.create({
    data: { nome, email: `${cliente.id}@teste.local`, perfil: "CLIENTE", clienteId: cliente.id },
  });
  return { cliente, conta, ctx: { usuarioId: conta.id, perfil: "CLIENTE" as const } };
}

beforeAll(async () => {
  preferenciasOriginais = await ownerDb.preferenciaNotificacao.findMany({ where: { evento: "RESUMO_MENSAL" } });
  configOriginal = await ownerDb.configuracaoNotificacao.findUniqueOrThrow({
    where: { id: 1 },
    select: { horarioEnvio: true, ultimoSucessoPrazoEm: true, ultimoSucessoResumoMensalEm: true },
  });
});

beforeEach(async () => {
  await limparFixtures();
  await preferencia("CLIENTE", true);
  await preferencia("ADMIN", false);
  await ownerDb.configuracaoNotificacao.update({
    where: { id: 1 },
    data: { horarioEnvio: 8, ultimoSucessoPrazoEm: new Date(primeiroDia), ultimoSucessoResumoMensalEm: null },
  });
  vi.stubEnv("CRON_SECRET", segredo);
  vi.useFakeTimers({ toFake: ["Date"] });
  email.mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await limparFixtures();
});

afterAll(async () => {
  for (const { id, email: ligado } of preferenciasOriginais) {
    await ownerDb.preferenciaNotificacao.update({ where: { id }, data: { email: ligado } });
  }
  await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: configOriginal });
  await fecharConexoes();
});

describe("Fase 6.2 — resumo mensal", () => {
  it("gera só no dia e horário aprovados, pelo cron autenticado", async () => {
    await cadastrarCliente("Empresa A");
    expect((await chamarCron(primeiroDia, false)).status).toBe(401);
    expect(await (await chamarCron("2027-01-04T10:59:00Z")).json()).toEqual({ status: "AGUARDANDO" });
    expect(email).not.toHaveBeenCalled();
    expect(await (await chamarCron()).json()).toMatchObject({
      status: "SUCESSO", resumoMensal: { resumos: 1, emailsEnviados: 1, falhas: 0 },
    });
    expect(await (await chamarCron("2027-01-04T12:00:00Z")).json()).toEqual({ status: "AGUARDANDO" });
    const diaSeguinte = await chamarCron("2027-01-05T12:00:00Z");
    expect(await diaSeguinte.json()).not.toHaveProperty("resumoMensal");
    expect(email).toHaveBeenCalledOnce();
  });

  it("reproduz o escopo do portal e leva somente as datas e os campos aprovados", async () => {
    const { cliente, conta, ctx } = await cadastrarCliente("Empresa <A>");
    const outra = await cadastrarCliente("Empresa B");
    const projeto = await ownerDb.projeto.create({
      data: {
        clienteId: cliente.id, nome: "Licença <teste>", status: "EM_ANDAMENTO",
        dataPrevistaConclusao: new Date("2027-01-25"), descricao: "DESCRICAO_INTERNA",
        valorContratado: { create: { valorContratado: 99999 } },
      },
    });
    await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "PROJETO_DESATIVADO", ativo: false } });
    await ownerDb.projeto.create({ data: { clienteId: outra.cliente.id, nome: "PROJETO_DE_OUTRA_EMPRESA" } });
    const concluida = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Entrega de dezembro", status: "CONCLUIDO" } });
    const janeiro = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Entrega de janeiro", status: "CONCLUIDO" } });
    const legada = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Entrega legada", status: "CONCLUIDO" } });
    await ownerDb.historicoItem.createMany({ data: [
      { tarefaId: concluida.id, evento: "STATUS", depois: "Concluído", autorNome: "COORDENADOR_PRIVADO", criadoEm: new Date("2027-01-01T02:50:00Z") },
      { tarefaId: janeiro.id, evento: "STATUS", depois: "Concluído", autorNome: "COORDENADOR_PRIVADO", criadoEm: new Date("2027-01-01T03:00:00Z") },
    ] });
    const pedido = await ownerDb.solicitacaoConclusao.create({
      data: { tarefaId: legada.id, solicitadoPorNome: "COORDENADOR_PRIVADO", statusAnterior: "EM_ANDAMENTO" },
    });
    const admin = await ownerDb.usuario.create({ data: { nome: "Administração", email: "historico@teste.local", perfil: "ADMIN" } });
    await comoUsuario({ usuarioId: admin.id, perfil: "ADMIN" }, (tx) => tx.solicitacaoConclusao.update({
      where: { id: pedido.id },
      data: {
        status: "APROVADA", decididoPorId: admin.id, decididoPorNome: admin.nome,
        decididoEm: new Date("2026-12-15T13:00:00Z"), comentarioDecisao: "COMENTARIO_INTERNO",
      },
    }));
    await ownerDb.tarefa.createMany({ data: [
      { projetoId: projeto.id, nome: "Vencimento próximo", status: "EM_ANDAMENTO", prazo: new Date("2027-01-07") },
      { projetoId: projeto.id, nome: "TAREFA_DESATIVADA", ativo: false, prazo: new Date("2027-01-08") },
      { projetoId: projeto.id, nome: "Fora da janela", prazo: new Date("2027-02-03") },
      { projetoId: projeto.id, nome: "Entrega sem data comprovada", status: "CONCLUIDO" },
    ] });
    const portal = await listarProjetosPortal(ctx);

    expect((await chamarCron()).status).toBe(200);
    const resumo = await ownerDb.resumoMensal.findUniqueOrThrow({ where: { clienteId_mes: { clienteId: cliente.id, mes: referencia } } });
    expect(resumo.enviadoEm).not.toBeNull();
    expect(resumo.dados).toEqual({
      empresa: "Empresa <A>",
      mes: "2026-12-01",
      projetos: portal.map(({ nome, status, conclusao }) => ({ nome, status, concluidas: conclusao.concluidas, total: conclusao.total })),
      entregas: [
        { projeto: projeto.nome, tarefa: "Entrega legada", data: "2026-12-15" },
        { projeto: projeto.nome, tarefa: "Entrega de dezembro", data: "2026-12-31" },
      ],
      vencimentos: [
        { projeto: projeto.nome, tarefa: "Vencimento próximo", data: "2027-01-07" },
        { projeto: projeto.nome, tarefa: null, data: "2027-01-25" },
      ],
    });
    expect(await ownerDb.notificacao.count({ where: { evento: "RESUMO_MENSAL" } })).toBe(0);
    const mensagem = email.mock.calls.map(([dados]) => dados).find(({ to }) => to === conta.email);
    expect(mensagem).toMatchObject({ subject: "Resumo mensal de projetos · dezembro de 2026" });
    expect(mensagem?.html).toContain("Licença &lt;teste&gt;");
    expect(mensagem?.html).toContain("Empresa &lt;A&gt;");
    expect(mensagem?.html).toMatch(/href="https?:\/\/[^"]+\/portal"/);
    expect(mensagem?.html).not.toMatch(/PROJETO_DESATIVADO|PROJETO_DE_OUTRA_EMPRESA|TAREFA_DESATIVADA|Entrega de janeiro|Entrega sem data comprovada|99999|COMENTARIO_INTERNO|DESCRICAO_INTERNA|COORDENADOR_PRIVADO/);
  });

  it("envia por conta ativa, guarda um resumo por empresa e envia cópia só à administração habilitada", async () => {
    const { cliente, conta } = await cadastrarCliente("Empresa A");
    const { conta: clienteInativo } = await cadastrarCliente("Empresa desativada", false);
    const outraConta = await ownerDb.usuario.create({
      data: { nome: "Segunda conta", email: "segunda@teste.local", perfil: "CLIENTE", clienteId: cliente.id },
    });
    await ownerDb.usuario.createMany({ data: [
      { nome: "Desativada", email: "desativada@teste.local", perfil: "CLIENTE", clienteId: cliente.id, ativo: false },
      { nome: "Interno", email: "interno@teste.local", perfil: "ADMIN_INTERNO" },
      { nome: "Administração", email: "admin@teste.local", perfil: "ADMIN" },
    ] });
    await preferencia("ADMIN", true);

    expect((await chamarCron()).status).toBe(200);
    expect(email.mock.calls.map(([dados]) => dados.to).sort()).toEqual([conta.email, outraConta.email, "admin@teste.local"].sort());
    expect(email.mock.calls.map(([dados]) => dados.to)).not.toContain(clienteInativo.email);
    expect(email.mock.calls.find(([dados]) => dados.to === "admin@teste.local")?.[0].html).toContain("Cópia do resumo de Empresa A.");
    expect(await ownerDb.resumoMensal.count()).toBe(1);
    expect(await ownerDb.envioResumoMensal.count({ where: { enviadoEm: { not: null } } })).toBe(3);
  });

  it("trata a preferência do cliente como condição para o resumo e suas cópias", async () => {
    await cadastrarCliente("Empresa A");
    await ownerDb.usuario.create({ data: { nome: "Administração", email: "admin@teste.local", perfil: "ADMIN" } });
    await preferencia("CLIENTE", false);
    await preferencia("ADMIN", true);

    expect((await chamarCron()).status).toBe(200);
    expect(email).not.toHaveBeenCalled();
    expect(await ownerDb.resumoMensal.count()).toBe(0);
  });

  it("repete a falha na hora seguinte sem repetir a entrega bem-sucedida ou alterar o conteúdo", async () => {
    const { cliente, conta, ctx } = await cadastrarCliente("Empresa que tenta novamente");
    const outra = await cadastrarCliente("Empresa com envio concluído");
    email.mockImplementation(async ({ to }) => {
      if (to === conta.email) throw new Error("Falha simulada");
    });

    const primeira = await chamarCron();
    expect(primeira.status).toBe(500);
    expect(await primeira.json()).toMatchObject({ status: "FALHA", resumoMensal: { resumos: 1, emailsEnviados: 1, falhas: 1 } });
    expect(await comoUsuario(ctx, (tx) => tx.resumoMensal.count())).toBe(0);
    const primeiraTentativa = email.mock.calls.find(([dados]) => dados.to === conta.email)?.[0];
    expect(primeiraTentativa?.idempotencyKey).toBeTruthy();
    await ownerDb.cliente.update({ where: { id: cliente.id }, data: { razaoSocial: "Nome alterado após a primeira tentativa" } });
    email.mockReset().mockResolvedValue(undefined);

    const segunda = await chamarCron("2027-01-04T12:00:00Z");
    expect(segunda.status).toBe(200);
    expect(email).toHaveBeenCalledExactlyOnceWith(primeiraTentativa);
    expect(await comoUsuario(ctx, (tx) => tx.resumoMensal.count())).toBe(1);
    expect(await comoUsuario(outra.ctx, (tx) => tx.resumoMensal.count())).toBe(1);
  });

  it("registra um resumo mesmo com chamadas concorrentes e reusa a chave da entrega", async () => {
    await cadastrarCliente("Empresa concorrente");
    const aceitos = new Set<string>();
    email.mockImplementation(async ({ idempotencyKey }) => {
      expect(idempotencyKey).toBeTruthy();
      aceitos.add(idempotencyKey!);
    });
    const respostas = await Promise.all([chamarCron(), chamarCron()]);
    expect(respostas.every((resposta) => resposta.ok)).toBe(true);
    expect(aceitos.size).toBe(1);
    expect(await ownerDb.resumoMensal.count()).toBe(1);
    expect(await ownerDb.envioResumoMensal.count({ where: { enviadoEm: { not: null } } })).toBe(1);
  });

  it("permite leitura ao próprio cliente e à administração, com os registros individuais restritos ao job", async () => {
    const { ctx, cliente } = await cadastrarCliente("Empresa A");
    const outra = await cadastrarCliente("Empresa B");
    const admin = await ownerDb.usuario.create({ data: { nome: "Administração", email: "admin@teste.local", perfil: "ADMIN" } });
    const interno = await ownerDb.usuario.create({ data: { nome: "Interno", email: "interno@teste.local", perfil: "ADMIN_INTERNO" } });
    expect((await chamarCron()).status).toBe(200);
    expect(await comoUsuario(ctx, (tx) => tx.resumoMensal.findMany({ select: { clienteId: true } }))).toEqual([{ clienteId: cliente.id }]);
    expect(await comoUsuario(outra.ctx, (tx) => tx.resumoMensal.findMany({ select: { clienteId: true } }))).toEqual([{ clienteId: outra.cliente.id }]);
    expect(await comoUsuario({ usuarioId: admin.id, perfil: "ADMIN" }, (tx) => tx.resumoMensal.count())).toBe(2);
    expect(await comoUsuario({ usuarioId: interno.id, perfil: "ADMIN_INTERNO" }, (tx) => tx.resumoMensal.count())).toBe(0);
    expect(await appDb.resumoMensal.count()).toBe(0);
    await expect(comoUsuario(ctx, (tx) => tx.$executeRaw`UPDATE "resumos_mensais" SET "dados" = '{}'::jsonb`)).rejects.toMatchObject({ code: "P2010" });
    await expect(comoUsuario({ usuarioId: admin.id, perfil: "ADMIN" }, (tx) => tx.$queryRaw`SELECT * FROM "envios_resumos_mensais"`)).rejects.toMatchObject({ code: "P2010" });
  });
});
