/** RF-022/RF-023 — preferências por canal, menções e evento de atribuição recebida. */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventoNotificacao, type Perfil } from "@prisma/client";

vi.mock("@/lib/email", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/email")>();
  return { ...mod, enviarEmail: vi.fn(async () => {}) };
});

import { enviarEmail } from "@/lib/email";
import { adicionarAtribuicao } from "@/lib/usuarios";
import { criarSubtarefa, criarTarefa } from "@/lib/projetos-tarefas";
import { listarUsuariosMencionaveis } from "@/lib/comentarios";
import { atualizarPreferenciaNotificacao, buscarStatusJobPrazo, contarNotificacoesNaoLidas, dispararEventoNotificacao, dispararNotificacaoAtribuicaoRecebida, dispararNotificacoesMencaoComentario, dispararReguaDePrazo, executarJobPrazo, listarAdministradoresAtivos } from "@/lib/notificacoes";
import { fecharConexoes, limparFixtures, ownerDb, appDb } from "./setup/helpers";
import { GET } from "@/app/api/jobs/notificacoes-prazo/route";

let adminId = "";
let externoId = "";
let tarefaId = "";
let clienteId = "";

async function preferencia(perfil: Perfil, evento: EventoNotificacao, email: boolean, inApp: boolean) {
  await ownerDb.preferenciaNotificacao.update({ where: { perfil_evento: { perfil, evento } }, data: { email, inApp } });
}

beforeEach(async () => {
  await ownerDb.registroEnvioPrazo.deleteMany();
  await ownerDb.notificacao.deleteMany();
  await limparFixtures();
  vi.clearAllMocks();
  // Régua no padrão e já iniciada (sem a escalada agregada da primeira execução), sem sucesso anterior do cron.
  await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: {
    diasAntecedenciaPadrao: 7, lembreteVespera: true, avisoAtrasoACadaDias: 3, escalarAdminAposDias: 3, horarioEnvio: 8,
    reguaIniciadaEm: new Date("2026-01-01T00:00:00.000Z"), ultimoSucessoPrazoEm: null,
  } });
  const admin = await ownerDb.usuario.create({ data: { nome: "Talita RF022", email: "talita.rf022@teste.local", perfil: "ADMIN" } });
  const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Cliente RF022 Ltda", cnpj: "22333444000192", segmento: "Indústria", origemContato: "Indicação" } });
  // Externo da empresa do projeto (Fase 4, empresa antes do perfil): só assim recebe itens novos.
  const externo = await ownerDb.usuario.create({ data: { nome: "Externo RF022", email: "externo.rf022@teste.local", perfil: "ADMIN_EXTERNO", pessoaEnvolvida: { create: { clienteId: cliente.id, nome: "Externo RF022" } } } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Projeto RF022" } });
  const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa RF022" } });
  adminId = admin.id;
  externoId = externo.id;
  tarefaId = tarefa.id;
  clienteId = cliente.id;
});

afterAll(async () => {
  await ownerDb.registroEnvioPrazo.deleteMany();
  await ownerDb.notificacao.deleteMany();
  await limparFixtures();
  await fecharConexoes();
});

afterEach(async () => {
  vi.useRealTimers();
  delete process.env.CRON_SECRET;
  await ownerDb.registroEnvioPrazo.deleteMany();
  await ownerDb.notificacao.deleteMany();
  await Promise.all([
    preferencia("ADMIN", "NOVO_COMENTARIO", true, true),
    preferencia("ADMIN_INTERNO", "NOVO_COMENTARIO", true, true),
    preferencia("ADMIN", "CONCLUSAO_SOLICITADA", true, true),
    preferencia("ADMIN", "PRAZO_PROXIMO", true, true),
    preferencia("ADMIN", "PRAZO_VENCIDO", true, true),
    preferencia("ADMIN_EXTERNO", "PRAZO_PROXIMO", true, true),
    preferencia("ADMIN_EXTERNO", "NOVO_COMENTARIO", true, true),
    preferencia("ADMIN_EXTERNO", "ATRIBUICAO_RECEBIDA", true, true),
    preferencia("ADMIN_EXTERNO", "CONCLUSAO_SOLICITADA", true, true),
    preferencia("ADMIN", "MENSAGEM_ITEM", true, true),
    preferencia("ADMIN_EXTERNO", "MENSAGEM_ITEM", true, true),
  ]);
  vi.clearAllMocks();
});

