/**
 * Fase 3b-2: o colaborador interno edita tarefa e subtarefa e troca o status da tarefa nos projetos atribuídos a ele.
 * A escrita só passa pelas funções do banco: aqui se confere o que elas permitem, o que barram, o histórico e que a
 * atualização direta continua fechada.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alterarStatusDoInterno, editarSubtarefaDoInterno, editarTarefaDoInterno, listarHistoricoDaTarefa } from "@/lib/escrita-do-interno";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

const PRAZO = new Date("2030-03-15T00:00:00.000Z");
const NOVO_PRAZO = new Date("2030-04-20T00:00:00.000Z");
let projetoA: string;
let pessoaSemAcesso: string;
let pessoaComAcesso: string;
let contaDaPessoa: string;
let tarefaBase: string;
let tarefaConcluida: string;
let tarefaRecorrente: string;
let tarefaComPedido: string;
let tarefaDoAdmin: string;
let subtarefaBase: string;
let subtarefaDaRecorrente: string;
let subtarefaConcluida: string;
let subtarefaComPedido: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let colega: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externoNoProjeto: ContextoUsuario;
let externoFora: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@editar-interno.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

const edicao = (extra: Record<string, unknown> = {}) => ({
  nome: "Tarefa editada", descricao: "Nova descrição", prazo: NOVO_PRAZO, responsavelUsuarioId: colega.usuarioId, responsavelId: null, ...extra,
});
const eventos = (where: Record<string, unknown>) => ownerDb.historicoItem.findMany({ where, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Editar Interno", segmento: "Teste", origemContato: "Teste" } });
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto A" } })).id;
  const projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto B" } })).id;
  pessoaSemAcesso = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Pessoa do cliente" } })).id;
  pessoaComAcesso = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Pessoa com acesso", temAcesso: true } })).id;
  [admin, interno, colega, internoAlheio, externoNoProjeto, externoFora, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("colega", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo-no-projeto", "ADMIN_EXTERNO"), usuario("externo-fora", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", { clienteId: empresa.id }),
  ]);
  contaDaPessoa = (await usuario("conta-da-pessoa", "ADMIN_EXTERNO", { pessoaEnvolvidaId: pessoaComAcesso })).usuarioId;

  const tarefa = async (nome: string, extra: Record<string, unknown> = {}) =>
    (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome, prazo: PRAZO, status: "EM_ANDAMENTO", ...extra } as never })).id;
  tarefaBase = await tarefa("Tarefa base", { descricao: "Descrição antiga", responsavelUsuarioId: colega.usuarioId });
  tarefaConcluida = await tarefa("Tarefa concluída", { status: "CONCLUIDO" });
  tarefaRecorrente = await tarefa("Tarefa recorrente", { periodicidade: "MENSAL", serieId: "serie-editar", prazoOriginal: PRAZO });
  tarefaComPedido = await tarefa("Tarefa com pedido", { responsavelUsuarioId: externoNoProjeto.usuarioId });
  tarefaDoAdmin = await tarefa("Tarefa do admin", { responsavelUsuarioId: admin.usuarioId });
  const sub = async (tarefaId: string, titulo: string, extra: Record<string, unknown> = {}) =>
    (await ownerDb.subtarefa.create({ data: { tarefaId, titulo, atribuidoAUsuarioId: colega.usuarioId, status: "EM_ANDAMENTO", ...extra } as never })).id;
  subtarefaBase = await sub(tarefaBase, "Subtarefa base", { descricao: "Detalhe antigo", prazo: PRAZO });
  subtarefaDaRecorrente = await sub(tarefaRecorrente, "Subtarefa da recorrente", { prazo: PRAZO });
  subtarefaConcluida = await sub(tarefaBase, "Subtarefa concluída", { status: "CONCLUIDO" });
  subtarefaComPedido = await sub(tarefaBase, "Subtarefa com pedido", { prazo: PRAZO });
  await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: tarefaComPedido, solicitadoPorId: externoNoProjeto.usuarioId, solicitadoPorNome: "externo-no-projeto", statusAnterior: "EM_ANDAMENTO" } });
  await ownerDb.solicitacaoConclusao.create({ data: { subtarefaId: subtarefaComPedido, solicitadoPorId: colega.usuarioId, solicitadoPorNome: "colega", statusAnterior: "EM_ANDAMENTO" } });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: colega.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
    { usuarioId: externoNoProjeto.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaComPedido },
    { usuarioId: colega.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaBase },
  ] });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("editar tarefa pelo interno", () => {
  it("muda nome, descrição, prazo e responsável, registra cada mudança e troca o acesso do responsável", async () => {
    await editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: externoNoProjeto.usuarioId }));
    const gravada = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaBase } });
    expect(gravada).toMatchObject({ nome: "Tarefa editada", descricao: "Nova descrição", responsavelUsuarioId: externoNoProjeto.usuarioId, status: "EM_ANDAMENTO" });
    expect(gravada.prazo?.toISOString()).toBe(NOVO_PRAZO.toISOString());
    // O responsável novo ganha o acesso à tarefa e o antigo o perde.
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: externoNoProjeto.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaBase } })).toBe(1);
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: colega.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaBase } })).toBe(0);
    const historico = await eventos({ tarefaId: tarefaBase });
    expect(historico.map((e) => [e.evento, e.antes, e.depois])).toEqual([
      ["EDITADO", "Nome: Tarefa base", "Nome: Tarefa editada"],
      ["EDITADO", "Descrição: Descrição antiga", "Descrição: Nova descrição"],
      ["PRAZO", "15/03/2030", "20/04/2030"],
      ["RESPONSAVEL", "colega", "externo-no-projeto"],
    ]);
    for (const evento of historico) expect(evento).toMatchObject({ autorId: interno.usuarioId, autorNome: "interno" });
  });

  it("sem mudança nada é gravado, e trocar para a pessoa com acesso dá o acesso à conta dela", async () => {
    const antes = await ownerDb.historicoItem.count({ where: { tarefaId: tarefaBase } });
    await editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: externoNoProjeto.usuarioId }));
    expect(await ownerDb.historicoItem.count({ where: { tarefaId: tarefaBase } })).toBe(antes);
    await editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: null, responsavelId: pessoaComAcesso }));
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: contaDaPessoa, entidadeTipo: "TAREFA", entidadeId: tarefaBase } })).toBe(1);
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: externoNoProjeto.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaBase } })).toBe(0);
    await editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: null, responsavelId: null }));
    expect(await ownerDb.atribuicao.count({ where: { entidadeTipo: "TAREFA", entidadeId: tarefaBase } })).toBe(0);
    const ultimo = (await eventos({ tarefaId: tarefaBase })).at(-1);
    expect(ultimo).toMatchObject({ evento: "RESPONSAVEL", depois: "sem responsável" });
    await editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: colega.usuarioId }));
  });

  it("mantém o responsável de hoje mesmo que a lista do interno não o traga, mas não deixa trocar para quem é de fora", async () => {
    await expect(editarTarefaDoInterno(interno, tarefaDoAdmin, { nome: "Do admin, renomeada", prazo: PRAZO, responsavelUsuarioId: admin.usuarioId })).resolves.toBeUndefined();
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaDoAdmin } })).responsavelUsuarioId).toBe(admin.usuarioId);
    await expect(editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: admin.usuarioId }))).rejects.toThrow("O responsável precisa ser alguém deste projeto.");
  });

  it("recusa responsável de fora do projeto, dados inválidos e item fechado, com a mensagem da regra", async () => {
    const mensagem = "O responsável precisa ser alguém deste projeto.";
    await expect(editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: externoFora.usuarioId }))).rejects.toThrow(mensagem);
    await expect(editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelUsuarioId: internoAlheio.usuarioId }))).rejects.toThrow(mensagem);
    await expect(editarTarefaDoInterno(interno, tarefaBase, edicao({ responsavelId: pessoaSemAcesso }))).rejects.toThrow(mensagem);
    await expect(editarTarefaDoInterno(interno, tarefaBase, edicao({ nome: "  " }))).rejects.toThrow("Informe o nome da tarefa.");
    await expect(editarTarefaDoInterno(interno, tarefaBase, edicao({ nome: "x".repeat(201) }))).rejects.toThrow("até 200 caracteres");
    await expect(editarTarefaDoInterno(interno, tarefaBase, edicao({ prazo: new Date(NaN) }))).rejects.toThrow("Informe um prazo válido.");
    await expect(editarTarefaDoInterno(interno, tarefaConcluida, edicao())).rejects.toThrow("Tarefa concluída ou cancelada não pode ser editada.");
    // A mensagem chega limpa, sem o embrulho do banco.
    const erro = await editarTarefaDoInterno(interno, tarefaConcluida, edicao()).catch((e: Error) => e);
    expect((erro as Error).message).toBe("Tarefa concluída ou cancelada não pode ser editada.");
  });

  it("o prazo de tarefa recorrente e o de tarefa com pedido de conclusão pendente não mudam, mas o resto sim", async () => {
    await expect(editarTarefaDoInterno(interno, tarefaRecorrente, edicao({ responsavelUsuarioId: null }))).rejects.toThrow("O prazo de tarefa recorrente só pode ser alterado pela administração.");
    await expect(editarTarefaDoInterno(interno, tarefaRecorrente, { nome: "Recorrente renomeada", prazo: PRAZO, responsavelUsuarioId: null })).resolves.toBeUndefined();
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaRecorrente } })).nome).toBe("Recorrente renomeada");
    await expect(editarTarefaDoInterno(interno, tarefaComPedido, edicao({ responsavelUsuarioId: externoNoProjeto.usuarioId }))).rejects.toThrow("Há um pedido de conclusão aguardando decisão");
    await expect(editarTarefaDoInterno(interno, tarefaComPedido, { nome: "Com pedido, renomeada", prazo: PRAZO, responsavelUsuarioId: externoNoProjeto.usuarioId })).resolves.toBeUndefined();
  });

  it("recusa interno de outro projeto, administração, externo e cliente", async () => {
    await expect(editarTarefaDoInterno(internoAlheio, tarefaBase, edicao())).rejects.toThrow("Sem permissão para editar esta tarefa.");
    for (const ctx of [admin, externoNoProjeto, cliente]) {
      await expect(editarTarefaDoInterno(ctx, tarefaBase, edicao()), ctx.perfil).rejects.toThrow("Ação exclusiva do colaborador interno.");
    }
    await expect(editarTarefaDoInterno(interno, "id-que-nao-existe", edicao())).rejects.toThrow("Sem permissão para editar esta tarefa.");
    // Fora da aplicação, a função também recusa quem não pode.
    for (const ctx of [admin, externoNoProjeto, cliente]) {
      await expect(comoUsuario(ctx, (tx) => tx.$queryRaw`SELECT * FROM editar_tarefa_pelo_interno(${tarefaBase}, 'x', NULL, now()::timestamp, NULL, NULL)`), ctx.perfil).rejects.toThrow("Sem permissão para editar esta tarefa.");
    }
  });

  it("a atualização direta continua fechada ao interno", async () => {
    await expect(comoUsuario(interno, (tx) => tx.tarefa.update({ where: { id: tarefaBase }, data: { nome: "Direto" } }))).rejects.toThrow();
    await expect(comoUsuario(interno, (tx) => tx.tarefa.update({ where: { id: tarefaBase }, data: { status: "CONCLUIDO" } }))).rejects.toThrow();
    await expect(comoUsuario(interno, (tx) => tx.tarefa.update({ where: { id: tarefaBase }, data: { ativo: false } }))).rejects.toThrow();
    await expect(comoUsuario(interno, (tx) => tx.subtarefa.update({ where: { id: subtarefaBase }, data: { titulo: "Direto" } }))).rejects.toThrow();
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaBase } })).nome).toBe("Tarefa editada");
  });
});

describe("trocar o status da tarefa pelo interno", () => {
  it("registra as sete trocas de status e a entrada e saída do agendamento da visita", async () => {
    const tarefa = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Para trocar status", prazo: PRAZO } })).id;
    const sequencia: [string, string][] = [
      ["PROTOCOLADO", "Protocolado"], ["SOB_ANALISE_ORGAO_AMBIENTAL", "Sob análise do órgão ambiental"], ["COM_EXIGENCIA_A_CUMPRIR", "Com exigência a cumprir"],
      ["AGUARDANDO_DOCUMENTO_CLIENTE", "Aguardando documento do cliente"], ["VISITA_REUNIAO_AGENDADA", "Visita/reunião agendada"], ["EM_ANDAMENTO", "Em andamento"], ["A_INICIAR", "A iniciar"],
    ];
    for (const [status] of sequencia) {
      await alterarStatusDoInterno(interno, tarefa, status);
      expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa } })).status).toBe(status);
    }
    const historico = await eventos({ tarefaId: tarefa });
    const mudancasDeStatus = historico.filter((e) => e.evento === "STATUS");
    expect(mudancasDeStatus.map((e) => e.depois)).toEqual(sequencia.map(([, rotulo]) => rotulo));
    expect(mudancasDeStatus[0]).toMatchObject({ antes: "A iniciar", depois: "Protocolado", autorId: interno.usuarioId });
    const mudancasDeVisita = historico.filter((e) => e.evento === "EDITADO");
    expect(mudancasDeVisita.map(({ antes, depois, autorId }) => ({ antes, depois, autorId }))).toEqual([
      { antes: "Agendamento: sem visita ou reunião", depois: "Agendamento: visita ou reunião sem horário", autorId: interno.usuarioId },
      { antes: "Agendamento: visita ou reunião sem horário", depois: "Agendamento: sem visita ou reunião", autorId: interno.usuarioId },
    ]);
    expect(historico).toHaveLength(sequencia.length + 2);
    // Repetir o status de hoje não grava nada.
    await alterarStatusDoInterno(interno, tarefa, "A_INICIAR");
    expect(await ownerDb.historicoItem.count({ where: { tarefaId: tarefa } })).toBe(historico.length);
  });

  it("recusa Concluído, Cancelado e nomes inventados, item fechado e pedido de conclusão pendente", async () => {
    for (const status of ["CONCLUIDO", "CANCELADO", "Em andamento", "INVENTADO", ""]) {
      await expect(alterarStatusDoInterno(interno, tarefaBase, status), status).rejects.toThrow("Escolha um status válido para a tarefa.");
    }
    await expect(alterarStatusDoInterno(interno, tarefaConcluida, "PROTOCOLADO")).rejects.toThrow("Tarefa concluída ou cancelada não pode mudar de status.");
    await expect(alterarStatusDoInterno(interno, tarefaComPedido, "PROTOCOLADO")).rejects.toThrow("Há um pedido de conclusão aguardando decisão");
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaConcluida } })).status).toBe("CONCLUIDO");
  });

  it("recusa interno de outro projeto, administração, externo e cliente", async () => {
    await expect(alterarStatusDoInterno(internoAlheio, tarefaBase, "PROTOCOLADO")).rejects.toThrow("Sem permissão para alterar o status desta tarefa.");
    for (const ctx of [admin, externoNoProjeto, cliente]) {
      await expect(alterarStatusDoInterno(ctx, tarefaBase, "PROTOCOLADO"), ctx.perfil).rejects.toThrow("Ação exclusiva do colaborador interno.");
      await expect(comoUsuario(ctx, (tx) => tx.$executeRaw`SELECT alterar_status_da_tarefa_pelo_interno(${tarefaBase}, 'PROTOCOLADO')`), ctx.perfil).rejects.toThrow("Sem permissão para alterar o status desta tarefa.");
    }
  });
});

describe("editar subtarefa pelo interno", () => {
  const subEdicao = (extra: Record<string, unknown> = {}) => ({ titulo: "Subtarefa editada", descricao: "Novo detalhe", prazo: NOVO_PRAZO, atribuidoAUsuarioId: interno.usuarioId, atribuidoAId: null, ...extra });

  it("muda título, descrição, prazo e responsável, registra e devolve a tarefa", async () => {
    const resultado = await editarSubtarefaDoInterno(interno, subtarefaBase, subEdicao());
    expect(resultado.tarefaId).toBe(tarefaBase);
    const gravada = await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: subtarefaBase } });
    expect(gravada).toMatchObject({ titulo: "Subtarefa editada", descricao: "Novo detalhe", atribuidoAUsuarioId: interno.usuarioId, status: "EM_ANDAMENTO" });
    expect(gravada.prazo?.toISOString()).toBe(NOVO_PRAZO.toISOString());
    expect((await eventos({ subtarefaId: subtarefaBase })).map((e) => [e.evento, e.antes, e.depois])).toEqual([
      ["EDITADO", "Título: Subtarefa base", "Título: Subtarefa editada"],
      ["EDITADO", "Descrição: Detalhe antigo", "Descrição: Novo detalhe"],
      ["PRAZO", "15/03/2030", "20/04/2030"],
      ["RESPONSAVEL", "colega", "interno"],
    ]);
    await editarSubtarefaDoInterno(interno, subtarefaBase, subEdicao({ atribuidoAUsuarioId: null, atribuidoAId: pessoaSemAcesso, prazo: null }));
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: subtarefaBase } })).prazo).toBeNull();
  });

  it("exige responsável quando ele muda, recusa quem é de fora e itens fechados", async () => {
    await expect(editarSubtarefaDoInterno(interno, subtarefaBase, subEdicao({ atribuidoAUsuarioId: null }))).rejects.toThrow("Selecione o responsável pela subtarefa.");
    await expect(editarSubtarefaDoInterno(interno, subtarefaBase, subEdicao({ atribuidoAUsuarioId: externoFora.usuarioId }))).rejects.toThrow("O responsável precisa ser alguém deste projeto.");
    await expect(editarSubtarefaDoInterno(interno, subtarefaBase, subEdicao({ titulo: " " }))).rejects.toThrow("Informe o título da subtarefa.");
    await expect(editarSubtarefaDoInterno(interno, subtarefaConcluida, subEdicao())).rejects.toThrow("não pode ser editada");
  });

  it("o prazo de item de tarefa recorrente e o de subtarefa com pedido pendente não mudam", async () => {
    await expect(editarSubtarefaDoInterno(interno, subtarefaDaRecorrente, subEdicao())).rejects.toThrow("O prazo de item de tarefa recorrente só pode ser alterado pela administração.");
    await expect(editarSubtarefaDoInterno(interno, subtarefaComPedido, subEdicao({ atribuidoAUsuarioId: colega.usuarioId }))).rejects.toThrow("Há um pedido de conclusão aguardando decisão");
    await expect(editarSubtarefaDoInterno(interno, subtarefaDaRecorrente, { titulo: "Da recorrente, renomeada", prazo: PRAZO, atribuidoAUsuarioId: colega.usuarioId })).resolves.toBeTruthy();
  });

  it("recusa interno de outro projeto, administração, externo e cliente", async () => {
    await expect(editarSubtarefaDoInterno(internoAlheio, subtarefaBase, subEdicao())).rejects.toThrow("Sem permissão para editar esta subtarefa.");
    for (const ctx of [admin, externoNoProjeto, cliente]) {
      await expect(editarSubtarefaDoInterno(ctx, subtarefaBase, subEdicao()), ctx.perfil).rejects.toThrow("Ação exclusiva do colaborador interno.");
    }
  });
});

describe("histórico do item", () => {
  it("o interno do projeto e a administração leem o histórico da tarefa e das subtarefas; os demais, nada", async () => {
    const doInterno = await listarHistoricoDaTarefa(interno, tarefaBase);
    expect(doInterno.length).toBeGreaterThan(0);
    expect(doInterno.some((e) => e.subtarefaTitulo === "Subtarefa editada")).toBe(true);
    expect(doInterno.some((e) => e.subtarefaTitulo === null && e.evento === "STATUS")).toBe(false);
    for (const evento of doInterno) expect(evento.autorNome).toBe("interno");
    const datas = doInterno.map((e) => e.criadoEm.getTime());
    expect(datas).toEqual([...datas].sort((a, b) => b - a));
    expect((await listarHistoricoDaTarefa(admin, tarefaBase)).length).toBe(doInterno.length);
    expect(await listarHistoricoDaTarefa(internoAlheio, tarefaBase)).toEqual([]);
    expect(await listarHistoricoDaTarefa(externoNoProjeto, tarefaBase)).toEqual([]);
    expect(await listarHistoricoDaTarefa(cliente, tarefaBase)).toEqual([]);
  });
});
