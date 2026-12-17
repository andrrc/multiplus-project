/**
 * Fase 4b-2, avisos com contexto: o aviso guarda só o alvo (tipo e id); "Cliente · Projeto" e o trecho do comentário são lidos na
 * hora, sob o RLS de quem abre a caixa; "Ver comprovantes" só nos pedidos pendentes com arquivos; a caixa lista os últimos 90 dias
 * e nada é apagado. Perfil permitido e negado em cada regra. Análise: docs/analises/fase4-avisos-com-contexto.md.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { enviarEmail } from "@/lib/email";
import { abrirNotificacao, contarNotificacoesNaoLidas, dispararEventoNotificacao, listarNotificacoes } from "@/lib/notificacoes";
import { cancelarSolicitacaoConclusao, decidirSolicitacaoConclusao } from "@/lib/projetos-tarefas";
import { ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

vi.mock("@/lib/email", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/email")>();
  return { ...original, enviarEmail: vi.fn(async () => {}) };
});

const NOME_CLIENTE = "Indústria Alfa Contexto";
const NOME_PROJETO = "Gestão ambiental Contexto";
const NOME_OUTRO_CLIENTE = "Empresa Beta Contexto";
const NOME_OUTRO_PROJETO = "Projeto Beta Contexto";
const COMENTARIO = "Segue o laudo revisado. Preciso que a conferência seja feita antes da vistoria de sexta.";
const DIA_MS = 24 * 60 * 60 * 1000;

let clienteId: string;
let projetoId: string;
let outroProjetoId: string;
let tarefaId: string;
let subtarefaId: string;
let tarefaDoOutroId: string;
let comentarioId: string;
let comentarioDoOutroId: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let clienteDoPortal: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], clienteDoUsuario?: string) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, clienteId: clienteDoUsuario, email: `${nome}@avisos-contexto.teste` } });
  return { usuarioId: id, perfil };
}

type DadosAviso = { evento?: "COBRANCA" | "NOVO_COMENTARIO" | "CONCLUSAO_SOLICITADA" | "ATRIBUICAO_RECEBIDA" | "MENSAGEM_ITEM"; alvoTipo?: "PROJETO" | "TAREFA" | "SUBTAREFA" | null; alvoId?: string | null; entidadeId?: string | null; criadaEm?: Date; lida?: boolean; titulo?: string; url?: string };

/** Grava um aviso direto na tabela, como o disparo grava (com a role dona), para montar a caixa de quem vai ler. */
async function aviso(ctx: ContextoUsuario, dados: DadosAviso = {}) {
  return ownerDb.notificacao.create({ data: {
    usuarioId: ctx.usuarioId, evento: dados.evento ?? "COBRANCA", titulo: dados.titulo ?? "Aviso de teste", mensagem: "Mensagem de teste",
    url: dados.url ?? "/minhas-tarefas", entidadeId: dados.entidadeId ?? null, alvoTipo: dados.alvoTipo ?? null, alvoId: dados.alvoId ?? null,
    criadaEm: dados.criadaEm ?? new Date(), lida: dados.lida ?? false,
  } });
}

const caixa = async (ctx: ContextoUsuario) => (await listarNotificacoes(ctx)).itens;
const unico = async (ctx: ContextoUsuario) => { const itens = await caixa(ctx); expect(itens).toHaveLength(1); return itens[0]; };

