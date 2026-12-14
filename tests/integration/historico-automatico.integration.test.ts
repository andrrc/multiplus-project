/**
 * Fase 4, histórico automático (4a-1): projeto, tarefa e subtarefa registram sozinhos o que mudou, por gatilho, seja qual for
 * o caminho da escrita. Aqui se confere o que é gravado, o que não é, quem lê e que o histórico continua imutável.
 */
import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alterarStatusDoInterno, editarTarefaDoInterno, listarHistoricoDaTarefa, listarHistoricoDoProjeto } from "@/lib/escrita-do-interno";
import { atualizarProjeto, atualizarStatusProjeto, atualizarSubtarefa, atualizarTarefa, desativarOuReativar } from "@/lib/projetos-tarefas";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

const PRAZO = new Date("2030-03-15T00:00:00.000Z");
const NOVO_PRAZO = new Date("2030-04-20T00:00:00.000Z");
let projetoA: string;
let projetoB: string;
let projetoC: string;
let tarefaDoC: string;
let subtarefaDoC: string;
let tarefaA: string;
let tarefaSemMudanca: string;
let tarefaDoInterno: string;
let subtarefaA: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let colega: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@historico-automatico.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

const eventos = (where: Record<string, unknown>) => ownerDb.historicoItem.findMany({ where, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
const resumo = (lista: Awaited<ReturnType<typeof eventos>>) => lista.map((e) => [e.evento, e.antes, e.depois]);

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Histórico Automático", segmento: "Teste", origemContato: "Teste" } });
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto A", status: "EM_ANDAMENTO" } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto B" } })).id;
  projetoC = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto C" } })).id;
  tarefaDoC = (await ownerDb.tarefa.create({ data: { projetoId: projetoC, nome: "Tarefa do C", prazo: PRAZO, status: "EM_ANDAMENTO" } })).id;
  subtarefaDoC = (await ownerDb.subtarefa.create({ data: { tarefaId: tarefaDoC, titulo: "Subtarefa do C" } })).id;
  [admin, interno, colega, internoAlheio, externo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("colega", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", { clienteId: empresa.id }),
  ]);
  const tarefa = async (nome: string, extra: Record<string, unknown> = {}) =>
    (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome, prazo: PRAZO, status: "EM_ANDAMENTO", ...extra } as never })).id;
  tarefaA = await tarefa("Tarefa A", { descricao: "Descrição antiga", responsavelUsuarioId: colega.usuarioId });
  tarefaSemMudanca = await tarefa("Tarefa sem mudança", { descricao: "Igual" });
  tarefaDoInterno = await tarefa("Tarefa do interno", { descricao: "Antes", responsavelUsuarioId: colega.usuarioId });
  subtarefaA = (await ownerDb.subtarefa.create({ data: { tarefaId: tarefaA, titulo: "Subtarefa A", descricao: "Detalhe", prazo: PRAZO, atribuidoAUsuarioId: colega.usuarioId, status: "EM_ANDAMENTO" } })).id;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: colega.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
    { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaA },
  ] });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("tarefa alterada pela administração", () => {
  it("grava um evento por campo, na ordem, com o autor, os nomes e os valores antigo e novo", async () => {
    await comoUsuario(admin, (tx) => tx.tarefa.update({
      where: { id: tarefaA },
      data: { nome: "Tarefa A renomeada", descricao: "Descrição nova", prazo: NOVO_PRAZO, status: "AGUARDANDO_DOCUMENTO_CLIENTE", responsavelUsuarioId: interno.usuarioId },
    }));
    const historico = await eventos({ tarefaId: tarefaA });
    expect(resumo(historico)).toEqual([
      ["EDITADO", "Nome: Tarefa A", "Nome: Tarefa A renomeada"],
      ["EDITADO", "Descrição: Descrição antiga", "Descrição: Descrição nova"],
      ["PRAZO", "15/03/2030", "20/04/2030"],
      ["STATUS", "Em andamento", "Aguardando documento do cliente"],
      ["RESPONSAVEL", "colega", "interno"],
    ]);
    for (const evento of historico) expect(evento).toMatchObject({ autorId: admin.usuarioId, autorNome: "admin", projetoId: null, subtarefaId: null });
  });

  it("recorrência e comprovante exigido entram como edição", async () => {
    await comoUsuario(admin, (tx) => tx.tarefa.update({ where: { id: tarefaA }, data: { periodicidade: "MENSAL", comprovanteExigido: true, comprovanteQuantidade: 3 } }));
    const historico = await eventos({ tarefaId: tarefaA, evento: "EDITADO", antes: { startsWith: "Periodicidade" } });
    expect(resumo(historico)).toEqual([["EDITADO", "Periodicidade: sem recorrência", "Periodicidade: Mensal"]]);
    const comprovante = await eventos({ tarefaId: tarefaA, antes: { startsWith: "Comprovante" } });
    expect(resumo(comprovante)).toEqual([["EDITADO", "Comprovante: não exigido", "Comprovante: exigido (3)"]]);
  });

  it("salvar o formulário da administração sem mudar nada não grava nada", async () => {
    const antes = await ownerDb.historicoItem.count({ where: { tarefaId: tarefaSemMudanca } });
    await atualizarTarefa(admin, tarefaSemMudanca, { nome: "Tarefa sem mudança", descricao: "Igual", prazo: PRAZO, responsavelId: null, responsavelUsuarioId: null });
    expect(await ownerDb.historicoItem.count({ where: { tarefaId: tarefaSemMudanca } })).toBe(antes);
  });

  it("o formulário da administração grava só o campo que mudou", async () => {
    await atualizarTarefa(admin, tarefaSemMudanca, { nome: "Tarefa sem mudança", descricao: "Igual", prazo: NOVO_PRAZO, status: "EM_ANDAMENTO", responsavelId: null, responsavelUsuarioId: null });
    expect(resumo(await eventos({ tarefaId: tarefaSemMudanca }))).toEqual([["PRAZO", "15/03/2030", "20/04/2030"]]);
  });
});

