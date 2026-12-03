/**
 * Fase 3b-3: o colaborador interno cancela tarefa e subtarefa dos projetos dele, com motivo obrigatório, aviso à administração e a
 * quem respondia pelos itens, cancelamento em cascata das subtarefas em andamento e histórico.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cancelarItemDoInterno, listarHistoricoDaTarefa } from "@/lib/escrita-do-interno";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

const PRAZO = new Date("2030-03-15T00:00:00.000Z");
const MOTIVO = "Cliente desistiu do serviço";
let projetoA: string;
let pessoaComAcesso: string;
let contaDaPessoa: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let colega: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@cancelar-interno.teste`, ...extra } });
  return { usuarioId: id, perfil };
}
const tarefa = async (nome: string, extra: Record<string, unknown> = {}) =>
  (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome, prazo: PRAZO, status: "EM_ANDAMENTO", ...extra } as never })).id;
const subtarefa = async (tarefaId: string, titulo: string, extra: Record<string, unknown> = {}) =>
  (await ownerDb.subtarefa.create({ data: { tarefaId, titulo, atribuidoAUsuarioId: colega.usuarioId, status: "EM_ANDAMENTO", ...extra } as never })).id;
/**
 * Os avisos saem sem a ação esperar por eles, então os de um teste podem chegar durante o seguinte: cada conferência filtra
 * pelo título do aviso do item que o próprio teste cancelou, e não depende de limpar a tabela entre os testes.
 */
const avisosDe = (ctx: ContextoUsuario | string, titulo: string) =>
  ownerDb.notificacao.findMany({ where: { evento: "TAREFA_CANCELADA", titulo, usuarioId: typeof ctx === "string" ? ctx : ctx.usuarioId } });
/** O aviso sai sem ser esperado pela ação: espera até aparecer (ou desiste). */
async function esperarAviso(ctx: ContextoUsuario | string, titulo: string, quantidade = 1) {
  for (let i = 0; i < 40; i += 1) {
    const avisos = await avisosDe(ctx, titulo);
    if (avisos.length >= quantidade) return avisos;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return avisosDe(ctx, titulo);
}

beforeAll(async () => {
  await limparFixtures();
  await ownerDb.notificacao.deleteMany({ where: { evento: "TAREFA_CANCELADA" } });
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Cancelar Interno", segmento: "Teste", origemContato: "Teste" } });
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto A" } })).id;
  const projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto B" } })).id;
  pessoaComAcesso = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Pessoa com acesso", temAcesso: true } })).id;
  [admin, interno, colega, internoAlheio, externo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("colega", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", { clienteId: empresa.id }),
  ]);
  contaDaPessoa = (await usuario("conta-da-pessoa", "ADMIN_EXTERNO", { pessoaEnvolvidaId: pessoaComAcesso })).usuarioId;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: colega.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
  ] });
});

afterAll(async () => {
  await ownerDb.notificacao.deleteMany({ where: { evento: "TAREFA_CANCELADA" } });
  await limparFixtures();
  await fecharConexoes();
});