describe("RF-022 — canais independentes por perfil e evento", () => {
  it("conta no sino somente as notificações não lidas da conta autenticada", async () => {
    await ownerDb.notificacao.createMany({ data: [
      { usuarioId: externoId, evento: "PRAZO_PROXIMO", titulo: "Aviso externo", mensagem: "Do colaborador" },
      { usuarioId: externoId, evento: "ATRIBUICAO_RECEBIDA", titulo: "Lido", mensagem: "Já lido", lida: true },
      { usuarioId: adminId, evento: "PRAZO_PROXIMO", titulo: "Aviso ADMIN", mensagem: "De outra conta" },
    ] });

    expect(await contarNotificacoesNaoLidas({ usuarioId: externoId, perfil: "ADMIN_EXTERNO" })).toBe(1);
    expect(await contarNotificacoesNaoLidas({ usuarioId: adminId, perfil: "ADMIN" })).toBe(1);
  });

  it("permite alterar preferências só ao ADMIN", async () => {
    await atualizarPreferenciaNotificacao(
      { usuarioId: adminId, perfil: "ADMIN" },
      "ADMIN_EXTERNO",
      EventoNotificacao.PRAZO_PROXIMO,
      { email: false, inApp: true },
    );
    expect(await ownerDb.preferenciaNotificacao.findUniqueOrThrow({ where: { perfil_evento: { perfil: "ADMIN_EXTERNO", evento: "PRAZO_PROXIMO" } } })).toMatchObject({ email: false, inApp: true });
    await expect(atualizarPreferenciaNotificacao(
      { usuarioId: externoId, perfil: "ADMIN_EXTERNO" },
      "ADMIN_EXTERNO",
      EventoNotificacao.PRAZO_PROXIMO,
      { email: true, inApp: true },
    )).rejects.toThrow("Ação restrita ao Administrador.");
  });

  it("envia somente os canais ligados e respeita a opção de desligar ambos", async () => {
    await preferencia("ADMIN_EXTERNO", "PRAZO_PROXIMO", true, false);
    await dispararEventoNotificacao(EventoNotificacao.PRAZO_PROXIMO, { titulo: "Prazo", mensagem: "Aviso", usuarioIds: [externoId] });
    expect(vi.mocked(enviarEmail)).toHaveBeenCalledTimes(1);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId } })).toBe(0);

    vi.clearAllMocks();
    await preferencia("ADMIN_EXTERNO", "PRAZO_PROXIMO", false, true);
    await dispararEventoNotificacao(EventoNotificacao.PRAZO_PROXIMO, { titulo: "Prazo", mensagem: "Aviso", usuarioIds: [externoId] });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId } })).toBe(1);

    await preferencia("ADMIN_EXTERNO", "PRAZO_PROXIMO", false, false);
    await dispararEventoNotificacao(EventoNotificacao.PRAZO_PROXIMO, { titulo: "Prazo", mensagem: "Aviso", usuarioIds: [externoId] });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId } })).toBe(1);
  });

  it("aplica preferências independentes ao evento de solicitação de conclusão", async () => {
    await preferencia("ADMIN", EventoNotificacao.CONCLUSAO_SOLICITADA, false, true);
    await dispararEventoNotificacao(EventoNotificacao.CONCLUSAO_SOLICITADA, {
      titulo: "Conclusão aguardando confirmação",
      mensagem: "Pedido para Talita",
      usuarioIds: [adminId],
    });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(await ownerDb.notificacao.count({ where: { usuarioId: adminId, evento: EventoNotificacao.CONCLUSAO_SOLICITADA } })).toBe(1);

    vi.clearAllMocks();
    await preferencia("ADMIN_EXTERNO", EventoNotificacao.CONCLUSAO_SOLICITADA, true, false);
    await dispararEventoNotificacao(EventoNotificacao.CONCLUSAO_SOLICITADA, {
      titulo: "Conclusão confirmada",
      mensagem: "Resultado para colaborador",
      usuarioIds: [externoId],
    });
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId, evento: EventoNotificacao.CONCLUSAO_SOLICITADA } })).toBe(0);
  });

  it("limita e-mail e in-app à lista explícita de destinatários", async () => {
    // Desde a Fase 6.3 o externo não recebe "Novo comentário" (lista única de avisos por perfil): o teste usa a mensagem no item,
    // que vale para a administração e para o externo.
    await preferencia("ADMIN", EventoNotificacao.MENSAGEM_ITEM, true, true);
    await preferencia("ADMIN_EXTERNO", EventoNotificacao.MENSAGEM_ITEM, true, true);

    await dispararEventoNotificacao(EventoNotificacao.MENSAGEM_ITEM, {
      titulo: "Mensagem no item",
      mensagem: "Aviso restrito",
      usuarioIds: [externoId],
    });

    expect(await ownerDb.notificacao.count({ where: { usuarioId: adminId, evento: "MENSAGEM_ITEM" } })).toBe(0);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId, evento: "MENSAGEM_ITEM" } })).toBe(1);
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    expect(enviarEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "externo.rf022@teste.local" }));

    await dispararEventoNotificacao(EventoNotificacao.MENSAGEM_ITEM, {
      titulo: "Mensagem no item",
      mensagem: "Audiência vazia",
      usuarioIds: [],
    });
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    expect(await ownerDb.notificacao.count({ where: { evento: "MENSAGEM_ITEM" } })).toBe(1);
  });

  it("usa somente usuários ativos com acesso ao alvo no aviso geral de comentário", async () => {
    const clienteUsuario = await ownerDb.usuario.create({
      data: { nome: "Cliente RF022", email: "cliente.rf022@teste.local", perfil: "CLIENTE", clienteId },
    });
    const externoSemAcesso = await ownerDb.usuario.create({
      data: { nome: "Externo sem acesso RF022", email: "sem-acesso.rf022@teste.local", perfil: "ADMIN_EXTERNO" },
    });
    await ownerDb.atribuicao.create({ data: { usuarioId: externoId, entidadeTipo: "TAREFA", entidadeId: tarefaId } });
    await Promise.all([
      preferencia("ADMIN", EventoNotificacao.NOVO_COMENTARIO, false, true),
      preferencia("ADMIN_EXTERNO", EventoNotificacao.NOVO_COMENTARIO, false, true),
      preferencia("CLIENTE", EventoNotificacao.NOVO_COMENTARIO, false, true),
    ]);

    const destinatarios = await listarUsuariosMencionaveis({ usuarioId: adminId, perfil: "ADMIN" }, { tarefaId });
    const ids = destinatarios.map(({ id }) => id);
    // Fase 5.3b (decisão 8a): o cliente não lê comentários fora do portal, então não é mencionável; o aviso de
    // comentário marcado "Visível ao cliente" chega a ele por `destinatariosDoAvisoDeComentario`.
    expect(ids).not.toContain(clienteUsuario.id);
    // O externo, mesmo atribuído à tarefa, não lê comentário (a conversa dele são as mensagens do item): não é mencionável.
    expect(ids).not.toContain(externoId);
    expect(ids).not.toContain(externoSemAcesso.id);
    expect(ids).not.toContain(adminId);

    await dispararEventoNotificacao(EventoNotificacao.NOVO_COMENTARIO, {
      titulo: "Novo comentário",
      mensagem: "Aviso de comentário",
      usuarioIds: ids,
    });

    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId, evento: "NOVO_COMENTARIO" } })).toBe(0);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: clienteUsuario.id, evento: "NOVO_COMENTARIO" } })).toBe(0);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoSemAcesso.id, evento: "NOVO_COMENTARIO" } })).toBe(0);
    expect(await listarAdministradoresAtivos()).toEqual([adminId]);

    await ownerDb.cliente.update({ where: { id: clienteId }, data: { ativo: false } });
    const destinatariosAposDesativacao = await listarUsuariosMencionaveis({ usuarioId: adminId, perfil: "ADMIN" }, { tarefaId });
    expect(destinatariosAposDesativacao.map(({ id }) => id)).not.toContain(clienteUsuario.id);
  });

  it("não dispara prazo próximo para tarefa cancelada", async () => {
    await preferencia("ADMIN", EventoNotificacao.PRAZO_PROXIMO, false, true);
    const prazo = new Date("2026-10-04T00:00:00.000Z");
    const tarefaElegivel = await ownerDb.tarefa.update({
      where: { id: tarefaId },
      data: { prazo, status: "EM_ANDAMENTO" },
    });
    const projetoId = (await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaId }, select: { projetoId: true } })).projetoId;
    const tarefaCancelada = await ownerDb.tarefa.create({
      data: { projetoId, nome: "Tarefa cancelada RF022", prazo, status: "CANCELADO" },
    });

    const resultado = await dispararReguaDePrazo(new Date("2026-10-01T12:00:00.000Z"));

    expect(resultado.encontradas).toBe(1);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: adminId, evento: "PRAZO_PROXIMO", entidadeId: tarefaElegivel.id } })).toBe(1);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: adminId, evento: "PRAZO_PROXIMO", entidadeId: tarefaCancelada.id } })).toBe(0);
  });

  it("usa antecedência individual e fallback global, e o primeiro aviso não se repete no mesmo dia nem nos seguintes", async () => {
    await preferencia("ADMIN", "PRAZO_PROXIMO", true, true);
    await preferencia("ADMIN_EXTERNO", "PRAZO_PROXIMO", false, false);
    await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { diasAntecedenciaPadrao: 5 } });
    const projetoId = (await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaId }, select: { projetoId: true } })).projetoId;
    const prazo = (dias: number) => new Date(Date.UTC(2026, 9, 1 + dias, 18));
    await ownerDb.tarefa.update({ where: { id: tarefaId }, data: { prazo: prazo(2), diasAntecedencia: 2 } });
    const fallback = await ownerDb.tarefa.create({ data: { projetoId, nome: "Fallback global", prazo: prazo(5) } });
    const fora = await ownerDb.tarefa.create({ data: { projetoId, nome: "Antecedência individual", prazo: prazo(8), diasAntecedencia: 10 } });

    const primeira = await dispararReguaDePrazo(new Date("2026-10-01T12:00:00.000Z"));
    const segunda = await dispararReguaDePrazo(new Date("2026-10-01T12:00:00.000Z"));
    // No dia seguinte os três seguem na janela (dois deles longe da véspera), mas o primeiro aviso já saiu.
    const diaSeguinte = await dispararReguaDePrazo(new Date("2026-10-02T12:00:00.000Z"));

    expect(primeira.encontradas).toBe(3);
    expect(primeira.emailsEnviados).toBe(3);
    expect(primeira.inAppCriadas).toBe(3);
    expect(segunda.emailsEnviados).toBe(0);
    expect(segunda.inAppCriadas).toBe(0);
    expect(diaSeguinte.inAppCriadas).toBe(1);
    expect(await ownerDb.notificacao.findFirst({ where: { evento: "PRAZO_PROXIMO", titulo: { startsWith: "Vence amanhã" } }, select: { entidadeId: true } })).toEqual({ entidadeId: tarefaId });
    expect(await ownerDb.notificacao.count({ where: { evento: "PRAZO_PROXIMO" } })).toBe(4);
    expect(await ownerDb.notificacao.count({ where: { evento: "PRAZO_PROXIMO", entidadeId: fallback.id } })).toBe(1);
    expect(await ownerDb.registroEnvioPrazo.count()).toBe(4);
    expect(await ownerDb.notificacao.findFirst({ where: { entidadeId: fora.id } })).not.toBeNull();
    await expect(appDb.registroEnvioPrazo.count()).rejects.toThrow(/permission denied/i);
  });

  it("persiste sucesso e falha sem perder as métricas da última execução válida", async () => {
    const primeiro = await executarJobPrazo(new Date("2026-10-01T12:00:00.000Z"));
    expect(primeiro.status).toBe("SUCESSO");
    const statusSucesso = await buscarStatusJobPrazo();
    expect(statusSucesso).toMatchObject({ ultimaExecucaoPrazoStatus: "SUCESSO", ultimoSucessoPrazoTarefas: 0, ultimoSucessoPrazoEmailsEnviados: 0, ultimoSucessoPrazoInAppCriados: 0 });

    await preferencia("ADMIN", "PRAZO_PROXIMO", true, false);
    await ownerDb.tarefa.update({ where: { id: tarefaId }, data: { prazo: new Date("2026-10-02T00:00:00.000Z"), status: "EM_ANDAMENTO" } });
    vi.mocked(enviarEmail).mockRejectedValueOnce(new Error("Falha simulada do provedor"));
    const resultado = await executarJobPrazo(new Date("2026-10-01T12:00:00.000Z"));
    expect(resultado.status).toBe("FALHA");
    const statusFalha = await buscarStatusJobPrazo();
    expect(statusFalha?.ultimaExecucaoPrazoStatus).toBe("FALHA");
    expect(statusFalha?.ultimoSucessoPrazoEm).toEqual(statusSucesso?.ultimoSucessoPrazoEm);
  });

  it("protege o endpoint do cron e retorna erro quando o envio falha", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-01T12:00:00.000Z")); // 09:00 em Brasília, depois do horário padrão (08:00).
    process.env.CRON_SECRET = "x".repeat(32);
    const negada = await GET(new Request("https://app.test/api/jobs/notificacoes-prazo"));
    expect(negada.status).toBe(401);
    const invalida = await GET(new Request("https://app.test/api/jobs/notificacoes-prazo", { headers: { authorization: "Bearer incorreto" } }));
    expect(invalida.status).toBe(401);

    await preferencia("ADMIN", "PRAZO_PROXIMO", true, false);
    await ownerDb.tarefa.update({ where: { id: tarefaId }, data: { prazo: new Date("2026-10-02T00:00:00.000Z"), status: "EM_ANDAMENTO" } });
    vi.mocked(enviarEmail).mockRejectedValueOnce(new Error("Falha simulada do provedor"));
    const autorizada = await GET(new Request("https://app.test/api/jobs/notificacoes-prazo", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    expect(enviarEmail).toHaveBeenCalledOnce();
    expect(autorizada.status).toBe(500);
    delete process.env.CRON_SECRET;
  });

  it("o cron chama de hora em hora, mas a régua roda uma vez por dia a partir do horário escolhido", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    process.env.CRON_SECRET = "x".repeat(32);
    const chamar = async (instante: string) => {
      vi.setSystemTime(new Date(instante));
      const resposta = await GET(new Request("https://app.test/api/jobs/notificacoes-prazo", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
      return { status: resposta.status, corpo: await resposta.json() };
    };
    await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { horarioEnvio: 9 } });
    await ownerDb.tarefa.update({ where: { id: tarefaId }, data: { prazo: new Date("2026-10-03T00:00:00.000Z"), status: "EM_ANDAMENTO" } });

    // 08:00 em Brasília: antes do horário escolhido (09:00), nada sai.
    expect(await chamar("2026-10-01T11:00:00.000Z")).toEqual({ status: 200, corpo: { status: "AGUARDANDO" } });
    expect(await ownerDb.notificacao.count()).toBe(0);
    // 09:00: roda e avisa.
    expect((await chamar("2026-10-01T12:00:00.000Z")).corpo).toMatchObject({ status: "SUCESSO", inAppCriadas: 1 });
    // 10:00 do mesmo dia: já rodou com sucesso hoje.
    expect((await chamar("2026-10-01T13:00:00.000Z")).corpo).toEqual({ status: "AGUARDANDO" });
    // 23:59 de Brasília ainda é o mesmo dia; 00:00 do dia seguinte é antes do horário.
    expect((await chamar("2026-10-02T02:59:00.000Z")).corpo).toEqual({ status: "AGUARDANDO" });
    expect((await chamar("2026-10-02T03:00:00.000Z")).corpo).toEqual({ status: "AGUARDANDO" });
    // 09:00 do dia seguinte: roda de novo e manda o lembrete da véspera.
    expect((await chamar("2026-10-02T12:00:00.000Z")).corpo).toMatchObject({ status: "SUCESSO", inAppCriadas: 1 });
    expect(await ownerDb.notificacao.count({ where: { evento: "PRAZO_PROXIMO" } })).toBe(2);
  });

  it("aplica NOVO_COMENTARIO aos canais da pessoa mencionada e à confirmação do autor", async () => {
    const interno = await ownerDb.usuario.create({ data: { nome: "Interno RF022", email: "interno.rf022@teste.local", perfil: "ADMIN_INTERNO" } });
    await preferencia("ADMIN", "NOVO_COMENTARIO", false, true);
    await preferencia("ADMIN_INTERNO", "NOVO_COMENTARIO", true, false);
    await preferencia("ADMIN_EXTERNO", "NOVO_COMENTARIO", true, true);
    await dispararNotificacoesMencaoComentario({
      destinatarioIds: [adminId, interno.id, externoId],
      autorId: adminId,
      comentario: "Comentário de teste",
      url: `/minhas-tarefas/${tarefaId}`,
      entidadeId: "comentario-rf022",
    });

    expect(enviarEmail).toHaveBeenCalledTimes(1);
    expect(enviarEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "interno.rf022@teste.local" }));
    expect(vi.mocked(enviarEmail).mock.calls[0][0].html).toMatch(new RegExp(`href=\"https?://[^\"]+/minhas-tarefas/${tarefaId}\"`));
    expect(await ownerDb.notificacao.count({ where: { usuarioId: adminId, evento: "NOVO_COMENTARIO" } })).toBe(1);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId, evento: "NOVO_COMENTARIO" } })).toBe(0);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: interno.id, evento: "NOVO_COMENTARIO" } })).toBe(0);
    const confirmacaoAdmin = await ownerDb.notificacao.findFirstOrThrow({ where: { usuarioId: adminId, evento: "NOVO_COMENTARIO" } });
    expect(confirmacaoAdmin.url).toBe(`/tarefas/${tarefaId}`);
  });

  it("dispara ATRIBUICAO_RECEBIDA quando o ADMIN atribui uma tarefa", async () => {
    await preferencia("ADMIN_EXTERNO", "ATRIBUICAO_RECEBIDA", false, true);
    const resultado = await adicionarAtribuicao({ usuarioId: adminId, perfil: "ADMIN" }, externoId, { entidadeTipo: "TAREFA", entidadeId: tarefaId });
    expect(resultado).toEqual({ sucesso: true });
    await vi.waitFor(async () => {
      expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId, evento: "ATRIBUICAO_RECEBIDA" } })).toBe(1);
    });
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  it("avisa também quando uma tarefa ou subtarefa nasce atribuída", async () => {
    await preferencia("ADMIN_EXTERNO", "ATRIBUICAO_RECEBIDA", false, true);
    const contexto = { usuarioId: adminId, perfil: "ADMIN" as const };
    const tarefa = await criarTarefa(contexto, {
      projetoId: (await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaId }, select: { projetoId: true } })).projetoId,
      nome: "Tarefa atribuída",
      prazo: new Date("2026-10-01T12:00:00.000Z"),
      responsavelUsuarioId: externoId,
    });
    const subtarefa = await criarSubtarefa(contexto, {
      tarefaId,
      titulo: "Subtarefa atribuída",
      atribuidoAUsuarioId: externoId,
    });

    await vi.waitFor(async () => {
      expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId, evento: "ATRIBUICAO_RECEBIDA" } })).toBe(2);
    });
    const avisos = await ownerDb.notificacao.findMany({ where: { usuarioId: externoId, evento: "ATRIBUICAO_RECEBIDA" } });
    expect(avisos.map((aviso) => aviso.entidadeId)).toEqual(expect.arrayContaining([tarefa.id, subtarefa.id]));
    expect(avisos.find((aviso) => aviso.entidadeId === subtarefa.id)?.url)
      .toBe(`/minhas-tarefas/${tarefaId}?subtarefa=${subtarefa.id}#subtarefa-${subtarefa.id}`);
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  it("respeita a preferência de canal no evento de atribuição", async () => {
    await preferencia("ADMIN_EXTERNO", "ATRIBUICAO_RECEBIDA", true, false);
    await dispararNotificacaoAtribuicaoRecebida(externoId, "TAREFA", tarefaId);
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: externoId, evento: "ATRIBUICAO_RECEBIDA" } })).toBe(0);
  });
});

