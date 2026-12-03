/**
 * Fase 6.1, régua de avisos de prazo: a administração ajusta a régua em Configurações pelo celular e cobra o responsável direto
 * do aviso de escalada. Análise: docs/analises/fase6-avisos-e-preferencias.md.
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
const ATRASADO = new Date("2026-11-20T00:00:00.000Z");
let clienteId: string | undefined;
let tarefaId = "";
let externoId = "";
let configuracaoOriginal: { diasAntecedenciaPadrao: number; lembreteVespera: boolean; avisoAtrasoACadaDias: number; escalarAdminAposDias: number; horarioEnvio: number } | null = null;

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  configuracaoOriginal = await db.configuracaoNotificacao.findUnique({
    where: { id: 1 }, select: { diasAntecedenciaPadrao: true, lembreteVespera: true, avisoAtrasoACadaDias: true, escalarAdminAposDias: true, horarioEnvio: true },
  });
  clienteId = (await db.cliente.create({ data: { razaoSocial: nome("Cliente régua"), segmento: "Teste", origemContato: "Teste" } })).id;
  const projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto régua"), status: "EM_ANDAMENTO" } })).id;
  const admin = await db.usuario.create({ data: { nome: "Admin da régua", perfil: "ADMIN", email: `admin-${sufixo}@teste.local` } });
  externoId = (await db.usuario.create({ data: { nome: "Externo da régua", perfil: "ADMIN_EXTERNO", email: `externo-${sufixo}@teste.local` } })).id;
  tarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Outorga atrasada"), prazo: ATRASADO, status: "EM_ANDAMENTO", responsavelUsuarioId: externoId } })).id;
  // O aviso de escalada como a régua grava (chave "escalada:<tipo>:<id>:<prazo>:<usuário>").
  await db.notificacao.create({ data: {
    usuarioId: admin.id, evento: "PRAZO_VENCIDO", titulo: nome("Atrasada há 4 dias: Outorga atrasada"),
    mensagem: "A tarefa venceu em 20/11/2026. Responsável: Externo da régua.", url: `/tarefas/${tarefaId}`,
    entidadeId: tarefaId, alvoTipo: "TAREFA", alvoId: tarefaId, dedupeKey: `escalada:TAREFA:${tarefaId}:2026-11-20:${admin.id}`,
  } });
  await db.tokenAcesso.create({ data: { usuarioId: admin.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenAdmin), expiraEm: new Date(Date.now() + 3_600_000) } });
});

test.afterAll(async () => {
  if (configuracaoOriginal) await db.configuracaoNotificacao.update({ where: { id: 1 }, data: configuracaoOriginal });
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
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

test("a administração ajusta a régua pelo celular e cobra o responsável direto do aviso de escalada", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenAdmin);

  await page.goto("/configuracoes");
  const form = page.getByRole("form", { name: "Avisos de prazo" });
  await expect(form.getByLabel("Escalonar ao cliente (disponível com o portal do cliente)")).toBeDisabled();
  const salvar = form.getByRole("button", { name: "Salvar alterações" });
  await aguardarHidratacao(salvar);
  expect(await semRolagemLateral(page)).toBe(true);

  await form.getByLabel(/Primeiro aviso/).fill("10");
  await form.getByLabel(/Aviso de atraso/).fill("2");
  await form.getByLabel(/Escalonar à administração/).fill("5");
  await form.getByLabel(/Lembrete na véspera/).uncheck();
  await form.getByLabel(/Horário do envio/).selectOption("9");
  await salvar.click();
  await expect(form.getByRole("status")).toHaveText("Alterações salvas.");
  await expect(page.getByText("Execução diária a partir de 09:00")).toBeVisible();
  expect(await db.configuracaoNotificacao.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({
    diasAntecedenciaPadrao: 10, lembreteVespera: false, avisoAtrasoACadaDias: 2, escalarAdminAposDias: 5, horarioEnvio: 9,
  });

  await page.goto("/notificacoes");
  const aviso = page.getByRole("listitem").filter({ hasText: nome("Atrasada há 4 dias: Outorga atrasada") });
  await expect(aviso).toContainText("Prazo vencido");
  const cobrar = aviso.getByRole("button", { name: "Cobrar responsável" });
  await aguardarHidratacao(cobrar);
  expect(await semRolagemLateral(page)).toBe(true);
  await cobrar.click();
  await expect(aviso.getByRole("button", { name: "Cobrança enviada" })).toBeDisabled();
  await expect(aviso.getByRole("status")).toHaveText("Cobrado: Externo da régua.");
  await expect.poll(() => db.notificacao.count({ where: { usuarioId: externoId, evento: "COBRANCA" } })).toBe(1);
  expect(await semRolagemLateral(page)).toBe(true);
});