describe("subtarefa alterada pela administração", () => {
  it("grava título, descrição, prazo, status e responsável, com o rótulo do status", async () => {
    await atualizarSubtarefa(admin, subtarefaA, { titulo: "Subtarefa A renomeada", descricao: "Detalhe novo", prazo: NOVO_PRAZO, status: "CONCLUIDO", atribuidoAUsuarioId: interno.usuarioId });
    const historico = await eventos({ subtarefaId: subtarefaA });
    expect(resumo(historico)).toEqual([
      ["EDITADO", "Título: Subtarefa A", "Título: Subtarefa A renomeada"],
      ["EDITADO", "Descrição: Detalhe", "Descrição: Detalhe novo"],
      ["PRAZO", "15/03/2030", "20/04/2030"],
      ["STATUS", "Em andamento", "Concluído"],
      ["RESPONSAVEL", "colega", "interno"],
    ]);
    for (const evento of historico) expect(evento).toMatchObject({ autorId: admin.usuarioId, autorNome: "admin", tarefaId: null });
  });
});

describe("projeto alterado pela administração", () => {
  it("grava nome, descrição, proposta, datas e status, e nunca o valor contratado", async () => {
    await atualizarProjeto(admin, projetoA, {
      nome: "Projeto A renomeado", descricao: "Escopo novo", numeroProposta: "PROP-9",
      dataInicio: PRAZO, dataPrevistaConclusao: NOVO_PRAZO, status: "EM_ANDAMENTO", valorContratado: new Prisma.Decimal("98765.43"),
    });
    const historico = await eventos({ projetoId: projetoA });
    expect(JSON.stringify(await listarHistoricoDoProjeto(interno, projetoA))).not.toContain("PROP-9");
    expect(resumo(historico)).toEqual([
      // Criado no beforeAll sem sessão: o gatilho de criação (10/12/2026) grava o autor "Sistema".
      ["CRIADO", null, "Projeto A"],
      ["EDITADO", "Nome: Projeto A", "Nome: Projeto A renomeado"],
      ["EDITADO", "Descrição: vazia", "Descrição: Escopo novo"],
      ["PROPOSTA", "Proposta: vazia", "Proposta: PROP-9"],
      ["PRAZO", "Início: sem data", "Início: 15/03/2030"],
      ["PRAZO", "Previsão de conclusão: sem data", "Previsão de conclusão: 20/04/2030"],
    ]);
    expect(historico[0]).toMatchObject({ autorId: null, autorNome: "Sistema", tarefaId: null, subtarefaId: null });
    for (const evento of historico.slice(1)) expect(evento).toMatchObject({ autorId: admin.usuarioId, autorNome: "admin", tarefaId: null, subtarefaId: null });
    // O valor é só da administração e o histórico é lido pelo interno: não pode aparecer em nenhum texto.
    const todos = await ownerDb.historicoItem.findMany({ select: { antes: true, depois: true, motivo: true } });
    expect(JSON.stringify(todos)).not.toMatch(/98765|98\.765/);
  });

  it("reserva à administração tanto o evento comercial atual quanto os antigos de edição", async () => {
    await comoUsuario(admin, tx => tx.projeto.update({ where: { id: projetoA }, data: { numeroProposta: "PROP-privada" } }));
    for (const valores of [{ antes: "Proposta: antiga" }, { depois: "Proposta: nova" }]) {
      await ownerDb.historicoItem.create({ data: { projetoId: projetoA, evento: "EDITADO", autorNome: "Sistema", ...valores } });
    }
    const where = { projetoId: projetoA, OR: [{ evento: "PROPOSTA", depois: "Proposta: PROP-privada" }, { antes: "Proposta: antiga" }, { depois: "Proposta: nova" }] };
    expect(await comoUsuario(admin, (tx) => tx.historicoItem.count({ where }))).toBe(3);
    for (const ctx of [interno, internoAlheio, externo, cliente]) {
      expect(await comoUsuario(ctx, (tx) => tx.historicoItem.count({ where }))).toBe(0);
    }
  });

  it("troca de status do projeto vira evento STATUS", async () => {
    await atualizarStatusProjeto(admin, projetoA, "CONCLUIDO");
    const status = await eventos({ projetoId: projetoA, evento: "STATUS" });
    expect(resumo(status)).toEqual([["STATUS", "Em andamento", "Concluído"]]);
  });

  it("desativar e reativar o projeto registram o evento só nele: a cascata é por herança e os filhos não são marcados", async () => {
    await desativarOuReativar(admin, "projeto", projetoC, false);
    const ativacao = { evento: { in: ["ATIVADO", "DESATIVADO"] } };
    expect((await eventos({ projetoId: projetoC, ...ativacao })).map((e) => e.evento)).toEqual(["DESATIVADO"]);
    expect(await eventos({ tarefaId: tarefaDoC, ...ativacao })).toEqual([]);
    expect(await eventos({ subtarefaId: subtarefaDoC, ...ativacao })).toEqual([]);
    await desativarOuReativar(admin, "projeto", projetoC, true);
    expect((await eventos({ projetoId: projetoC, ...ativacao })).map((e) => e.evento)).toEqual(["DESATIVADO", "ATIVADO"]);
  });

  it("desativar e reativar a tarefa registram o evento nela", async () => {
    await desativarOuReativar(admin, "tarefa", tarefaSemMudanca, false);
    await desativarOuReativar(admin, "tarefa", tarefaSemMudanca, true);
    expect((await eventos({ tarefaId: tarefaSemMudanca, evento: { in: ["ATIVADO", "DESATIVADO"] } })).map((e) => e.evento)).toEqual(["DESATIVADO", "ATIVADO"]);
  });
});

