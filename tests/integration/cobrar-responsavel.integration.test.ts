/**
 * Fase 4b-1, "Cobrar responsável": a função `cobrar_responsavel` decide quem cobra quem, em que item e quantas vezes, no banco.
 * Aqui: perfil permitido e negado, estado do item, responsável sem conta, limite de uma cobrança por item a cada 24 horas, o evento
 * no histórico e o aviso ao cobrado (e a ninguém mais). Análise: docs/analises/fase4-cobrar-responsavel.md.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { enviarEmail } from "@/lib/email";
import { avisarCobranca, cobrarResponsavel } from "@/lib/cobranca";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

vi.mock("@/lib/email", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/email")>();
  return { ...original, enviarEmail: vi.fn(async () => {}) };
});

const ATRASADO = new Date("2026-11-20T00:00:00.000Z");
const SEM_PERMISSAO = /Sem permissão para cobrar neste item\./;

let projetoA: string;
let projetoB: string;
let empresaId: string;
let admin: ContextoUsuario;
let outroAdmin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let segundoExterno: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], clienteId?: string) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, clienteId, email: `${nome}@cobranca.teste` } });
  return { usuarioId: id, perfil };
}

async function tarefa(nome: string, dados: Record<string, unknown> = {}, projetoId = projetoA) {
  return (await ownerDb.tarefa.create({ data: { projetoId, nome, prazo: ATRASADO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.usuarioId, ...dados } })).id;
}

const eventosDe = (itemId: string) => ownerDb.historicoItem.findMany({
  where: { evento: "COBRANCA", OR: [{ tarefaId: itemId }, { subtarefaId: itemId }] }, orderBy: { criadoEm: "asc" },
});
const avisosDe = (ctx: ContextoUsuario) => ownerDb.notificacao.findMany({ where: { evento: "COBRANCA", usuarioId: ctx.usuarioId } });

/** Cobra e avisa, como a ação do servidor faz. */
async function cobrar(ctx: ContextoUsuario, tipo: "TAREFA" | "SUBTAREFA", itemId: string) {
  const cobrados = await cobrarResponsavel(ctx, tipo, itemId);
  await avisarCobranca(cobrados, itemId);
  return cobrados;
}

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Cobrança", segmento: "Teste", origemContato: "Teste" } });
  empresaId = empresa.id;
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresaId, nome: "Projeto A" } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresaId, nome: "Projeto B" } })).id;
  [admin, outroAdmin, interno, internoAlheio, externo, segundoExterno, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("outro-admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"), usuario("segundo-externo", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", empresaId),
  ]);
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
  ] });
});

beforeEach(async () => {
  await ownerDb.notificacao.deleteMany({ where: { evento: "COBRANCA" } });
  vi.mocked(enviarEmail).mockClear();
});

afterAll(async () => {
  await ownerDb.notificacao.deleteMany({ where: { evento: "COBRANCA" } });
  await limparFixtures();
  await fecharConexoes();
});