// RF-007/RF-022 — a régua vira o dia à meia-noite de Brasília, como o semáforo.
describe("régua de avisos na virada do dia de Brasília", () => {
  it("véspera, dia do prazo e primeiro dia de atraso seguem o dia de Brasília, não o UTC", async () => {
    await preferencia("ADMIN", "PRAZO_PROXIMO", false, true);
    await preferencia("ADMIN", "PRAZO_VENCIDO", false, true);
    await ownerDb.tarefa.update({ where: { id: tarefaId }, data: { prazo: new Date("2027-01-01T00:00:00Z"), status: "EM_ANDAMENTO" } });
    // 31/12 às 20:59 em Brasília (já 01/01 no UTC): véspera.
    expect((await dispararReguaDePrazo(new Date("2026-12-31T23:59:00Z"))).inAppCriadas).toBe(1);
    // 31/12 às 23:59: o mesmo lembrete, não repete.
    expect((await dispararReguaDePrazo(new Date("2027-01-01T02:59:59Z"))).inAppCriadas).toBe(0);
    // 01/01 à meia-noite: dia do prazo, nenhum aviso novo (ainda não está atrasado).
    expect((await dispararReguaDePrazo(new Date("2027-01-01T03:00:00Z"))).encontradas).toBe(0);
    // 01/01 às 23:59: ainda no prazo.
    expect((await dispararReguaDePrazo(new Date("2027-01-02T02:59:59Z"))).encontradas).toBe(0);
    // 02/01 à meia-noite: primeiro dia de atraso.
    expect((await dispararReguaDePrazo(new Date("2027-01-02T03:00:00Z"))).inAppCriadas).toBe(1);
    const avisos = await ownerDb.notificacao.findMany({ orderBy: { criadaEm: "asc" }, select: { evento: true, titulo: true, mensagem: true } });
    expect(avisos).toEqual([
      { evento: "PRAZO_PROXIMO", titulo: "Vence amanhã: Tarefa RF022", mensagem: "A tarefa vence amanhã, 01/01/2027." },
      { evento: "PRAZO_VENCIDO", titulo: "Prazo vencido: Tarefa RF022", mensagem: "A tarefa venceu em 01/01/2027 e está atrasada há 1 dia." },
    ]);
  });
});