describe("autor e caminhos de escrita", () => {
  it("sem sessão (rotina do sistema) o autor é o Sistema", async () => {
    await ownerDb.tarefa.update({ where: { id: tarefaSemMudanca }, data: { status: "PROTOCOLADO" } });
    const [ultimo] = (await eventos({ tarefaId: tarefaSemMudanca, evento: "STATUS" })).slice(-1);
    expect(ultimo).toMatchObject({ evento: "STATUS", depois: "Protocolado", autorId: null, autorNome: "Sistema" });
  });

  it("a edição do interno pelas funções da 3b gera exatamente um evento por mudança, sem duplicar", async () => {
    await editarTarefaDoInterno(interno, tarefaDoInterno, { nome: "Tarefa do interno editada", descricao: "Antes", prazo: PRAZO, responsavelUsuarioId: colega.usuarioId, responsavelId: null });
    await alterarStatusDoInterno(interno, tarefaDoInterno, "COM_EXIGENCIA_A_CUMPRIR");
    const historico = await eventos({ tarefaId: tarefaDoInterno });
    expect(resumo(historico)).toEqual([
      ["EDITADO", "Nome: Tarefa do interno", "Nome: Tarefa do interno editada"],
      ["STATUS", "Em andamento", "Com exigência a cumprir"],
    ]);
    for (const evento of historico) expect(evento).toMatchObject({ autorId: interno.usuarioId, autorNome: "interno" });
  });
});

