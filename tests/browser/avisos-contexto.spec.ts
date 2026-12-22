/**
 * Fase 4b-2, avisos com contexto: a caixa de avisos mostra "Cliente · Projeto", o trecho do comentário e o botão "Ver comprovantes"
 * (no celular e no desktop, sem rolagem lateral); o aviso de mais de 90 dias sai da caixa; o externo vê o contexto, não vê o trecho e
 * o botão se chama "Abrir". Análise: docs/analises/fase4-avisos-com-contexto.md.
 */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hash as hashSenha } from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { rotaDaSubtarefaNoAviso } from "../../src/lib/notificacoes-rotas";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const tokenAdmin = randomBytes(32).toString("hex");
const tokenExterno = randomBytes(32).toString("hex");
const PRAZO = new Date("2035-01-05T00:00:00.000Z");
const DIA_MS = 24 * 60 * 60 * 1000;
const COMENTARIO = "Segue o laudo revisado. Preciso que a conferência seja feita antes da vistoria de sexta.";
let clienteId: string | undefined;
let contexto = "";
let tituloComentario = "";
let tituloPedido = "";
let tituloSemComprovante = "";
let tituloAntigo = "";
let urlDoPedido = "";
let destinoDaSubtarefa = "";
let alvoDoAvisoDoLink: { usuarioId: string; tarefaId: string; subtarefaId: string };
const emailDoLink = `externo-link-${sufixo}@teste.local`;

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: nome("Indústria Alfa"), segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: nome("Gestão ambiental"), status: "EM_ANDAMENTO" } });
  contexto = `${cliente.razaoSocial} · ${projeto.nome}`;
  const admin = await db.usuario.create({ data: { nome: "Admin dos avisos", perfil: "ADMIN", email: `admin-${sufixo}@teste.local` } });
  const externo = await db.usuario.create({ data: { nome: "Externo dos avisos", perfil: "ADMIN_EXTERNO", email: `externo-${sufixo}@teste.local` } });
  const tarefa = await db.tarefa.create({ data: { projetoId: projeto.id, nome: nome("Tarefa dos avisos"), prazo: PRAZO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } });
  const contaDoLink = await db.usuario.create({ data: {
    nome: "Externo do link", perfil: "ADMIN_EXTERNO", email: emailDoLink, senhaHash: await hashSenha(senha, 10),
  } });
  const subtarefa = await db.subtarefa.create({ data: {
    tarefaId: tarefa.id, titulo: "Fotos do link de e-mail", atribuidoAUsuarioId: contaDoLink.id,
  } });
  alvoDoAvisoDoLink = { usuarioId: contaDoLink.id, tarefaId: tarefa.id, subtarefaId: subtarefa.id };
  destinoDaSubtarefa = rotaDaSubtarefaNoAviso(tarefa.id, subtarefa.id, "/minhas-tarefas");
  const comentario = await db.comentario.create({ data: { texto: COMENTARIO, autorId: admin.id, tarefaId: tarefa.id } });
  const tarefaDoPedido = await db.tarefa.create({ data: { projetoId: projeto.id, nome: nome("Tarefa com comprovante"), prazo: PRAZO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } });
  const pedido = await db.solicitacaoConclusao.create({ data: { tarefaId: tarefaDoPedido.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, statusAnterior: "EM_ANDAMENTO" } });
  await db.arquivoComprovante.create({ data: { tarefaId: tarefaDoPedido.id, solicitacaoId: pedido.id, chave: `avisos-contexto/${sufixo}.pdf`, nomeOriginal: "laudo.pdf", tipo: "application/pdf", tamanhoBytes: 10, enviadoPorId: externo.id, enviadoPorNome: externo.nome } });
  const tarefaSemArquivo = await db.tarefa.create({ data: { projetoId: projeto.id, nome: nome("Tarefa sem comprovante"), prazo: PRAZO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } });
  const pedidoSemArquivo = await db.solicitacaoConclusao.create({ data: { tarefaId: tarefaSemArquivo.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, statusAnterior: "EM_ANDAMENTO" } });

  tituloComentario = nome("Comentário na tarefa");
  tituloPedido = nome("Pedido com comprovante");
  tituloSemComprovante = nome("Pedido sem comprovante");
  tituloAntigo = nome("Aviso de 91 dias");
  urlDoPedido = `/subtarefas?conclusao=${pedido.id}#solicitacao-${pedido.id}`;
  const base = { mensagem: "Mensagem de teste dos avisos.", lida: false };
  await db.notificacao.createMany({ data: [
    { ...base, usuarioId: admin.id, evento: "NOVO_COMENTARIO", titulo: tituloComentario, url: `/tarefas/${tarefa.id}`, entidadeId: comentario.id, alvoTipo: "TAREFA", alvoId: tarefa.id },
    { ...base, usuarioId: admin.id, evento: "CONCLUSAO_SOLICITADA", titulo: tituloPedido, url: urlDoPedido, entidadeId: pedido.id, alvoTipo: "TAREFA", alvoId: tarefaDoPedido.id },
    { ...base, usuarioId: admin.id, evento: "CONCLUSAO_SOLICITADA", titulo: tituloSemComprovante, url: `/subtarefas?conclusao=${pedidoSemArquivo.id}`, entidadeId: pedidoSemArquivo.id, alvoTipo: "TAREFA", alvoId: tarefaSemArquivo.id },
    { ...base, usuarioId: admin.id, evento: "COBRANCA", titulo: tituloAntigo, url: "/tarefas", criadaEm: new Date(Date.now() - 91 * DIA_MS) },
    { ...base, usuarioId: externo.id, evento: "NOVO_COMENTARIO", titulo: tituloComentario, url: `/minhas-tarefas/${tarefa.id}`, entidadeId: comentario.id, alvoTipo: "TAREFA", alvoId: tarefa.id },
  ] });
  await db.tokenAcesso.createMany({ data: [
    { usuarioId: admin.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenAdmin), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: externo.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenExterno), expiraEm: new Date(Date.now() + 3_600_000) },
  ] });
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  await db.$disconnect();
});

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  // O login também tem um h1: a sessão só está aberta quando a página sai de /login e de /definir-senha.
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

