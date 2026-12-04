/**
 * Fase 5.2 — a administração cadastra a pasta do Drive na ficha (desktop) e o cliente a abre pelo menu,
 * pelo Painel e por Meu perfil em 375 px, sem rolagem lateral.
 */
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const tokenAdmin = randomBytes(32).toString("hex");
const tokenCliente = randomBytes(32).toString("hex");
const usuarios: string[] = [];
const PASTA = "https://drive.google.com/drive/folders/1JornadaPastaDrive01";
let clienteId: string;

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({
    data: { razaoSocial: `Cliente Pasta ${sufixo}`, segmento: "Teste", origemContato: "Teste" },
  })).id;
  const admin = await db.usuario.create({ data: { perfil: "ADMIN", nome: "Admin", email: `pasta-admin-${sufixo}@teste.local` } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Cliente", email: `pasta-cliente-${sufixo}@teste.local` } });
  usuarios.push(admin.id, cliente.id);
  await db.tokenAcesso.createMany({
    data: [[admin.id, tokenAdmin], [cliente.id, tokenCliente]].map(([usuarioId, token]) => ({
      usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"),
      expiraEm: new Date(Date.now() + 3_600_000),
    })),
  });
});

test.afterAll(async () => {
  await db.usuario.deleteMany({ where: { id: { in: usuarios } } });
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  await db.$disconnect();
});

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

async function semRolagemLateral(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test("admin cadastra a pasta do Drive e o cliente a abre pelo menu, pelo Painel e por Meu perfil em 375 px", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrar(page, tokenAdmin);
  await page.goto(`/clientes/${clienteId}`);
  await expect(page.getByText("Nenhuma pasta cadastrada.", { exact: false })).toBeVisible();
  await page.getByText("Cadastrar link", { exact: true }).click();
  const campo = page.getByRole("textbox", { name: /Link da pasta no Google Drive/ });
  await aguardarHidratacao(campo);
  await campo.fill("https://drive.google.com/file/d/1ArquivoQualquer01/view");
  await page.getByRole("button", { name: "Salvar link" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Este link é de um arquivo. Copie o link da pasta no Google Drive." })).toBeVisible();
  await campo.fill(`${PASTA}?usp=sharing`);
  await page.getByRole("button", { name: "Salvar link" }).click();
  const linkFicha = page.getByRole("link", { name: /Abrir pasta do cliente/ });
  await expect(linkFicha).toHaveAttribute("href", PASTA);
  await expect(page.getByText(/Atualizado por Admin em/)).toBeVisible();
  await semRolagemLateral(page);

  const portal = await browser.newPage({ viewport: { width: 375, height: 812 }, baseURL: "http://localhost:3105" });
  try {
    await entrar(portal, tokenCliente);
    await expect(portal).toHaveURL(/\/portal$/);
    const abrir = portal.getByRole("link", { name: /Abrir pasta no Google Drive/ });
    await expect(abrir).toHaveAttribute("href", PASTA);
    await expect(abrir).toHaveAttribute("target", "_blank");
    await semRolagemLateral(portal);

    await portal.getByRole("button", { name: "Abrir menu" }).click();
    const menu = portal.getByRole("complementary", { name: "Menu principal" });
    await expect(menu.getByRole("link", { name: /Documentos/ })).toHaveAttribute("href", PASTA);

    await portal.goto("/meu-perfil");
    await expect(portal.getByRole("link", { name: /Pasta de documentos no Google Drive/ })).toHaveAttribute("href", PASTA);
    await semRolagemLateral(portal);
  } finally {
    await portal.close();
  }

  // Remover tira o link do portal; a linha fica, só sem link.
  await page.getByRole("button", { name: "Remover link" }).click();
  await expect(page.getByText("Nenhuma pasta cadastrada.", { exact: false })).toBeVisible();
  expect((await db.pastaDriveCliente.findUniqueOrThrow({ where: { clienteId } })).url).toBeNull();
});