beforeAll(async () => {
  await limparFixtures();
  clienteId = (await ownerDb.cliente.create({ data: { razaoSocial: NOME_CLIENTE, segmento: "Teste", origemContato: "Teste" } })).id;
  const outroCliente = await ownerDb.cliente.create({ data: { razaoSocial: NOME_OUTRO_CLIENTE, segmento: "Teste", origemContato: "Teste" } });
  projetoId = (await ownerDb.projeto.create({ data: { clienteId, nome: NOME_PROJETO } })).id;
  outroProjetoId = (await ownerDb.projeto.create({ data: { clienteId: outroCliente.id, nome: NOME_OUTRO_PROJETO } })).id;
  [admin, interno, internoAlheio, externo, clienteDoPortal] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", clienteId),
  ]);
  tarefaId = (await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa do contexto", prazo: new Date("2035-01-05T00:00:00.000Z"), status: "EM_ANDAMENTO", responsavelUsuarioId: externo.usuarioId } })).id;
  subtarefaId = (await ownerDb.subtarefa.create({ data: { tarefaId, titulo: "Subtarefa do contexto", atribuidoAUsuarioId: externo.usuarioId } })).id;
  tarefaDoOutroId = (await ownerDb.tarefa.create({ data: { projetoId: outroProjetoId, nome: "Tarefa do outro projeto", prazo: new Date("2035-01-05T00:00:00.000Z"), status: "EM_ANDAMENTO" } })).id;
  await ownerDb.atribuicao.create({ data: { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId } });
  await ownerDb.atribuicao.create({ data: { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: outroProjetoId } });
  const autor = admin.usuarioId;
  comentarioId = (await ownerDb.comentario.create({ data: { texto: COMENTARIO, autorId: autor, tarefaId } })).id;
  comentarioDoOutroId = (await ownerDb.comentario.create({ data: { texto: "Comentário do outro projeto.", autorId: autor, tarefaId: tarefaDoOutroId } })).id;
});

beforeEach(async () => {
  await ownerDb.notificacao.deleteMany();
  vi.mocked(enviarEmail).mockClear();
});

afterAll(async () => {
  await ownerDb.notificacao.deleteMany();
  await limparFixtures();
  await fecharConexoes();
});

describe("o aviso guarda só o alvo", () => {
  it("o disparo grava tipo e id do alvo; sem alvo, os dois ficam nulos; nenhum nome ou texto é copiado", async () => {
    await dispararEventoNotificacao("COBRANCA", { titulo: "Cobrança: Tarefa", mensagem: "Alguém pede uma atualização.", url: `/tarefas/${tarefaId}`, entidadeId: tarefaId, alvo: { tipo: "TAREFA", id: tarefaId }, usuarioIds: [admin.usuarioId] });
    await dispararEventoNotificacao("COBRANCA", { titulo: "Cobrança sem alvo", mensagem: "Sem alvo.", url: "/tarefas", usuarioIds: [interno.usuarioId] });
    const comAlvo = await ownerDb.notificacao.findFirstOrThrow({ where: { usuarioId: admin.usuarioId } });
    const semAlvo = await ownerDb.notificacao.findFirstOrThrow({ where: { usuarioId: interno.usuarioId } });
    expect(comAlvo).toMatchObject({ alvoTipo: "TAREFA", alvoId: tarefaId });
    expect(semAlvo).toMatchObject({ alvoTipo: null, alvoId: null });
    expect(JSON.stringify(comAlvo)).not.toContain(NOME_CLIENTE);
    expect(JSON.stringify(comAlvo)).not.toContain(NOME_PROJETO);
  });

  it("o banco recusa um alvo pela metade (tipo sem id, ou id sem tipo)", async () => {
    await expect(aviso(admin, { alvoTipo: "TAREFA", alvoId: null })).rejects.toThrow(/notificacoes_alvo_completo/);
    await expect(aviso(admin, { alvoTipo: null, alvoId: tarefaId })).rejects.toThrow(/notificacoes_alvo_completo/);
  });
});

