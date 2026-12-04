/**
 * Fase 7 (docs/analises/fase7-subtarefa-a-iniciar.md): a subtarefa nasce "A iniciar" e passa a "Em andamento" quando o
 * responsável (ou o interno do projeto, ou a administração) começa, envia um comprovante ou pede a conclusão. Aqui se confere
 * quem pode começar, que o atalho do banco não serve para outra mudança, os caminhos automáticos, a cascata, as cópias e que
 * a subtarefa "A iniciar" vencida conta como atraso.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comecarSubtarefa, MENSAGEM_SEM_PERMISSAO_COMECAR } from "@/lib/comecar-subtarefa";
import { cancelarItemDoInterno, duplicarTarefaDoInterno } from "@/lib/escrita-do-interno";
import { concluirTarefa, criarSubtarefa, decidirSolicitacaoConclusao, solicitarConclusao } from "@/lib/projetos-tarefas";
import { duplicarProjeto } from "@/lib/duplicar-projeto";
import { listarClientes } from "@/lib/clientes";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

const PRAZO = new Date("2030-03-15T00:00:00.000Z");
const VENCIDO = new Date("2020-01-10T00:00:00.000Z");
let empresaId: string;
let projetoA: string;
let tarefaA: string;
let tarefaFechada: string;
let pessoaResponsavel: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let outroExterno: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@a-iniciar.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

const subtarefa = async (tarefaId: string, titulo: string, extra: Record<string, unknown> = {}) =>
  (await ownerDb.subtarefa.create({ data: { tarefaId, titulo, atribuidoAId: pessoaResponsavel, ...extra } as never })).id;
const situacao = async (id: string) => (await ownerDb.subtarefa.findUniqueOrThrow({ where: { id } })).status;

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa A iniciar", cnpj: "13MULTI5000286", segmento: "Teste", origemContato: "Teste" } });
  empresaId = empresa.id;
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, unidadeId: `principal-${empresa.id}`, nome: "Projeto A iniciar" } })).id;
  const projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, unidadeId: `principal-${empresa.id}`, nome: "Projeto de outro interno" } })).id;
  pessoaResponsavel = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Externo responsável", temAcesso: true } })).id;
  const outraPessoa = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Outro externo", temAcesso: true } })).id;
  [admin, interno, internoAlheio, externo, outroExterno, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO", { pessoaEnvolvidaId: pessoaResponsavel }),
    usuario("outro-externo", "ADMIN_EXTERNO", { pessoaEnvolvidaId: outraPessoa }),
    usuario("cliente", "CLIENTE", { clienteId: empresa.id }),
  ]);
  tarefaA = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Tarefa A iniciar", prazo: PRAZO, status: "EM_ANDAMENTO" } as never })).id;
  tarefaFechada = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Tarefa concluída", prazo: PRAZO, status: "CONCLUIDO" } as never })).id;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
  ] });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("subtarefa nova nasce A iniciar", () => {
  it("pelo padrão da coluna, pela administração e pelo interno do projeto", async () => {
    expect(await situacao(await subtarefa(tarefaA, "Pelo padrão"))).toBe("A_INICIAR");
    await criarSubtarefa(admin, { tarefaId: tarefaA, titulo: "Criada pela administração", atribuidoAId: pessoaResponsavel });
    await criarSubtarefa(interno, { tarefaId: tarefaA, titulo: "Criada pelo interno" });
    const criadas = await ownerDb.subtarefa.findMany({ where: { tarefaId: tarefaA, titulo: { in: ["Criada pela administração", "Criada pelo interno"] } } });
    expect(criadas.map((s) => s.status)).toEqual(["A_INICIAR", "A_INICIAR"]);
  });

  it("o interno não cria subtarefa já em andamento direto na tabela", async () => {
    await expect(comoUsuario(interno, (tx) => tx.subtarefa.create({ data: { tarefaId: tarefaA, titulo: "Direto em andamento", status: "EM_ANDAMENTO", atribuidoAUsuarioId: interno.usuarioId } }))).rejects.toThrow();
    expect(await ownerDb.subtarefa.count({ where: { titulo: "Direto em andamento" } })).toBe(0);
  });
});

describe("botão Começar", () => {
  it("o responsável começa: A iniciar vira Em andamento, com histórico em nome dele", async () => {
    const id = await subtarefa(tarefaA, "Começada pelo responsável");
    await expect(comecarSubtarefa(externo, id)).resolves.toEqual({ tarefaId: tarefaA });
    expect(await situacao(id)).toBe("EM_ANDAMENTO");
    const historico = await ownerDb.historicoItem.findMany({ where: { subtarefaId: id } });
    expect(historico.map((e) => [e.evento, e.antes, e.depois, e.autorId])).toEqual([["STATUS", "A iniciar", "Em andamento", externo.usuarioId]]);
    await expect(comecarSubtarefa(externo, id)).rejects.toThrow("Esta subtarefa já começou ou está fechada.");
  });

  it("o interno do projeto e a administração também começam", async () => {
    const doInterno = await subtarefa(tarefaA, "Começada pelo interno");
    const doAdmin = await subtarefa(tarefaA, "Começada pela administração");
    await comecarSubtarefa(interno, doInterno);
    await comecarSubtarefa(admin, doAdmin);
    expect([await situacao(doInterno), await situacao(doAdmin)]).toEqual(["EM_ANDAMENTO", "EM_ANDAMENTO"]);
  });

  it("outro externo, o interno de outro projeto e o cliente não começam, nem chamando o banco direto", async () => {
    const id = await subtarefa(tarefaA, "Ninguém de fora começa");
    await expect(comecarSubtarefa(outroExterno, id)).rejects.toThrow(MENSAGEM_SEM_PERMISSAO_COMECAR);
    await expect(comecarSubtarefa(internoAlheio, id)).rejects.toThrow(MENSAGEM_SEM_PERMISSAO_COMECAR);
    await expect(comecarSubtarefa(cliente, id)).rejects.toThrow(MENSAGEM_SEM_PERMISSAO_COMECAR);
    await expect(comoUsuario(cliente, (tx) => tx.$executeRaw`SELECT comecar_subtarefa(${id})`)).rejects.toThrow(/Sem permissão para começar/);
    await expect(comoUsuario(outroExterno, (tx) => tx.$executeRaw`SELECT comecar_subtarefa(${id})`)).rejects.toThrow(/Sem permissão para começar/);
    // A função que começa sem checar permissão é só do banco: a aplicação não tem acesso a ela.
    await expect(comoUsuario(externo, (tx) => tx.$queryRaw`SELECT iniciar_subtarefa_pelo_sistema(${id})`)).rejects.toThrow(/permission denied/);
    expect(await situacao(id)).toBe("A_INICIAR");
  });

  it("subtarefa de tarefa concluída não começa", async () => {
    const id = await subtarefa(tarefaFechada, "Em tarefa fechada");
    await expect(comecarSubtarefa(externo, id)).rejects.toThrow("A tarefa desta subtarefa está fechada.");
    expect(await situacao(id)).toBe("A_INICIAR");
  });

  it("o responsável não muda a situação direto na tabela, nem fingindo a liberação do banco", async () => {
    const id = await subtarefa(tarefaA, "Sem atalho");
    await expect(comoUsuario(externo, async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.comecar_subtarefa', ${id}, true)`;
      await tx.subtarefa.update({ where: { id }, data: { status: "EM_ANDAMENTO" } });
    })).rejects.toThrow();
    expect(await situacao(id)).toBe("A_INICIAR");
  });

  it("a liberação de começar não serve para mudar outro campo nem outra situação", async () => {
    const id = await subtarefa(tarefaA, "Liberação só para começar");
    const comLiberacao = (data: Record<string, unknown>) => ownerDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.perfil', 'ADMIN_EXTERNO', true)`;
      await tx.$executeRaw`SELECT set_config('app.usuario_id', ${externo.usuarioId}, true)`;
      await tx.$executeRaw`SELECT set_config('app.comecar_subtarefa', ${id}, true)`;
      await tx.subtarefa.update({ where: { id }, data });
    });
    await expect(comLiberacao({ status: "EM_ANDAMENTO", titulo: "Trocado junto" })).rejects.toThrow(/só muda a situação de A iniciar para Em andamento/);
    await expect(comLiberacao({ status: "CONCLUIDO" })).rejects.toThrow(/só muda a situação de A iniciar para Em andamento/);
    expect(await ownerDb.subtarefa.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "A_INICIAR", titulo: "Liberação só para começar" });
  });
});

describe("começo automático", () => {
  it("pedir a conclusão começa a subtarefa, e a devolução volta para Em andamento", async () => {
    const id = await subtarefa(tarefaA, "Pedido direto");
    const { solicitacao } = await solicitarConclusao(externo, "SUBTAREFA", id);
    expect(solicitacao.statusAnterior).toBe("EM_ANDAMENTO");
    expect(await situacao(id)).toBe("EM_ANDAMENTO");
    await decidirSolicitacaoConclusao(admin, solicitacao.id, false, "Falta a foto da placa.");
    expect(await situacao(id)).toBe("EM_ANDAMENTO");
  });

  it("enviar um comprovante começa a subtarefa", async () => {
    const id = await subtarefa(tarefaA, "Com comprovante", { comprovanteExigido: true, comprovanteQuantidade: 1 });
    await comoUsuario(externo, (tx) => tx.$queryRaw`
      SELECT registrar_arquivo_comprovante('SUBTAREFA', ${id}, ${"comprovantes/a-iniciar.jpg"}, ${"placa.jpg"}, 'image/jpeg', 2048) AS id`);
    expect(await situacao(id)).toBe("EM_ANDAMENTO");
    expect(await ownerDb.arquivoComprovante.count({ where: { subtarefaId: id } })).toBe(1);
  });
});

describe("cascata, cópias e atraso", () => {
  it("cancelar a tarefa cancela também a subtarefa A iniciar, com o rótulo certo no histórico", async () => {
    const tarefa = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Tarefa a cancelar", prazo: PRAZO, status: "EM_ANDAMENTO" } as never })).id;
    const aIniciar = await subtarefa(tarefa, "Ainda não começou");
    const emAndamento = await subtarefa(tarefa, "Já começou", { status: "EM_ANDAMENTO" });
    await cancelarItemDoInterno(interno, "TAREFA", tarefa, "Cliente desistiu do serviço.");
    expect([await situacao(aIniciar), await situacao(emAndamento)]).toEqual(["CANCELADO", "CANCELADO"]);
    const eventos = await ownerDb.historicoItem.findMany({ where: { subtarefaId: { in: [aIniciar, emAndamento] }, evento: "CANCELADO" }, orderBy: { antes: "asc" } });
    expect(eventos.map((e) => e.antes)).toEqual(["A iniciar", "Em andamento"]);
  });

  it("o interno cancela uma subtarefa A iniciar sozinha", async () => {
    const id = await subtarefa(tarefaA, "Cancelada sozinha");
    await cancelarItemDoInterno(interno, "SUBTAREFA", id, "Não será mais necessária.");
    expect(await situacao(id)).toBe("CANCELADO");
  });

  it("duplicar tarefa, duplicar projeto e a próxima ocorrência criam as subtarefas A iniciar", async () => {
    const origem = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Origem da cópia", prazo: PRAZO, status: "EM_ANDAMENTO" } as never })).id;
    await subtarefa(origem, "Copiada", { status: "EM_ANDAMENTO" });
    const copia = await duplicarTarefaDoInterno(interno, origem, { nome: "Cópia da tarefa", prazo: PRAZO, responsavelUsuarioId: interno.usuarioId });
    expect((await ownerDb.subtarefa.findMany({ where: { tarefaId: copia.id } })).map((s) => s.status)).toEqual(["A_INICIAR"]);

    const projetoOrigem = (await ownerDb.projeto.create({ data: { clienteId: empresaId, unidadeId: `principal-${empresaId}`, nome: "Projeto a duplicar" } })).id;
    const tarefaDoProjeto = (await ownerDb.tarefa.create({ data: { projetoId: projetoOrigem, nome: "Tarefa do projeto", prazo: PRAZO, status: "EM_ANDAMENTO" } as never })).id;
    await subtarefa(tarefaDoProjeto, "Do projeto", { status: "EM_ANDAMENTO" });
    const novoProjeto = await duplicarProjeto(admin, projetoOrigem, empresaId);
    const copiadas = await ownerDb.subtarefa.findMany({ where: { tarefa: { projetoId: novoProjeto.id } } });
    expect(copiadas.map((s) => s.status)).toEqual(["A_INICIAR"]);

    const recorrente = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Recorrente", prazo: PRAZO, prazoOriginal: PRAZO, periodicidade: "MENSAL", serieId: "serie-a-iniciar", status: "EM_ANDAMENTO" } as never })).id;
    await subtarefa(recorrente, "Da série", { status: "CONCLUIDO" });
    const { proxima } = await concluirTarefa(admin, recorrente);
    expect(proxima).not.toBeNull();
    expect((await ownerDb.subtarefa.findMany({ where: { tarefaId: proxima!.id } })).map((s) => s.status)).toEqual(["A_INICIAR"]);
  });

  it("subtarefa A iniciar vencida põe o cliente em atraso", async () => {
    const outra = await ownerDb.cliente.create({ data: { razaoSocial: "Cliente com atraso A iniciar", segmento: "Teste", origemContato: "Teste" } });
    const projeto = (await ownerDb.projeto.create({ data: { clienteId: outra.id, nome: "Projeto com atraso" } })).id;
    const tarefa = (await ownerDb.tarefa.create({ data: { projetoId: projeto, nome: "Tarefa no prazo", prazo: PRAZO, status: "EM_ANDAMENTO" } as never })).id;
    const id = (await ownerDb.subtarefa.create({ data: { tarefaId: tarefa, titulo: "Vencida sem começar", prazo: VENCIDO } })).id;
    expect(await situacao(id)).toBe("A_INICIAR");
    const linha = (await listarClientes(admin)).find((c) => c.id === outra.id);
    expect(linha?.emAtraso).toBe(true);
  });
});