describe("quem cobra quem", () => {
  it("a administração cobra o externo da tarefa: o evento vai para o histórico e só ele recebe o aviso", async () => {
    const id = await tarefa("Tarefa da administração");
    const cobrados = await cobrar(admin, "TAREFA", id);

    expect(cobrados).toHaveLength(1);
    expect(cobrados[0]).toMatchObject({ destinatario_id: externo.usuarioId, destinatario_nome: "externo", autor_nome: "admin", titulo_do_item: "Tarefa da administração", subtarefa_id: null });
    const [evento] = await eventosDe(id);
    expect(evento).toMatchObject({ autorId: admin.usuarioId, autorNome: "admin", depois: "externo", antes: null });

    const [aviso] = await avisosDe(externo);
    expect(aviso).toMatchObject({ titulo: "Cobrança: Tarefa da administração", url: `/minhas-tarefas/${id}`, entidadeId: id });
    expect(aviso.mensagem).toContain("admin pede uma atualização");
    expect(aviso.mensagem).toMatch(/Prazo: 20\/11\/2026 \(atrasado há \d+ dias\)\./);
    for (const ctx of [admin, outroAdmin, interno, internoAlheio, segundoExterno, cliente]) {
      expect(await avisosDe(ctx), `avisos de ${ctx.perfil}`).toHaveLength(0);
    }
    expect(vi.mocked(enviarEmail)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(enviarEmail).mock.calls[0][0].to).toBe("externo@cobranca.teste");
  });

  it("a subtarefa é cobrada pelo atribuído, e o aviso abre a subtarefa", async () => {
    const id = await tarefa("Tarefa com subtarefa", { responsavelUsuarioId: null });
    const subtarefa = (await ownerDb.subtarefa.create({ data: { tarefaId: id, titulo: "Foto do depósito", prazo: ATRASADO, atribuidoAUsuarioId: segundoExterno.usuarioId } })).id;

    const cobrados = await cobrar(admin, "SUBTAREFA", subtarefa);
    expect(cobrados.map((c) => c.destinatario_id)).toEqual([segundoExterno.usuarioId]);
    expect((await eventosDe(subtarefa))[0]).toMatchObject({ subtarefaId: subtarefa, tarefaId: null, depois: "segundo-externo" });
    expect((await avisosDe(segundoExterno))[0].url).toBe(`/minhas-tarefas/${id}?subtarefa=${subtarefa}`);
  });

  it("o interno atribuído ao projeto cobra o externo e também a administração", async () => {
    const doExterno = await tarefa("Tarefa do externo");
    expect((await cobrar(interno, "TAREFA", doExterno)).map((c) => c.destinatario_id)).toEqual([externo.usuarioId]);
    expect((await eventosDe(doExterno))[0]).toMatchObject({ autorId: interno.usuarioId, autorNome: "interno" });

    const daAdministracao = await tarefa("Tarefa da administração, cobrada pelo interno", { responsavelUsuarioId: outroAdmin.usuarioId });
    expect((await cobrar(interno, "TAREFA", daAdministracao)).map((c) => c.destinatario_id)).toEqual([outroAdmin.usuarioId]);
    expect((await avisosDe(outroAdmin))[0].url).toBe(`/tarefas/${daAdministracao}`);
  });

  it("quem não pode recebe o mesmo erro: interno de outro projeto, externo, cliente e item que não existe", async () => {
    const id = await tarefa("Tarefa só do projeto A");
    for (const ctx of [internoAlheio, externo, segundoExterno, cliente]) {
      await expect(cobrarResponsavel(ctx, "TAREFA", id), ctx.perfil).rejects.toThrow(SEM_PERMISSAO);
    }
    await expect(cobrarResponsavel(admin, "TAREFA", "id-que-nao-existe")).rejects.toThrow(SEM_PERMISSAO);
    await expect(cobrarResponsavel(interno, "SUBTAREFA", "id-que-nao-existe")).rejects.toThrow(SEM_PERMISSAO);
    expect(await eventosDe(id)).toHaveLength(0);
    expect(await ownerDb.notificacao.count({ where: { evento: "COBRANCA" } })).toBe(0);
  });

  it("ninguém cobra a si mesmo, e pessoa sem conta não é cobrada", async () => {
    const doProprioAdmin = await tarefa("Tarefa do próprio admin", { responsavelUsuarioId: admin.usuarioId });
    await expect(cobrarResponsavel(admin, "TAREFA", doProprioAdmin)).rejects.toThrow(/não tem responsável com acesso ao sistema/);

    const pessoa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresaId, nome: "Prestador sem conta", temAcesso: false } });
    const semConta = await tarefa("Tarefa do prestador", { responsavelUsuarioId: null, responsavelId: pessoa.id });
    await expect(cobrarResponsavel(admin, "TAREFA", semConta)).rejects.toThrow(/não tem responsável com acesso ao sistema/);
    expect(await eventosDe(doProprioAdmin)).toHaveLength(0);
    expect(await eventosDe(semConta)).toHaveLength(0);
  });

  it("com dois responsáveis, os dois são cobrados e cada um tem o seu evento", async () => {
    const id = await tarefa("Tarefa de dois responsáveis");
    await ownerDb.atribuicao.create({ data: { usuarioId: segundoExterno.usuarioId, entidadeTipo: "TAREFA", entidadeId: id } });
    const cobrados = await cobrar(admin, "TAREFA", id);
    expect(cobrados.map((c) => c.destinatario_nome).sort()).toEqual(["externo", "segundo-externo"]);
    expect((await eventosDe(id)).map((e) => e.depois).sort()).toEqual(["externo", "segundo-externo"]);
    expect(await avisosDe(externo)).toHaveLength(1);
    expect(await avisosDe(segundoExterno)).toHaveLength(1);
  });
});

describe("estado do item", () => {
  it("item concluído, cancelado ou desativado não é cobrado", async () => {
    const concluida = await tarefa("Concluída", { status: "CONCLUIDO" });
    const cancelada = await tarefa("Cancelada", { status: "CANCELADO" });
    const desativada = await tarefa("Desativada", { ativo: false });
    for (const id of [concluida, cancelada, desativada]) {
      await expect(cobrarResponsavel(admin, "TAREFA", id)).rejects.toThrow(/Este item está fechado/);
      expect(await eventosDe(id)).toHaveLength(0);
    }
  });

  it("item em conferência não é cobrado: a próxima resposta é da equipe", async () => {
    const id = await tarefa("Em conferência");
    // A quantidade de arquivos é mantida pelo banco: o arquivo anexado ao envio é que coloca o item em conferência.
    const envio = await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: id, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", statusAnterior: "EM_ANDAMENTO" } });
    await ownerDb.arquivoComprovante.create({ data: { tarefaId: id, solicitacaoId: envio.id, chave: `cobranca/${id}.pdf`, nomeOriginal: "laudo.pdf", tipo: "application/pdf", tamanhoBytes: 10, enviadoPorId: externo.usuarioId, enviadoPorNome: "externo" } });
    await expect(cobrarResponsavel(admin, "TAREFA", id)).rejects.toThrow(/em conferência/);
    expect(await eventosDe(id)).toHaveLength(0);
  });
});