describe("contexto Cliente · Projeto, lido sob o RLS de quem abre a caixa", () => {
  it("a administração vê cliente e projeto nos três níveis de alvo", async () => {
    await aviso(admin, { alvoTipo: "PROJETO", alvoId: projetoId });
    await aviso(admin, { alvoTipo: "TAREFA", alvoId: tarefaId });
    await aviso(admin, { alvoTipo: "SUBTAREFA", alvoId: subtarefaId });
    const itens = await caixa(admin);
    expect(itens).toHaveLength(3);
    expect(itens.map((item) => item.contexto)).toEqual(Array(3).fill(`${NOME_CLIENTE} · ${NOME_PROJETO}`));
  });

  it("o aviso sem alvo (os de antes da 4b-2) não tem linha de contexto, e a caixa continua abrindo", async () => {
    await aviso(admin);
    expect((await unico(admin)).contexto).toBeNull();
  });

  it("o interno atribuído ao projeto vê o contexto; o interno de outro projeto não vê nada", async () => {
    await aviso(interno, { alvoTipo: "TAREFA", alvoId: tarefaId });
    await aviso(internoAlheio, { alvoTipo: "TAREFA", alvoId: tarefaId });
    expect((await unico(interno)).contexto).toBe(`${NOME_CLIENTE} · ${NOME_PROJETO}`);
    expect((await unico(internoAlheio)).contexto).toBeNull();
  });

  it("quem perde o acesso ao item deixa de ver cliente e projeto, o que um nome copiado para o aviso não faria", async () => {
    await aviso(interno, { alvoTipo: "TAREFA", alvoId: tarefaId });
    expect((await unico(interno)).contexto).toBe(`${NOME_CLIENTE} · ${NOME_PROJETO}`);
    await ownerDb.atribuicao.deleteMany({ where: { usuarioId: interno.usuarioId } });
    try {
      expect((await unico(interno)).contexto).toBeNull();
    } finally {
      await ownerDb.atribuicao.create({ data: { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId } });
    }
  });

  it("projeto desativado some do contexto de quem não é administrador, e a administração continua vendo", async () => {
    await aviso(interno, { alvoTipo: "PROJETO", alvoId: projetoId });
    await aviso(admin, { alvoTipo: "PROJETO", alvoId: projetoId });
    await ownerDb.projeto.update({ where: { id: projetoId }, data: { ativo: false } });
    try {
      expect((await unico(interno)).contexto).toBeNull();
      expect((await unico(admin)).contexto).toBe(`${NOME_CLIENTE} · ${NOME_PROJETO}`);
    } finally {
      await ownerDb.projeto.update({ where: { id: projetoId }, data: { ativo: true } });
    }
  });

  it("o externo vê o contexto da tarefa que é dele, e nada de um projeto em que não trabalha", async () => {
    await aviso(externo, { alvoTipo: "SUBTAREFA", alvoId: subtarefaId });
    expect((await unico(externo)).contexto).toBe(`${NOME_CLIENTE} · ${NOME_PROJETO}`);
    const alheio = await aviso(externo, { alvoTipo: "TAREFA", alvoId: tarefaDoOutroId });
    const itens = await caixa(externo);
    expect(itens.find((item) => item.id === alheio.id)?.contexto).toBeNull();
    expect(JSON.stringify(itens)).not.toContain(NOME_OUTRO_CLIENTE);
    expect(JSON.stringify(itens)).not.toContain(NOME_OUTRO_PROJETO);
  });

  it("o cliente do portal vê só a própria empresa e o projeto dela, nunca os de outra", async () => {
    await aviso(clienteDoPortal, { alvoTipo: "PROJETO", alvoId: projetoId });
    const doOutro = await aviso(clienteDoPortal, { alvoTipo: "PROJETO", alvoId: outroProjetoId });
    const itens = await caixa(clienteDoPortal);
    expect(itens.find((item) => item.id !== doOutro.id)?.contexto).toContain(NOME_PROJETO);
    expect(itens.find((item) => item.id === doOutro.id)?.contexto).toBeNull();
  });

  it("um alvo que não existe mais não derruba a caixa", async () => {
    await aviso(admin, { alvoTipo: "TAREFA", alvoId: "tarefa-que-nao-existe" });
    await aviso(admin, { alvoTipo: "SUBTAREFA", alvoId: "subtarefa-que-nao-existe" });
    const itens = await caixa(admin);
    expect(itens).toHaveLength(2);
    expect(itens.every((item) => item.contexto === null)).toBe(true);
  });
});

