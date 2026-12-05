/**
 * Fase 5.2b — pasta do Drive por unidade. A administração cadastra a pasta de uma unidade na ficha (desktop); o
 * cliente vê, em 375 px e sem rolagem lateral, a lista de pastas com todas as unidades, a pasta da unidade escolhida
 * (ou a da empresa, quando a unidade não tem) e o menu "Documentos" levando ao cartão do Painel.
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
const EMPRESA = "https://drive.google.com/drive/folders/1JornadaPastaEmpresa1";
const TATUI = "https://drive.google.com/drive/folders/1JornadaPastaTatui001";
let clienteId: string;
let principalId: string;
let tatuiId: string;

test.beforeAll(async () => {
  // O CNPJ do cadastro cria a unidade principal.
  clienteId = (await db.cliente.create({
    data: { razaoSocial: `Cliente Unidades Pasta ${sufixo}`, cnpj: "13MULTI5120184", segmento: "Teste", origemContato: "Teste" },
  })).id;
  principalId = (await db.unidadeCliente.findFirstOrThrow({ where: { clienteId, principal: true } })).id;
  tatuiId = (await db.unidadeCliente.create({ data: { clienteId, nome: "Tatuí", cnpj: "13MULTI5120265" } })).id;
  await db.projeto.create({ data: { clienteId, unidadeId: tatuiId, nome: `Licença de Tatuí ${sufixo}`, status: "EM_ANDAMENTO" } });
  await db.pastaDriveCliente.create({ data: { clienteId, url: EMPRESA } });

  const admin = await db.usuario.create({ data: { perfil: "ADMIN", nome: "Admin", email: `pasta-unidade-admin-${sufixo}@teste.local` } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Cliente", email: `pasta-unidade-cliente-${sufixo}@teste.local` } });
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
  const senha = page.getByLabel("Nova senha");
  // Sem esperar a hidratação, o que se digita pode ser apagado e o login não sai quando a máquina está lenta.
  await aguardarHidratacao(senha);
  await senha.fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

async function semRolagemLateral(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test("admin cadastra a pasta de uma unidade e o cliente abre a pasta certa em 375 px", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrar(page, tokenAdmin);
  await page.goto(`/clientes/${clienteId}`);
  const unidades = page.getByRole("region", { name: "Unidades do cliente" });
  const tatui = unidades.getByRole("listitem").filter({ hasText: "Tatuí" });
  await expect(tatui.getByText("Usa a pasta da empresa.")).toBeVisible();

  await tatui.locator("summary", { hasText: "Cadastrar pasta própria" }).click();
  const campo = tatui.getByRole("textbox", { name: /Link da pasta da unidade Tatuí no Google Drive/ });
  await aguardarHidratacao(campo);
  await campo.fill("https://drive.google.com/file/d/1ArquivoQualquer01/view");
  await tatui.getByRole("button", { name: "Salvar link" }).click();
  await expect(tatui.getByRole("alert").filter({ hasText: "Este link é de um arquivo." })).toBeVisible();
  await campo.fill(`${TATUI}?usp=sharing`);
  await tatui.getByRole("button", { name: "Salvar link" }).click();
  await expect(tatui.getByRole("link", { name: /Abrir pasta da unidade/ })).toHaveAttribute("href", TATUI);
  await expect(tatui.getByText(/Atualizado por Admin em/)).toBeVisible();
  await semRolagemLateral(page);

  const portal = await browser.newPage({ viewport: { width: 375, height: 812 }, baseURL: "http://localhost:3105" });
  try {
    await entrar(portal, tokenCliente);
    await expect(portal).toHaveURL(/\/portal$/);
    // Todas as unidades: a pasta da empresa e a de Tatuí.
    const documentos = portal.getByRole("region", { name: "Documentos" });
    await expect(documentos.getByRole("link", { name: /Pasta da empresa/ })).toHaveAttribute("href", EMPRESA);
    await expect(documentos.getByRole("link", { name: /Pasta da unidade Tatuí/ })).toHaveAttribute("href", TATUI);
    await semRolagemLateral(portal);

    // Com mais de uma pasta, o menu leva ao cartão do Painel.
    await portal.getByRole("button", { name: "Abrir menu" }).click();
    const menu = portal.getByRole("complementary", { name: "Menu principal" });
    await expect(menu.getByRole("link", { name: "Documentos" })).toHaveAttribute("href", "/portal#documentos");

    // Unidade escolhida: a pasta dela; a principal, sem pasta própria, usa a da empresa.
    await portal.goto(`/portal?unidade=${tatuiId}`);
    await expect(documentos.getByRole("link", { name: /Abrir pasta no Google Drive/ })).toHaveAttribute("href", TATUI);
    await portal.goto(`/portal?unidade=${principalId}`);
    await expect(documentos.getByRole("link", { name: /Abrir pasta no Google Drive/ })).toHaveAttribute("href", EMPRESA);
    await semRolagemLateral(portal);

    await portal.goto("/meu-perfil");
    await expect(portal.getByRole("link", { name: /Pasta da empresa no Google Drive/ })).toHaveAttribute("href", EMPRESA);
    await expect(portal.getByRole("link", { name: /Pasta da unidade Tatuí no Google Drive/ })).toHaveAttribute("href", TATUI);
    await semRolagemLateral(portal);
  } finally {
    await portal.close();
  }

  // Remover volta a unidade para a pasta da empresa; a linha fica, só sem link.
  await tatui.getByRole("button", { name: /Remover link/ }).click();
  await expect(tatui.getByText("Usa a pasta da empresa.")).toBeVisible();
  expect((await db.pastaDriveUnidade.findUniqueOrThrow({ where: { unidadeId: tatuiId } })).url).toBeNull();
});