describe("leitura, escrita e imutabilidade", () => {
  it("administração e interno atribuído leem o histórico do projeto e da tarefa; os demais não", async () => {
    for (const ctx of [admin, interno]) {
      expect(await comoUsuario(ctx, (tx) => tx.historicoItem.count({ where: { projetoId: projetoA } })), `${ctx.perfil} projeto`).toBeGreaterThan(0);
      expect(await comoUsuario(ctx, (tx) => tx.historicoItem.count({ where: { tarefaId: tarefaA } })), `${ctx.perfil} tarefa`).toBeGreaterThan(0);
    }
    for (const ctx of [internoAlheio, externo, cliente]) {
      expect(await comoUsuario(ctx, (tx) => tx.historicoItem.count({ where: { projetoId: projetoA } })), `${ctx.perfil} projeto`).toBe(0);
      expect(await comoUsuario(ctx, (tx) => tx.historicoItem.count({ where: { tarefaId: tarefaA } })), `${ctx.perfil} tarefa`).toBe(0);
      expect(await comoUsuario(ctx, (tx) => tx.historicoItem.count({ where: { subtarefaId: subtarefaA } })), `${ctx.perfil} subtarefa`).toBe(0);
    }
  });

  it("as funções de leitura da aplicação respeitam o perfil", async () => {
    expect((await listarHistoricoDoProjeto(admin, projetoA)).length).toBeGreaterThan(0);
    expect((await listarHistoricoDoProjeto(interno, projetoA)).length).toBeGreaterThan(0);
    expect(await listarHistoricoDoProjeto(internoAlheio, projetoA)).toEqual([]);
    expect(await listarHistoricoDoProjeto(externo, projetoA)).toEqual([]);
    expect(await listarHistoricoDoProjeto(cliente, projetoA)).toEqual([]);
    const daTarefa = await listarHistoricoDaTarefa(admin, tarefaA);
    expect(daTarefa.some((e) => e.subtarefaTitulo === "Subtarefa A renomeada")).toBe(true);
  });

  it("a aplicação não escreve, não altera e não apaga o histórico, e as funções de escrita não são dela", async () => {
    await expect(comoUsuario(admin, (tx) => tx.historicoItem.create({ data: { projetoId: projetoA, evento: "EDITADO", autorNome: "x" } }))).rejects.toThrow();
    await expect(comoUsuario(admin, (tx) => tx.historicoItem.deleteMany({ where: { projetoId: projetoA } }))).rejects.toThrow();
    await expect(comoUsuario(admin, (tx) => tx.historicoItem.updateMany({ where: { projetoId: projetoA }, data: { depois: "x" } }))).rejects.toThrow();
    await expect(comoUsuario(admin, (tx) => tx.$executeRaw`SELECT registrar_alteracao_automatica('PROJETO', ${projetoA}, 'EDITADO', 'a', 'b')`)).rejects.toThrow(/permission denied|permissão negada/i);
  });

  it("a dona das tabelas também não altera um evento, e o banco recusa evento inventado e mais de um alvo", async () => {
    await expect(ownerDb.historicoItem.updateMany({ where: { projetoId: projetoA }, data: { evento: "STATUS" } })).rejects.toThrow("Histórico imutável.");
    await expect(ownerDb.historicoItem.create({ data: { projetoId: projetoA, evento: "INVENTADO", autorNome: "x" } })).rejects.toThrow();
    await expect(ownerDb.historicoItem.create({ data: { projetoId: projetoA, tarefaId: tarefaA, evento: "EDITADO", autorNome: "x" } })).rejects.toThrow();
    await expect(ownerDb.historicoItem.create({ data: { evento: "EDITADO", autorNome: "x" } })).rejects.toThrow();
    await expect(ownerDb.historicoItem.create({ data: { projetoId: projetoA, evento: "DESATIVADO", autorNome: "x" } })).resolves.toBeTruthy();
  });

  it("apagar o usuário do autor deixa o evento, sem a chave e com o nome", async () => {
    const descartavel = await usuario("autor-descartavel", "ADMIN");
    await comoUsuario(descartavel, (tx) => tx.tarefa.update({ where: { id: tarefaSemMudanca }, data: { nome: "Nome pelo descartável" } }));
    const evento = (await eventos({ tarefaId: tarefaSemMudanca, depois: "Nome: Nome pelo descartável" }))[0];
    expect(evento).toMatchObject({ autorId: descartavel.usuarioId, autorNome: "autor-descartavel" });
    await ownerDb.usuario.delete({ where: { id: descartavel.usuarioId } });
    expect(await ownerDb.historicoItem.findUniqueOrThrow({ where: { id: evento.id } })).toMatchObject({ autorId: null, autorNome: "autor-descartavel" });
  });
});