describe("trecho do comentário", () => {
  const novoComentario = (ctx: ContextoUsuario, entidadeId: string | null = comentarioId) =>
    aviso(ctx, { evento: "NOVO_COMENTARIO", entidadeId, alvoTipo: "TAREFA", alvoId: tarefaId });

  it("a administração e o interno atribuído veem o trecho, lido na hora; nada dele é gravado no aviso", async () => {
    const paraAdmin = await novoComentario(admin);
    await novoComentario(interno);
    expect(JSON.stringify(paraAdmin)).not.toContain("Segue o laudo");
    expect((await unico(admin)).trecho).toBe(COMENTARIO);
    expect((await unico(interno)).trecho).toBe(COMENTARIO);
  });

  it("comentário longo vem cortado no fim de uma palavra, com reticências", async () => {
    const longo = (await ownerDb.comentario.create({ data: { texto: `${"Atualização ".repeat(40)}final`, autorId: admin.usuarioId, tarefaId } })).id;
    await novoComentario(admin, longo);
    const { trecho } = await unico(admin);
    expect(trecho).not.toBeNull();
    expect(Array.from(trecho ?? "").length).toBeLessThanOrEqual(140);
    expect(trecho?.endsWith("…")).toBe(true);
  });

  it("o interno de outro projeto não lê o comentário (RLS): sem trecho", async () => {
    await novoComentario(internoAlheio);
    expect((await unico(internoAlheio)).trecho).toBeNull();
  });

  it("o externo e o cliente nunca recebem o trecho, mesmo com um aviso de comentário apontando para ele", async () => {
    await novoComentario(externo);
    await novoComentario(clienteDoPortal);
    expect((await unico(externo)).trecho).toBeNull();
    expect((await unico(clienteDoPortal)).trecho).toBeNull();
  });

  it("só o aviso de comentário leva trecho: outros tipos com o mesmo id não", async () => {
    await aviso(admin, { evento: "COBRANCA", entidadeId: comentarioId, alvoTipo: "TAREFA", alvoId: tarefaId });
    expect((await unico(admin)).trecho).toBeNull();
  });

  it("o aviso de comentário de outro projeto mostra o trecho certo para quem tem acesso a ele", async () => {
    await novoComentario(internoAlheio, comentarioDoOutroId);
    expect((await unico(internoAlheio)).trecho).toBe("Comentário do outro projeto.");
  });
});

