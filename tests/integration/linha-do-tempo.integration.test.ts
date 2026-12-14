/**
 * Fase 4a-2: os eventos da linha do tempo (histórico, conclusão, pedido de prazo, documento) são lidos pela política de leitura de
 * cada fonte. Só a administração e o interno do projeto os veem; externo, cliente e interno de outro projeto recebem lista vazia.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listarEventosDaLinhaDoTempo, juntarLinhaDoTempo } from "@/lib/linha-do-tempo";
import { decidirSolicitacaoConclusao } from "@/lib/projetos-tarefas";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

const PRAZO = new Date("2030-03-15T00:00:00.000Z");
let projetoA: string;
let projetoB: string;
let tarefaA: string;
let subtarefaA: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@linha-do-tempo.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

const rotulos = (eventos: Awaited<ReturnType<typeof listarEventosDaLinhaDoTempo>>) => eventos.map((e) => e.rotulo);

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Linha do Tempo", segmento: "Teste", origemContato: "Teste" } });
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto A", status: "EM_ANDAMENTO" } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto B" } })).id;
  [admin, interno, internoAlheio, externo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", { clienteId: empresa.id }),
  ]);
  tarefaA = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Vistoria", prazo: PRAZO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.usuarioId } })).id;
  subtarefaA = (await ownerDb.subtarefa.create({ data: { tarefaId: tarefaA, titulo: "Fotografar", prazo: PRAZO, atribuidoAUsuarioId: externo.usuarioId, status: "EM_ANDAMENTO" } })).id;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
    { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaA },
  ] });

  // Uma alteração da administração (vira histórico pelo gatilho), com a hora fixa só para a ordem ser previsível.
  await comoUsuario(admin, (tx) => tx.tarefa.update({ where: { id: tarefaA }, data: { prazo: new Date("2030-03-20T00:00:00.000Z") } }));
  await comoUsuario(admin, (tx) => tx.subtarefa.update({ where: { id: subtarefaA }, data: { descricao: "Com a câmera do celular" } }));
  await comoUsuario(admin, (tx) => tx.projeto.update({ where: { id: projetoA }, data: { status: "CONCLUIDO" } }));

  // Pedido de conclusão da tarefa recusado, e o da subtarefa aprovado.
  const pedidoTarefa = await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: tarefaA, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", statusAnterior: "EM_ANDAMENTO" } });
  await decidirSolicitacaoConclusao(admin, pedidoTarefa.id, false, "Falta a foto da fachada");
  const pedidoSub = await ownerDb.solicitacaoConclusao.create({ data: { subtarefaId: subtarefaA, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", statusAnterior: "EM_ANDAMENTO" } });
  await decidirSolicitacaoConclusao(admin, pedidoSub.id, true);
  // Pedido de prazo recusado, com a resposta.
  await ownerDb.pedidoPrazo.create({ data: {
    tarefaId: tarefaA, tipo: "PRAZO", solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", prazoAtual: PRAZO, prazoNovo: new Date("2030-04-01T00:00:00.000Z"),
    motivo: "Aguardando o cliente", status: "RECUSADO", decididoPorId: admin.usuarioId, decididoPorNome: "admin", decididoEm: new Date(), respostaDecisao: "Já houve prorrogação",
  } });
  await ownerDb.documento.create({ data: { classificacao: "OPERACIONAL", clienteId: empresa.id, projetoId: projetoA, nome: "Licença.pdf", link: "https://exemplo.com/licenca.pdf" } });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("linha do tempo da tarefa", () => {
  it("a administração vê o histórico, a conclusão e o pedido de prazo, da tarefa e da subtarefa", async () => {
    const eventos = await listarEventosDaLinhaDoTempo(admin, { tarefaId: tarefaA });
    expect(rotulos(eventos).sort()).toEqual([
      "Conclusão confirmada", "Conclusão pedida", "Conclusão pedida", "Conclusão recusada", "Editada", "Novo prazo pedido", "Novo prazo recusado", "Prazo", "Status",
    ]);
    const recusada = eventos.find((e) => e.rotulo === "Conclusão recusada");
    expect(recusada).toMatchObject({ motivo: "Falta a foto da fachada", autorNome: "admin", contexto: null });
    expect(eventos.find((e) => e.rotulo === "Conclusão confirmada")).toMatchObject({ contexto: "subtarefa Fotografar" });
    expect(eventos.find((e) => e.rotulo === "Editada")).toMatchObject({ contexto: "subtarefa Fotografar", depois: "Descrição: Com a câmera do celular" });
    expect(eventos.find((e) => e.rotulo === "Novo prazo recusado")).toMatchObject({ motivo: "Já houve prorrogação" });
    expect(eventos.find((e) => e.rotulo === "Prazo")).toMatchObject({ antes: "15/03/2030", depois: "20/03/2030", autorNome: "admin" });
    // A aprovação concluiu a subtarefa: o gatilho do histórico registrou a mudança de status, com quem decidiu.
    expect(eventos.find((e) => e.rotulo === "Status")).toMatchObject({ contexto: "subtarefa Fotografar", antes: "Em andamento", depois: "Concluído", autorNome: "admin" });
  });

  it("o interno atribuído ao projeto vê os mesmos eventos", async () => {
    const eventos = await listarEventosDaLinhaDoTempo(interno, { tarefaId: tarefaA });
    expect(eventos).toHaveLength(9);
  });

  it("interno de outro projeto, externo e cliente recebem lista vazia", async () => {
    for (const ctx of [internoAlheio, externo, cliente]) {
      expect(await listarEventosDaLinhaDoTempo(ctx, { tarefaId: tarefaA }), ctx.perfil).toEqual([]);
    }
  });

  it("o motivo da recusa e o pedido de prazo não aparecem para quem não é da equipe do projeto", async () => {
    const lido = await comoUsuario(internoAlheio, (tx) => tx.pedidoPrazo.count({ where: { tarefaId: tarefaA } }));
    expect(lido).toBe(0);
  });
});

describe("linha do tempo do projeto", () => {
  it("a administração vê o histórico do projeto, as conclusões decididas das tarefas e os documentos", async () => {
    const eventos = await listarEventosDaLinhaDoTempo(admin, { projetoId: projetoA });
    expect(rotulos(eventos).sort()).toEqual(["Conclusão recusada", "Documento adicionado", "Projeto criado", "Status"]);
    expect(eventos.find((e) => e.rotulo === "Projeto criado")).toMatchObject({ antes: null, depois: null, autorNome: "Sistema" });
    expect(eventos.find((e) => e.rotulo === "Conclusão recusada")).toMatchObject({ contexto: "tarefa Vistoria", motivo: "Falta a foto da fachada" });
    expect(eventos.find((e) => e.rotulo === "Documento adicionado")).toMatchObject({ detalhe: "Licença.pdf", autorNome: null });
    expect(eventos.find((e) => e.rotulo === "Status")).toMatchObject({ antes: "Em andamento", depois: "Concluído", autorNome: "admin" });
  });

  it("o interno atribuído vê, e os demais perfis recebem lista vazia", async () => {
    expect((await listarEventosDaLinhaDoTempo(interno, { projetoId: projetoA })).length).toBe(4);
    for (const ctx of [internoAlheio, externo, cliente]) {
      expect(await listarEventosDaLinhaDoTempo(ctx, { projetoId: projetoA }), ctx.perfil).toEqual([]);
    }
  });

  it("os eventos juntam com os comentários na ordem certa", async () => {
    const eventos = await listarEventosDaLinhaDoTempo(admin, { projetoId: projetoA });
    const comentario = { id: "comentario-novo", criadoEm: new Date(Date.now() + 60_000) };
    const { itens } = juntarLinhaDoTempo([comentario], eventos);
    expect(itens[0]).toMatchObject({ tipo: "COMENTARIO", id: "comentario-novo" });
    expect(itens).toHaveLength(eventos.length + 1);
  });
});