describe("cancelar tarefa pelo interno", () => {
  it("cancela a tarefa e as subtarefas em andamento, com o mesmo motivo, e deixa as já fechadas como estavam", async () => {
    const id = await tarefa("Tarefa a cancelar", { responsavelUsuarioId: externo.usuarioId });
    const aberta1 = await subtarefa(id, "Aberta 1", { atribuidoAUsuarioId: colega.usuarioId });
    const aberta2 = await subtarefa(id, "Aberta 2", { atribuidoAUsuarioId: null, atribuidoAId: pessoaComAcesso });
    const concluida = await subtarefa(id, "Concluída", { status: "CONCLUIDO" });
    const jaCancelada = await subtarefa(id, "Já cancelada", { status: "CANCELADO" });
    // O pedido de prazo pendente é cancelado junto, pelo gatilho que já existe.
    const pedido = await ownerDb.pedidoPrazo.create({ data: { tarefaId: id, tipo: "PRAZO", solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", prazoAtual: PRAZO, prazoNovo: new Date("2030-05-01T00:00:00.000Z"), motivo: "Preciso de mais tempo" } });

    const resultado = await cancelarItemDoInterno(interno, "TAREFA", id, `  ${MOTIVO}  `);
    expect(resultado.tarefaId).toBe(id);
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELADO");
    const status = async (sub: string) => (await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: sub } })).status;
    expect([await status(aberta1), await status(aberta2), await status(concluida), await status(jaCancelada)]).toEqual(["CANCELADO", "CANCELADO", "CONCLUIDO", "CANCELADO"]);
    expect((await ownerDb.pedidoPrazo.findUniqueOrThrow({ where: { id: pedido.id } })).status).toBe("CANCELADO");

    const historico = await ownerDb.historicoItem.findMany({ where: { OR: [{ tarefaId: id }, { subtarefaId: { in: [aberta1, aberta2, concluida, jaCancelada] } }] }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
    expect(historico.map((e) => [e.tarefaId ? "tarefa" : "subtarefa", e.evento, e.antes, e.depois, e.motivo, e.autorId])).toEqual([
      ["tarefa", "CANCELADO", "Em andamento", "Cancelado", MOTIVO, interno.usuarioId],
      ["subtarefa", "CANCELADO", "Em andamento", "Cancelado", MOTIVO, interno.usuarioId],
      ["subtarefa", "CANCELADO", "Em andamento", "Cancelado", MOTIVO, interno.usuarioId],
    ]);
  });

  it("avisa a administração e quem respondia pelos itens, com o motivo, e não avisa o autor, o cliente nem quem não tem a ver", async () => {
    const id = await tarefa("Tarefa com avisos", { responsavelUsuarioId: externo.usuarioId });
    await subtarefa(id, "Sub do colega", { atribuidoAUsuarioId: colega.usuarioId });
    await subtarefa(id, "Sub da pessoa", { atribuidoAUsuarioId: null, atribuidoAId: pessoaComAcesso });
    await cancelarItemDoInterno(interno, "TAREFA", id, MOTIVO);

    const titulo = "Tarefa cancelada: Tarefa com avisos";
    for (const ctx of [admin, externo, colega, contaDaPessoa]) {
      const avisos = await esperarAviso(ctx, titulo);
      expect(avisos, typeof ctx === "string" ? ctx : ctx.perfil).toHaveLength(1);
      expect(avisos[0].mensagem).toBe(`interno cancelou a tarefa Tarefa com avisos. Motivo: ${MOTIVO}`);
    }
    // Dá tempo de qualquer aviso indevido aparecer antes de conferir.
    await new Promise((resolve) => setTimeout(resolve, 400));
    for (const ctx of [interno, internoAlheio, cliente]) expect(await avisosDe(ctx, titulo), ctx.perfil).toHaveLength(0);
  });

  it("recusa motivo vazio, curto ou longo, item fechado, tarefa recorrente e pedido de conclusão pendente, e nada muda", async () => {
    const aberta = await tarefa("Para recusar", { responsavelUsuarioId: colega.usuarioId });
    const subAberta = await subtarefa(aberta, "Sub aberta");
    for (const motivo of ["", "   ", "abcd", "x".repeat(1001)]) {
      await expect(cancelarItemDoInterno(interno, "TAREFA", aberta, motivo), motivo.slice(0, 8)).rejects.toThrow("Informe o motivo do cancelamento, com 5 a 1.000 caracteres.");
    }
    const concluida = await tarefa("Concluída", { status: "CONCLUIDO" });
    await expect(cancelarItemDoInterno(interno, "TAREFA", concluida, MOTIVO)).rejects.toThrow("Tarefa concluída ou cancelada não pode ser cancelada.");
    const recorrente = await tarefa("Recorrente", { periodicidade: "MENSAL", serieId: "serie-cancelar", prazoOriginal: PRAZO });
    await expect(cancelarItemDoInterno(interno, "TAREFA", recorrente, MOTIVO)).rejects.toThrow("Tarefa recorrente só pode ser cancelada pela administração.");
    const comPedido = await tarefa("Com pedido");
    await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: comPedido, solicitadoPorId: colega.usuarioId, solicitadoPorNome: "colega", statusAnterior: "EM_ANDAMENTO" } });
    await expect(cancelarItemDoInterno(interno, "TAREFA", comPedido, MOTIVO)).rejects.toThrow("Há um pedido de conclusão aguardando decisão");
    // Pedido de uma subtarefa também trava o cancelamento da tarefa.
    const comPedidoNaSub = await tarefa("Pedido na subtarefa");
    const subComPedido = await subtarefa(comPedidoNaSub, "Sub com pedido");
    await ownerDb.solicitacaoConclusao.create({ data: { subtarefaId: subComPedido, solicitadoPorId: colega.usuarioId, solicitadoPorNome: "colega", statusAnterior: "EM_ANDAMENTO" } });
    await expect(cancelarItemDoInterno(interno, "TAREFA", comPedidoNaSub, MOTIVO)).rejects.toThrow("Há um pedido de conclusão aguardando decisão");
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id: aberta } })).status).toBe("EM_ANDAMENTO");
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: subAberta } })).status).toBe("EM_ANDAMENTO");
    expect(await ownerDb.historicoItem.count({ where: { evento: "CANCELADO", tarefaId: { in: [aberta, concluida, recorrente, comPedido, comPedidoNaSub] } } })).toBe(0);
    // A mensagem chega limpa, sem o embrulho do banco.
    const erro = await cancelarItemDoInterno(interno, "TAREFA", concluida, MOTIVO).catch((e: Error) => e);
    expect((erro as Error).message).toBe("Tarefa concluída ou cancelada não pode ser cancelada.");
  });

  it("recusa interno de outro projeto, administração, externo e cliente, e a função não funciona fora da aplicação", async () => {
    const id = await tarefa("Protegida", { responsavelUsuarioId: colega.usuarioId });
    await expect(cancelarItemDoInterno(internoAlheio, "TAREFA", id, MOTIVO)).rejects.toThrow("Sem permissão para cancelar este item.");
    for (const ctx of [admin, externo, cliente]) {
      await expect(cancelarItemDoInterno(ctx, "TAREFA", id, MOTIVO), ctx.perfil).rejects.toThrow("Ação exclusiva do colaborador interno.");
      await expect(comoUsuario(ctx, (tx) => tx.$queryRaw`SELECT * FROM cancelar_item_pelo_interno('TAREFA', ${id}, ${MOTIVO})`), ctx.perfil).rejects.toThrow("Sem permissão para cancelar este item.");
    }
    await expect(cancelarItemDoInterno(interno, "TAREFA", "id-que-nao-existe", MOTIVO)).rejects.toThrow("Sem permissão para cancelar este item.");
    await expect(comoUsuario(interno, (tx) => tx.$queryRaw`SELECT * FROM cancelar_item_pelo_interno('PROJETO', ${id}, ${MOTIVO})`)).rejects.toThrow("Sem permissão para cancelar este item.");
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id } })).status).toBe("EM_ANDAMENTO");
    // O cancelamento direto, sem a função, segue fechado.
    await expect(comoUsuario(interno, (tx) => tx.tarefa.update({ where: { id }, data: { status: "CANCELADO" } }))).rejects.toThrow();
    await expect(comoUsuario(interno, (tx) => tx.subtarefa.updateMany({ where: { tarefaId: id }, data: { status: "CANCELADO" } })).then((r) => r.count)).resolves.toBe(0);
  });
});