describe("Ver comprovantes", () => {
  async function pedido(opcoes: { arquivos: number }) {
    const tarefaDoPedido = (await ownerDb.tarefa.create({ data: { projetoId, nome: `Pedido ${Math.random()}`, prazo: new Date("2035-01-05T00:00:00.000Z"), status: "EM_ANDAMENTO", responsavelUsuarioId: externo.usuarioId } })).id;
    const envio = await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: tarefaDoPedido, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", statusAnterior: "EM_ANDAMENTO" } });
    for (let i = 0; i < opcoes.arquivos; i += 1) {
      await ownerDb.arquivoComprovante.create({ data: { tarefaId: tarefaDoPedido, solicitacaoId: envio.id, chave: `avisos-contexto/${envio.id}-${i}.pdf`, nomeOriginal: "laudo.pdf", tipo: "application/pdf", tamanhoBytes: 10, enviadoPorId: externo.usuarioId, enviadoPorNome: "externo" } });
    }
    return { envio, tarefaDoPedido };
  }
  /** Decide pelas funções da aplicação: o banco só aceita a decisão por esse caminho. */
  const decidir = async (envioId: string, como: "APROVADA" | "REJEITADA" | "CANCELADA") => {
    if (como === "CANCELADA") await cancelarSolicitacaoConclusao(admin, envioId);
    else await decidirSolicitacaoConclusao(admin, envioId, como === "APROVADA", como === "REJEITADA" ? "Falta a assinatura." : null);
  };
  const avisoDoPedido = (ctx: ContextoUsuario, envioId: string, tarefaDoPedido: string) =>
    aviso(ctx, { evento: "CONCLUSAO_SOLICITADA", entidadeId: envioId, alvoTipo: "TAREFA", alvoId: tarefaDoPedido });

  it("pedido pendente com arquivos: a administração vê 'Ver comprovantes' e o interno, 'Conferir'", async () => {
    const { envio, tarefaDoPedido } = await pedido({ arquivos: 2 });
    await avisoDoPedido(admin, envio.id, tarefaDoPedido);
    await avisoDoPedido(interno, envio.id, tarefaDoPedido);
    expect((await unico(admin)).rotuloAcao).toBe("Ver comprovantes");
    expect((await unico(interno)).rotuloAcao).toBe("Conferir");
  });

  it("pedido pendente sem arquivos continua 'Abrir registro'", async () => {
    const { envio, tarefaDoPedido } = await pedido({ arquivos: 0 });
    await avisoDoPedido(admin, envio.id, tarefaDoPedido);
    expect((await unico(admin)).rotuloAcao).toBe("Abrir registro");
  });

  it("pedido já decidido ou cancelado volta a 'Abrir registro'", async () => {
    for (const status of ["APROVADA", "REJEITADA", "CANCELADA"] as const) {
      await ownerDb.notificacao.deleteMany();
      const { envio, tarefaDoPedido } = await pedido({ arquivos: 1 });
      await avisoDoPedido(admin, envio.id, tarefaDoPedido);
      await decidir(envio.id, status);
      expect((await unico(admin)).rotuloAcao, status).toBe("Abrir registro");
    }
  });

  it("o botão muda quando o pedido é decidido depois do aviso (o rótulo é calculado na hora)", async () => {
    const { envio, tarefaDoPedido } = await pedido({ arquivos: 1 });
    await avisoDoPedido(admin, envio.id, tarefaDoPedido);
    expect((await unico(admin)).rotuloAcao).toBe("Ver comprovantes");
    await decidir(envio.id, "APROVADA");
    expect((await unico(admin)).rotuloAcao).toBe("Abrir registro");
  });

  it("o externo vê só 'Abrir', inclusive no aviso do pedido dele; o cliente nunca recebe o aviso e, se recebesse, veria 'Abrir registro'", async () => {
    const { envio, tarefaDoPedido } = await pedido({ arquivos: 1 });
    await avisoDoPedido(externo, envio.id, tarefaDoPedido);
    await aviso(externo, { evento: "COBRANCA" });
    expect((await caixa(externo)).map((item) => item.rotuloAcao)).toEqual(["Abrir", "Abrir"]);
    await avisoDoPedido(clienteDoPortal, envio.id, tarefaDoPedido);
    expect((await unico(clienteDoPortal)).rotuloAcao).toBe("Abrir registro");
  });

  /** O aviso de resposta, como `avisarResultadoConclusao` grava: id do pedido e a decisão na chave de deduplicação. */
  const avisoDaResposta = (ctx: ContextoUsuario, envioId: string, tarefaDoPedido: string, chave: "aprovada" | "rejeitada") =>
    ownerDb.notificacao.create({ data: {
      usuarioId: ctx.usuarioId, evento: "CONCLUSAO_SOLICITADA", titulo: "Resposta", url: "/minhas-tarefas",
      mensagem: chave === "rejeitada" ? "Admin não confirmou a conclusão de tarefa X. Comentário: Falta a assinatura." : "Admin confirmou a conclusão de tarefa X.",
      entidadeId: envioId, alvoTipo: "TAREFA", alvoId: tarefaDoPedido, dedupeKey: `solicitacao-conclusao:${envioId}:${chave}:${ctx.usuarioId}`,
    } });

  it("a resposta rejeitada traz o resultado e o motivo, lido do pedido por quem pediu; a confirmada, só o resultado", async () => {
    const rejeitado = await pedido({ arquivos: 0 });
    await decidir(rejeitado.envio.id, "REJEITADA");
    await avisoDaResposta(externo, rejeitado.envio.id, rejeitado.tarefaDoPedido, "rejeitada");
    const recusa = await unico(externo);
    expect(recusa.resultado).toBe("rejeitada");
    expect(recusa.motivo).toBe("Falta a assinatura.");

    await ownerDb.notificacao.deleteMany();
    const aprovado = await pedido({ arquivos: 0 });
    await decidir(aprovado.envio.id, "APROVADA");
    await avisoDaResposta(externo, aprovado.envio.id, aprovado.tarefaDoPedido, "aprovada");
    const confirmacao = await unico(externo);
    expect(confirmacao.resultado).toBe("confirmada");
    expect(confirmacao.motivo).toBeNull();
  });

  it("quem não lê o pedido pelo RLS (interno de outro projeto) vê o resultado, mas não o motivo", async () => {
    const rejeitado = await pedido({ arquivos: 0 });
    await decidir(rejeitado.envio.id, "REJEITADA");
    await avisoDaResposta(internoAlheio, rejeitado.envio.id, rejeitado.tarefaDoPedido, "rejeitada");
    const item = await unico(internoAlheio);
    expect(item.resultado).toBe("rejeitada");
    expect(item.motivo).toBeNull();
  });

  it("aviso de pedido ainda pendente não tem resultado nem motivo", async () => {
    const { envio, tarefaDoPedido } = await pedido({ arquivos: 1 });
    await avisoDoPedido(interno, envio.id, tarefaDoPedido);
    const item = await unico(interno);
    expect(item.resultado).toBeNull();
    expect(item.motivo).toBeNull();
  });
});

