/**
 * Painel do colaborador interno (segunda entrega), contra o Postgres de verdade e pela role restrita pelo RLS: os comprovantes
 * que ele confere, os nomes de quem está com as subtarefas e as menções não lidas. Nada novo no banco: as consultas usam
 * `pode_decidir_solicitacao_delegada` e `responsaveis_da_equipe`, e cada caso testa o interno do projeto e o de fora.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listarConferenciasDoInterno, responsaveisDasSubtarefas } from "@/lib/projetos-tarefas";
import { listarComentariosNaoLidos } from "@/lib/notificacoes";
import { fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";

let admin: { id: string };
let interno: { id: string };
let deFora: { id: string };
let colega: { id: string };
let externo: { id: string };
let tarefaDoInterno: { id: string };
let subtarefaDaColega: { id: string };
let pedidoDoExterno: { id: string };

const ctx = (usuario: { id: string }, perfil: "ADMIN" | "ADMIN_INTERNO") => ({ usuarioId: usuario.id, perfil });

beforeAll(async () => {
  await limparFixtures();
  const usuario = (nome: string, email: string, perfil: "ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO") => ownerDb.usuario.create({ data: { nome, email, perfil } });
  admin = await usuario("Talita painel", "talita.painel@teste.local", "ADMIN");
  interno = await usuario("Interno painel", "interno.painel@teste.local", "ADMIN_INTERNO");
  deFora = await usuario("Interno de fora", "fora.painel@teste.local", "ADMIN_INTERNO");
  colega = await usuario("Colega painel", "colega.painel@teste.local", "ADMIN_INTERNO");
  externo = await usuario("Externo painel", "externo.painel@teste.local", "ADMIN_EXTERNO");

  const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Painel Interno Ltda", cnpj: "30000000000901", segmento: "Indústria", origemContato: "Indicação" } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "P painel" } });
  await ownerDb.atribuicao.create({ data: { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projeto.id } });

  // O externo enviou comprovante numa tarefa dele; o próprio interno pediu a conclusão de outra (essa é da administração).
  const tarefaDoExterno = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Fotos do externo", status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } });
  await ownerDb.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefaDoExterno.id } });
  pedidoDoExterno = await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: tarefaDoExterno.id, solicitadoPorId: externo.id, solicitadoPorNome: "Externo painel", statusAnterior: "EM_ANDAMENTO" } });
  await ownerDb.arquivoComprovante.create({ data: {
    tarefaId: tarefaDoExterno.id, solicitacaoId: pedidoDoExterno.id, chave: `comprovantes/${pedidoDoExterno.id}/0.jpg`, nomeOriginal: "foto.jpg",
    tipo: "image/jpeg", tamanhoBytes: 1000, enviadoPorId: externo.id, enviadoPorNome: "Externo painel",
  } });
  tarefaDoInterno = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa do interno", status: "EM_ANDAMENTO", responsavelUsuarioId: interno.id } });
  const tarefaPedida = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Pedida pelo interno", status: "EM_ANDAMENTO", responsavelUsuarioId: interno.id } });
  await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: tarefaPedida.id, solicitadoPorId: interno.id, solicitadoPorNome: "Interno painel", statusAnterior: "EM_ANDAMENTO" } });
  subtarefaDaColega = await ownerDb.subtarefa.create({ data: { tarefaId: tarefaDoInterno.id, titulo: "Parte da colega", atribuidoAUsuarioId: colega.id } });

  // Avisos do interno: uma menção não lida conta; a lida, a confirmação do autor e outro evento não.
  const aviso = (usuarioId: string, dados: { evento?: "NOVO_COMENTARIO" | "COBRANCA"; titulo?: string; lida?: boolean; mensagem: string }) =>
    ownerDb.notificacao.create({ data: { usuarioId, evento: dados.evento ?? "NOVO_COMENTARIO", titulo: dados.titulo ?? "Você foi mencionado em um comentário", mensagem: dados.mensagem, lida: dados.lida ?? false } });
  await aviso(interno.id, { mensagem: "Menção nova" });
  await aviso(interno.id, { mensagem: "Menção lida", lida: true });
  await aviso(interno.id, { mensagem: "Confirmação do autor", titulo: "Menção enviada em comentário" });
  await aviso(interno.id, { mensagem: "Cobrança", evento: "COBRANCA", titulo: "Cobrança" });
  await aviso(deFora.id, { mensagem: "Menção de outra pessoa" });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("comprovantes para conferir", () => {
  it("o interno do projeto vê só o pedido do externo, que ele pode decidir", async () => {
    const pedidos = await listarConferenciasDoInterno(ctx(interno, "ADMIN_INTERNO"));
    expect(pedidos.map((p) => p.id)).toEqual([pedidoDoExterno.id]);
    expect(pedidos[0]).toMatchObject({ solicitadoPorNome: "Externo painel", quantidadeArquivos: 1, tarefa: { nome: "Fotos do externo", projeto: { nome: "P painel" } } });
  });

  it("o interno de fora do projeto e a administração não recebem a lista", async () => {
    expect(await listarConferenciasDoInterno(ctx(deFora, "ADMIN_INTERNO"))).toEqual([]);
    expect(await listarConferenciasDoInterno(ctx(admin, "ADMIN"))).toEqual([]);
  });
});

describe("responsáveis das subtarefas", () => {
  it("o interno do projeto recebe o nome de quem está com a subtarefa", async () => {
    const mapa = await responsaveisDasSubtarefas(ctx(interno, "ADMIN_INTERNO"), [tarefaDoInterno.id]);
    expect(mapa.get(subtarefaDaColega.id)).toEqual({ usuarioId: colega.id, nome: "Colega painel", externo: false });
  });

  it("o interno de fora do projeto não recebe nome nenhum", async () => {
    const mapa = await responsaveisDasSubtarefas(ctx(deFora, "ADMIN_INTERNO"), [tarefaDoInterno.id]);
    expect(mapa.size).toBe(0);
  });
});

describe("menções e comentários", () => {
  it("lista só os avisos de comentário dele ainda não lidos, sem a confirmação do autor", async () => {
    const { itens, total } = await listarComentariosNaoLidos(ctx(interno, "ADMIN_INTERNO"));
    expect(total).toBe(1);
    expect(itens.map((i) => i.mensagem)).toEqual(["Menção nova"]);
  });
});