test("a administração vê o contexto, o trecho e 'Ver comprovantes' nos avisos, sem rolagem lateral no celular e no desktop", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenAdmin);
  await page.goto("/notificacoes");
  await expect(page.getByRole("heading", { name: "Avisos", level: 1 })).toBeVisible();

  const doComentario = page.getByRole("listitem").filter({ hasText: tituloComentario });
  await expect(doComentario.getByText(contexto, { exact: true })).toBeVisible();
  await expect(doComentario.getByText(`“${COMENTARIO}”`)).toBeVisible();
  await expect(doComentario.getByRole("link", { name: "Abrir registro" })).toBeVisible();

  // O pedido pendente com arquivo mostra "Ver comprovantes"; sem arquivo, continua "Abrir registro". O destino é conferido no fim.
  const doPedido = page.getByRole("listitem").filter({ hasText: tituloPedido });
  await expect(doPedido.getByText(contexto, { exact: true })).toBeVisible();
  await expect(doPedido.getByRole("link", { name: "Ver comprovantes" })).toBeVisible();
  const semArquivo = page.getByRole("listitem").filter({ hasText: tituloSemComprovante });
  await expect(semArquivo.getByRole("link", { name: "Abrir registro" })).toBeVisible();
  await expect(semArquivo.getByRole("link", { name: "Ver comprovantes" })).toHaveCount(0);

  // Mais de 90 dias sai da caixa; a nota diz que nada se perde.
  await expect(page.getByText(tituloAntigo)).toHaveCount(0);
  await expect(page.getByText(/Avisos com mais de 90 dias deixam de aparecer aqui e continuam no histórico de cada registro\./)).toBeVisible();
  expect(await db.notificacao.count({ where: { titulo: tituloAntigo } }), "o aviso antigo continua na tabela").toBe(1);
  expect(await semRolagemLateral(page), "avisos da administração a 375 px").toBe(true);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(doComentario.getByText(contexto, { exact: true })).toBeVisible();
  expect(await semRolagemLateral(page), "avisos da administração no desktop").toBe(true);

  // Abrir o aviso leva ao mesmo destino de antes e o marca como lido (protótipo colaborador-interno/08-avisos).
  await doPedido.getByRole("link", { name: "Ver comprovantes" }).click();
  await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash).toBe(urlDoPedido);
  expect((await db.notificacao.findFirst({ where: { titulo: tituloPedido } }))?.lida, "o aviso aberto fica lido").toBe(true);
  expect((await db.notificacao.findFirst({ where: { titulo: tituloSemComprovante } }))?.lida, "o outro aviso continua não lido").toBe(false);
});

