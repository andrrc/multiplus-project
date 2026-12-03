/**
 * Fase 4b-1, "Cobrar responsável": a administração cobra o externo pela tarefa (no celular), o evento entra na linha do tempo, o
 * externo recebe o aviso e abre o item; o interno cobra pela aba "Da equipe", só no item atrasado. Análise: docs/analises/fase4-cobrar-responsavel.md.
 */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const tokenAdmin = randomBytes(32).toString("hex");
const tokenExterno = randomBytes(32).toString("hex");
const tokenInterno = randomBytes(32).toString("hex");
const ATRASADO = new Date("2026-11-20T00:00:00.000Z");
const EM_DIA = new Date("2035-01-05T00:00:00.000Z");
let clienteId: string | undefined;
let projetoId = "";
let tarefaId = "";
let subtarefaId = "";
let tarefaAtrasadaId = "";
let tarefaEmDiaId = "";
let internoId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: nome("Cliente cobrança"), segmento: "Teste", origemContato: "Teste" } })).id;
  projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto cobrança"), status: "EM_ANDAMENTO" } })).id;
  const admin = await db.usuario.create({ data: { nome: "Admin da cobrança", perfil: "ADMIN", email: `admin-${sufixo}@teste.local` } });
  const externo = await db.usuario.create({ data: { nome: "Externo da cobrança", perfil: "ADMIN_EXTERNO", email: `externo-${sufixo}@teste.local` } });
  const interno = await db.usuario.create({ data: { nome: "Interno da cobrança", perfil: "ADMIN_INTERNO", email: `interno-${sufixo}@teste.local` } });
  internoId = interno.id;
  tarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa cobrada"), prazo: ATRASADO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } })).id;
  subtarefaId = (await db.subtarefa.create({ data: { tarefaId, titulo: nome("Subtarefa cobrada"), prazo: ATRASADO, atribuidoAUsuarioId: externo.id } })).id;
  tarefaAtrasadaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Atrasada da equipe"), prazo: ATRASADO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } })).id;
  tarefaEmDiaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Em dia da equipe"), prazo: EM_DIA, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } })).id;
  await db.tokenAcesso.createMany({ data: [
    { usuarioId: admin.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenAdmin), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: externo.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenExterno), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: interno.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenInterno), expiraEm: new Date(Date.now() + 3_600_000) },
  ] });
  await db.atribuicao.create({ data: { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projetoId } });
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

test("a administração cobra o externo pelo celular, o evento entra na linha do tempo e o externo recebe o aviso", async ({ page, browser }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenAdmin);

  await page.goto(`/tarefas/${tarefaId}?subtarefa=${subtarefaId}`);
  const botaoDaTarefa = page.getByRole("button", { name: "Cobrar responsável" }).first();
  await aguardarHidratacao(botaoDaTarefa);
  await botaoDaTarefa.click();
  await expect(page.getByRole("button", { name: "Cobrança enviada" })).toBeVisible();
  await expect(page.getByText("Cobrado: Externo da cobrança.")).toBeVisible();

  // O evento aparece na linha do tempo, com quem cobrou e quem foi cobrado.
  await page.reload();
  const linha = page.locator("section#linha-do-tempo");
  await expect(linha.getByText("Cobrança enviada", { exact: true })).toBeVisible();
  await expect(linha.getByText("Para Externo da cobrança")).toBeVisible();
  await expect(linha.getByText("Admin da cobrança").first()).toBeVisible();
  expect(await semRolagemLateral(page), "tarefa com cobrança a 375 px").toBe(true);

  // A segunda cobrança do mesmo item é recusada, com o motivo na tela.
  const outraVez = page.getByRole("button", { name: "Cobrar responsável" }).first();
  await aguardarHidratacao(outraVez);
  await outraVez.click();
  await expect(page.getByRole("alert").filter({ hasText: /já foi cobrado às \d{2}:\d{2} por Admin da cobrança/ })).toBeVisible();
  expect(await db.historicoItem.count({ where: { tarefaId, evento: "COBRANCA" } })).toBe(1);

  // A subtarefa tem o próprio botão e o próprio limite.
  await page.getByRole("button", { name: "Cobrar responsável" }).last().click();
  await expect.poll(() => db.historicoItem.count({ where: { subtarefaId, evento: "COBRANCA" } })).toBe(1);

  // O externo recebe o aviso (que sai depois da resposta) e abre o item por ele.
  const contextoExterno = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 375, height: 812 } });
  const paginaExterno = await contextoExterno.newPage();
  await entrar(paginaExterno, tokenExterno);
  await paginaExterno.goto("/minhas-notificacoes");
  const aviso = paginaExterno.getByText(`Cobrança: ${nome("Tarefa cobrada")}`);
  await expect(async () => {
    await paginaExterno.reload();
    await expect(aviso).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(paginaExterno.getByText(/Admin da cobrança pede uma atualização/).first()).toBeVisible();
  expect(await semRolagemLateral(paginaExterno), "avisos do externo a 375 px").toBe(true);
  // O aviso leva ao item pelo botão do próprio aviso, que para o externo se chama só "Abrir".
  await paginaExterno.getByRole("listitem").filter({ has: aviso }).getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(paginaExterno).toHaveURL(new RegExp(`/minhas-tarefas/${tarefaId}`));
  // O externo nunca tem o botão de cobrar.
  await expect(paginaExterno.getByRole("heading", { name: nome("Tarefa cobrada"), level: 1 })).toBeVisible();
  await expect(paginaExterno.getByRole("button", { name: /Cobrar/ })).toHaveCount(0);
  await contextoExterno.close();
});

test("o interno cobra pela aba Da equipe só no item atrasado", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenInterno);

  await page.goto("/minhas-tarefas?aba=equipe");
  const atrasada = page.locator("tr", { hasText: nome("Atrasada da equipe") });
  const emDia = page.locator("tr", { hasText: nome("Em dia da equipe") });
  await expect(emDia).toBeVisible();
  await expect(emDia.getByRole("button", { name: "Cobrar" })).toHaveCount(0);

  const botao = atrasada.getByRole("button", { name: "Cobrar", exact: true });
  await aguardarHidratacao(botao);
  await botao.click();
  await expect(atrasada.getByRole("button", { name: "Cobrança enviada" })).toBeVisible();
  const evento = await db.historicoItem.findFirstOrThrow({ where: { tarefaId: tarefaAtrasadaId, evento: "COBRANCA" } });
  expect(evento).toMatchObject({ autorId: internoId, autorNome: "Interno da cobrança", depois: "Externo da cobrança" });
  expect(await semRolagemLateral(page), "aba Da equipe com cobrança a 375 px").toBe(true);

  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await semRolagemLateral(page), "aba Da equipe com cobrança no desktop").toBe(true);
  expect(await db.historicoItem.count({ where: { tarefaId: tarefaEmDiaId, evento: "COBRANCA" } })).toBe(0);
});