describe("cancelar subtarefa pelo interno", () => {
  it("cancela só a subtarefa, registra o motivo e avisa a administração e o responsável", async () => {
    const id = await tarefa("Tarefa da subtarefa");
    const irma = await subtarefa(id, "Irmã", { atribuidoAUsuarioId: interno.usuarioId });
    const alvo = await subtarefa(id, "Subtarefa alvo", { atribuidoAUsuarioId: colega.usuarioId });
    const resultado = await cancelarItemDoInterno(interno, "SUBTAREFA", alvo, MOTIVO);
    expect(resultado.tarefaId).toBe(id);
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: alvo } })).status).toBe("CANCELADO");
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: irma } })).status).toBe("EM_ANDAMENTO");
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id } })).status).toBe("EM_ANDAMENTO");
    const historico = await ownerDb.historicoItem.findMany({ where: { subtarefaId: alvo } });
    expect(historico).toHaveLength(1);
    expect(historico[0]).toMatchObject({ evento: "CANCELADO", antes: "Em andamento", depois: "Cancelado", motivo: MOTIVO });
    for (const ctx of [admin, colega]) {
      const avisos = await esperarAviso(ctx, "Subtarefa cancelada: Subtarefa alvo");
      expect(avisos, ctx.perfil).toHaveLength(1);
    }
  });

  it("recusa subtarefa fechada, de tarefa fechada ou recorrente, com pedido pendente, motivo inválido e quem não pode", async () => {
    const id = await tarefa("Tarefa de recusas");
    const concluida = await subtarefa(id, "Concluída", { status: "CONCLUIDO" });
    await expect(cancelarItemDoInterno(interno, "SUBTAREFA", concluida, MOTIVO)).rejects.toThrow("não pode ser cancelada");
    const aberta = await subtarefa(id, "Aberta");
    await expect(cancelarItemDoInterno(interno, "SUBTAREFA", aberta, "abcd")).rejects.toThrow("Informe o motivo do cancelamento");
    const comPedido = await subtarefa(id, "Com pedido");
    await ownerDb.solicitacaoConclusao.create({ data: { subtarefaId: comPedido, solicitadoPorId: colega.usuarioId, solicitadoPorNome: "colega", statusAnterior: "EM_ANDAMENTO" } });
    await expect(cancelarItemDoInterno(interno, "SUBTAREFA", comPedido, MOTIVO)).rejects.toThrow("Há um pedido de conclusão aguardando decisão");
    const tarefaFechada = await tarefa("Fechada", { status: "CONCLUIDO" });
    const subDaFechada = await subtarefa(tarefaFechada, "Da fechada");
    await expect(cancelarItemDoInterno(interno, "SUBTAREFA", subDaFechada, MOTIVO)).rejects.toThrow("não pode ser cancelada");
    const recorrente = await tarefa("Recorrente", { periodicidade: "MENSAL", serieId: "serie-cancelar-sub", prazoOriginal: PRAZO });
    const subDaRecorrente = await subtarefa(recorrente, "Da recorrente");
    await expect(cancelarItemDoInterno(interno, "SUBTAREFA", subDaRecorrente, MOTIVO)).rejects.toThrow("Item de tarefa recorrente só pode ser cancelado pela administração.");
    await expect(cancelarItemDoInterno(internoAlheio, "SUBTAREFA", aberta, MOTIVO)).rejects.toThrow("Sem permissão para cancelar este item.");
    for (const ctx of [admin, externo, cliente]) {
      await expect(cancelarItemDoInterno(ctx, "SUBTAREFA", aberta, MOTIVO), ctx.perfil).rejects.toThrow("Ação exclusiva do colaborador interno.");
    }
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: aberta } })).status).toBe("EM_ANDAMENTO");
  });
});

describe("histórico do cancelamento", () => {
  it("aparece para o interno do projeto e para a administração, com o motivo, e não para quem não tem acesso", async () => {
    const id = await tarefa("Tarefa com histórico de cancelamento");
    await subtarefa(id, "Etapa");
    await cancelarItemDoInterno(interno, "TAREFA", id, MOTIVO);
    const doInterno = await listarHistoricoDaTarefa(interno, id);
    expect(doInterno.map((e) => [e.evento, e.motivo, e.subtarefaTitulo])).toEqual(
      expect.arrayContaining([["CANCELADO", MOTIVO, null], ["CANCELADO", MOTIVO, "Etapa"]]),
    );
    expect((await listarHistoricoDaTarefa(admin, id)).length).toBe(doInterno.length);
    expect(await listarHistoricoDaTarefa(internoAlheio, id)).toEqual([]);
    expect(await listarHistoricoDaTarefa(externo, id)).toEqual([]);
  });
});
