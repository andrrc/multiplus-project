/**
 * Fase 5.3 — a administração publica um comentário "Visível ao cliente" no projeto (desktop); o cliente vê a trilha
 * e a atualização no Painel e no detalhe, em 375 px e no desktop, sem rolagem lateral; a administração retira do portal.
 */
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const token = () => randomBytes(32).toString("hex");
const tokensAdmin = [token(), token()];
const tokensCliente = [token(), token()];
const usuarios: string[] = [];
const TEXTO = `Pedido protocolado no órgão ${sufixo}.`;
let clienteId: string;
let projetoId: string;

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({
    data: { razaoSocial: `Cliente Etapas ${sufixo}`, segmento: "Teste", origemContato: "Teste" },
  })).id;
  projetoId = (await db.projeto.create({ data: { clienteId, nome: `Licença ${sufixo}`, status: "EM_ANDAMENTO" } })).id;
  const nomes = ["Levantamento documental", "Relatório de automonitoramento", "Protocolo do pedido", "Análise do órgão"];
  for (const [indice, nome] of nomes.entries()) {
    await db.tarefa.create({ data: {
      projetoId, nome, prazo: new Date(Date.UTC(2027, indice, 10)),
      status: indice === 0 ? "CONCLUIDO" : indice === 1 ? "AGUARDANDO_DOCUMENTO_CLIENTE" : "A_INICIAR",
    } });
  }
  const admin = await db.usuario.create({ data: { perfil: "ADMIN", nome: "Talita Admin", email: `etapas-admin-${sufixo}@teste.local` } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Cliente", email: `etapas-cliente-${sufixo}@teste.local` } });
  usuarios.push(admin.id, cliente.id);
  await db.tokenAcesso.createMany({
    data: [...tokensAdmin.map((t) => [admin.id, t]), ...tokensCliente.map((t) => [cliente.id, t])].map(([usuarioId, valor]) => ({
      usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(valor).digest("hex"),
      expiraEm: new Date(Date.now() + 3_600_000),
    })),
  });
});

test.afterAll(async () => {
  if (projetoId) await db.projeto.delete({ where: { id: projetoId } });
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

test.describe.configure({ mode: "serial" });

test("a administração publica um comentário visível ao cliente no projeto", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrar(page, tokensAdmin[0]);
  await page.goto(`/projetos/${projetoId}`);
  const campo = page.getByPlaceholder("Escreva uma atualização para este item");
  await aguardarHidratacao(campo);
  await campo.fill(TEXTO);
  await page.getByRole("checkbox", { name: /Visível ao cliente/ }).check();
  await page.getByRole("button", { name: "Publicar comentário" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Comentário publicado." })).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: TEXTO });
  await expect(item.getByText("Visível ao cliente", { exact: true })).toBeVisible();
});

for (const [indice, largura] of [375, 1280].entries()) {
  test(`o cliente vê a trilha e a atualização no Painel e no detalhe em ${largura} px`, async ({ browser }) => {
    const portal = await browser.newPage({ viewport: { width: largura, height: 900 }, baseURL: "http://localhost:3105" });
    try {
      await entrar(portal, tokensCliente[indice]);
      await expect(portal).toHaveURL(/\/portal$/);
      await expect(portal.getByRole("list", { name: "Etapas" }).getByRole("listitem")).toHaveCount(4);
      await expect(portal.getByText("Com a sua empresa").first()).toBeVisible();
      await expect(portal.getByText(TEXTO)).toBeVisible();
      await semRolagemLateral(portal);

      await portal.getByRole("link", { name: `Licença ${sufixo}` }).click();
      await expect(portal.getByRole("heading", { name: "Situação das etapas" })).toBeVisible();
      await expect(portal.getByText("Relatório de automonitoramento").first()).toBeVisible();
      await expect(portal.getByText("Projeto em andamento").or(portal.getByText(TEXTO)).first()).toBeVisible();
      await expect(portal.getByText(TEXTO)).toBeVisible();
      await semRolagemLateral(portal);
    } finally {
      await portal.close();
    }
  });
}

test("a administração retira o comentário do portal sem apagá-lo", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrar(page, tokensAdmin[1]);
  await page.goto(`/projetos/${projetoId}`);
  const item = page.getByRole("listitem").filter({ hasText: TEXTO });
  await aguardarHidratacao(item.getByRole("button", { name: "Retirar do portal" }));
  await item.getByRole("button", { name: "Retirar do portal" }).click();
  await expect(item.getByText("Visível ao cliente", { exact: true })).toHaveCount(0);
  expect((await db.comentario.findFirstOrThrow({ where: { projetoId, texto: TEXTO } })).visivelCliente).toBe(false);
});