test("o externo vê o contexto e o botão 'Abrir', e nunca o trecho do comentário", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenExterno);
  await page.goto("/minhas-notificacoes");
  const aviso = page.getByRole("listitem").filter({ hasText: tituloComentario });
  await expect(aviso).toBeVisible();
  await expect(aviso.getByText(contexto, { exact: true })).toBeVisible();
  await expect(aviso.getByRole("link", { name: "Abrir", exact: true })).toBeVisible();
  await expect(aviso.getByRole("link", { name: "Abrir registro" })).toHaveCount(0);
  await expect(page.getByText(COMENTARIO)).toHaveCount(0);
  expect(await semRolagemLateral(page), "avisos do externo a 375 px").toBe(true);
});

async function entrarComoExternoDoLink(page: Page) {
  const entrar = page.getByRole("button", { name: "Entrar", exact: true });
  await aguardarHidratacao(entrar);
  await page.getByLabel("E-mail", { exact: true }).fill(emailDoLink);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await entrar.click();
}

test("o link de aviso abre a subtarefa em foco após entrar sem sessão", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(destinoDaSubtarefa);
  await expect(page).toHaveURL(/\/login\?/);
  await entrarComoExternoDoLink(page);
  await expect(page).toHaveURL(new URL(destinoDaSubtarefa, page.url()).href);
  await expect(page.getByRole("heading", { name: "Fotos do link de e-mail", level: 1 })).toBeVisible();
});

async function entrarParaReceberAvisos(page: Page) {
  const stream = page.waitForResponse((resposta) => resposta.url().endsWith("/api/notificacoes/stream") && resposta.ok());
  await page.goto("/login");
  await entrarComoExternoDoLink(page);
  await stream;
}

async function criarAvisoDaSubtarefa(titulo: string) {
  const { usuarioId, tarefaId, subtarefaId } = alvoDoAvisoDoLink;
  await db.notificacao.create({ data: {
    usuarioId, evento: "ATRIBUICAO_RECEBIDA", titulo, mensagem: "Uma subtarefa foi atribuída a você.",
    url: `/minhas-tarefas/${tarefaId}`, alvoTipo: "SUBTAREFA", alvoId: subtarefaId,
  } });
}

test("o aviso em tempo real e a caixa abrem a mesma subtarefa e marcam o aviso como lido", async ({ page }) => {
  await entrarParaReceberAvisos(page);
  const titulo = nome("Aviso com endereço antigo da subtarefa");
  await criarAvisoDaSubtarefa(titulo);

  const destino = new URL(destinoDaSubtarefa, page.url()).href;
  await page.getByRole("status").getByRole("link", { name: new RegExp(titulo) }).click();
  await expect(page).toHaveURL(destino);
  await expect(page.getByRole("heading", { name: "Fotos do link de e-mail", level: 1 })).toBeVisible();

  await page.goto("/minhas-notificacoes");
  const aviso = page.getByRole("listitem").filter({ hasText: titulo });
  await aviso.getByRole("button", { name: "Marcar como não lido" }).click();
  await expect(aviso.getByRole("button", { name: "Marcar como lido" })).toBeVisible();
  await aviso.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page).toHaveURL(destino);

  await page.goto("/minhas-notificacoes");
  await expect(aviso.getByRole("button", { name: "Marcar como não lido" })).toBeVisible();
});

test("o aviso em tempo real volta à caixa quando a subtarefa muda de responsável", async ({ page }) => {
  await entrarParaReceberAvisos(page);
  const tituloTransferida = nome("Aviso da subtarefa transferida");
  await criarAvisoDaSubtarefa(tituloTransferida);
  const toast = page.getByRole("status").getByRole("link", { name: new RegExp(tituloTransferida) });
  await expect(toast).toBeVisible();
  const { subtarefaId, usuarioId } = alvoDoAvisoDoLink;
  await db.subtarefa.update({ where: { id: subtarefaId }, data: { atribuidoAUsuarioId: null } });
  try {
    await toast.click();
    await expect(page).toHaveURL(/\/minhas-notificacoes$/);
    const avisoTransferido = page.getByRole("listitem").filter({ hasText: tituloTransferida });
    await expect(avisoTransferido.getByRole("button", { name: "Marcar como não lido" })).toBeVisible();
  } finally {
    await db.subtarefa.update({ where: { id: subtarefaId }, data: { atribuidoAUsuarioId: usuarioId } });
  }
});