describe("abrir o aviso marca como lido", () => {
  it("o próprio aviso é marcado e devolve o endereço gravado", async () => {
    const proprio = await aviso(interno);
    const outro = await aviso(interno, { titulo: "Outro aviso" });
    expect(await abrirNotificacao(interno, proprio.id)).toBe("/minhas-tarefas");
    expect((await ownerDb.notificacao.findUniqueOrThrow({ where: { id: proprio.id } })).lida).toBe(true);
    expect((await ownerDb.notificacao.findUniqueOrThrow({ where: { id: outro.id } })).lida).toBe(false);
  });

  it("o aviso de outra pessoa não é marcado nem revela o endereço", async () => {
    const doAdmin = await aviso(admin);
    expect(await abrirNotificacao(interno, doAdmin.id)).toBeNull();
    expect(await abrirNotificacao(externo, doAdmin.id)).toBeNull();
    expect((await ownerDb.notificacao.findUniqueOrThrow({ where: { id: doAdmin.id } })).lida).toBe(false);
  });

  it("id inexistente devolve nada", async () => {
    expect(await abrirNotificacao(interno, "00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("abre a subtarefa do aviso antigo e preserva a âncora de uma conversa", async () => {
    const alvo = { alvoTipo: "SUBTAREFA" as const, alvoId: subtarefaId };
    const tarefa = `/minhas-tarefas/${tarefaId}`;
    const foco = `${tarefa}?subtarefa=${subtarefaId}`;
    const antigo = await aviso(externo, { ...alvo, url: tarefa });
    const conversa = await aviso(externo, { ...alvo, evento: "MENSAGEM_ITEM", url: `${foco}#mensagens-${subtarefaId}` });

    await expect(abrirNotificacao(externo, antigo.id)).resolves.toBe(`${foco}#subtarefa-${subtarefaId}`);
    await expect(abrirNotificacao(externo, conversa.id)).resolves.toBe(`${foco}#mensagens-${subtarefaId}`);
    expect((await caixa(externo)).every((item) => item.lida)).toBe(true);
  });

  it("não abre a subtarefa transferida, mesmo quando o externo continua com acesso à tarefa", async () => {
    const transferida = await ownerDb.subtarefa.create({ data: { tarefaId, titulo: "Transferida", atribuidoAUsuarioId: interno.usuarioId } });
    const antigo = await aviso(externo, { alvoTipo: "SUBTAREFA", alvoId: transferida.id, url: `/minhas-tarefas/${tarefaId}` });

    await expect(abrirNotificacao(externo, antigo.id)).resolves.toBeNull();
    expect((await unico(externo)).lida).toBe(true);
  });
});

describe("a caixa mostra os últimos 90 dias, e nada é apagado", () => {
  it("o aviso de 91 dias não é listado nem conta como não lido, mas continua na tabela; o de 89 dias aparece", async () => {
    const agora = new Date();
    const antigo = await aviso(admin, { titulo: "Aviso de 91 dias", criadaEm: new Date(agora.getTime() - 91 * DIA_MS) });
    await aviso(admin, { titulo: "Aviso de 89 dias", criadaEm: new Date(agora.getTime() - 89 * DIA_MS) });
    await aviso(admin, { titulo: "Aviso de hoje" });
    const { itens, naoLidas } = await listarNotificacoes(admin, agora);
    expect(itens.map((item) => item.titulo).sort()).toEqual(["Aviso de 89 dias", "Aviso de hoje"]);
    expect(naoLidas).toBe(2);
    expect(await contarNotificacoesNaoLidas(admin, agora)).toBe(2);
    expect(await ownerDb.notificacao.count({ where: { id: antigo.id } })).toBe(1);
    expect(await ownerDb.notificacao.count({ where: { usuarioId: admin.usuarioId } })).toBe(3);
  });

  it("cada pessoa continua lendo só os próprios avisos, com ou sem contexto", async () => {
    await aviso(admin, { alvoTipo: "TAREFA", alvoId: tarefaId });
    await aviso(interno, { alvoTipo: "TAREFA", alvoId: tarefaId });
    expect(await caixa(admin)).toHaveLength(1);
    expect(await caixa(interno)).toHaveLength(1);
    expect(await caixa(internoAlheio)).toHaveLength(0);
    expect(await caixa(externo)).toHaveLength(0);
  });
});