describe("limite de uma cobrança por item a cada 24 horas", () => {
  it("a segunda cobrança do mesmo item é recusada, mesmo vinda de outra pessoa, e a de outro item passa", async () => {
    const id = await tarefa("Item cobrado uma vez");
    const outra = await tarefa("Outro item");
    await cobrar(admin, "TAREFA", id);
    await expect(cobrarResponsavel(admin, "TAREFA", id)).rejects.toThrow(/Este item já foi cobrado às \d{2}:\d{2} por admin\. Uma nova cobrança só é possível depois de 24 horas\./);
    await expect(cobrarResponsavel(interno, "TAREFA", id)).rejects.toThrow(/já foi cobrado/);
    expect(await eventosDe(id)).toHaveLength(1);
    expect(await avisosDe(externo)).toHaveLength(1);

    await expect(cobrar(admin, "TAREFA", outra)).resolves.toHaveLength(1);
  });

  it("a subtarefa tem limite próprio, separado da tarefa", async () => {
    const id = await tarefa("Tarefa e subtarefa");
    const subtarefa = (await ownerDb.subtarefa.create({ data: { tarefaId: id, titulo: "Subtarefa cobrada", prazo: ATRASADO, atribuidoAUsuarioId: externo.usuarioId } })).id;
    await cobrarResponsavel(admin, "TAREFA", id);
    await expect(cobrarResponsavel(admin, "SUBTAREFA", subtarefa)).resolves.toHaveLength(1);
    await expect(cobrarResponsavel(admin, "SUBTAREFA", subtarefa)).rejects.toThrow(/já foi cobrado/);
  });

  it("depois de 24 horas a cobrança volta a ser possível; com 23 horas ainda não", async () => {
    const antiga = await tarefa("Cobrada há 25 horas");
    const recente = await tarefa("Cobrada há 23 horas");
    const horasAtras = (horas: number) => new Date(Date.now() - horas * 3_600_000);
    await ownerDb.historicoItem.create({ data: { tarefaId: antiga, evento: "COBRANCA", autorNome: "Talita", depois: "externo", criadoEm: horasAtras(25) } });
    await ownerDb.historicoItem.create({ data: { tarefaId: recente, evento: "COBRANCA", autorNome: "Talita", depois: "externo", criadoEm: horasAtras(23) } });

    await expect(cobrarResponsavel(admin, "TAREFA", antiga)).resolves.toHaveLength(1);
    await expect(cobrarResponsavel(admin, "TAREFA", recente)).rejects.toThrow(/por Talita/);
  });

  it("duas cobranças ao mesmo tempo: só uma passa", async () => {
    const id = await tarefa("Cobranças simultâneas");
    const resultados = await Promise.allSettled([cobrarResponsavel(admin, "TAREFA", id), cobrarResponsavel(outroAdmin, "TAREFA", id)]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(resultados.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(await eventosDe(id)).toHaveLength(1);
  });
});

describe("registro e permissão no banco", () => {
  it("a aplicação não grava o evento COBRANCA direto na tabela nem executa a função de registro", async () => {
    const id = await tarefa("Sem atalho");
    await expect(comoUsuario(admin, (tx) => tx.historicoItem.create({ data: { tarefaId: id, evento: "COBRANCA", autorNome: "admin" } }))).rejects.toThrow();
    await expect(comoUsuario(admin, (tx) => tx.$executeRaw`SELECT registrar_alteracao_automatica('TAREFA', ${id}, 'COBRANCA', NULL, 'x')`)).rejects.toThrow();
    expect(await eventosDe(id)).toHaveLength(0);
  });

  it("o evento COBRANCA lido pelo histórico: a administração e o interno do projeto veem; interno alheio e externo, não", async () => {
    const id = await tarefa("Cobrança lida");
    await cobrar(admin, "TAREFA", id);
    const ler = (ctx: ContextoUsuario) => comoUsuario(ctx, (tx) => tx.historicoItem.count({ where: { tarefaId: id, evento: "COBRANCA" } }));
    expect(await ler(admin)).toBe(1);
    expect(await ler(interno)).toBe(1);
    expect(await ler(internoAlheio)).toBe(0);
    expect(await ler(externo)).toBe(0);
    expect(await ler(cliente)).toBe(0);
  });

  it("a função é só da role da aplicação: fora dela, a role pública não executa", async () => {
    const [{ publico }] = await ownerDb.$queryRaw<{ publico: boolean }[]>`SELECT has_function_privilege('public', 'cobrar_responsavel(text, text)', 'EXECUTE') AS publico`;
    expect(publico).toBe(false);
  });
});
