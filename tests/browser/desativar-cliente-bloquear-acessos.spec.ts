/**
 * Desativar o cliente bloqueando o portal (docs/analises/desativar-cliente-bloquear-acessos.md): a confirmação traz a
 * caixa já marcada com a contagem, o cliente não entra mais, a lista mostra "Bloqueado" e a reativação devolve o acesso.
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
const senha = "SenhaForte123!";
const emailCliente = `bloqueio-cliente-${sufixo}@teste.local`;
const nomeCliente = `Cliente Bloqueio ${sufixo}`;
const usuarios: string[] = [];
let clienteId: string;

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: nomeCliente, segmento: "Teste", origemContato: "Teste" } })).id;
  const admin = await db.usuario.create({ data: { perfil: "ADMIN", nome: "Admin", email: `bloqueio-admin-${sufixo}@teste.local` } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Cliente", email: emailCliente } });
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

async function entrarComToken(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

async function entrarComSenha(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(emailCliente);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test("desativar com a caixa marcada bloqueia o portal, e reativar devolve o acesso", async ({ page, browser }) => {
  test.setTimeout(90_000);
  // O cliente define a senha numa sessão própria, que precisa cair depois do bloqueio.
  const contextoCliente = await browser.newContext();
  const portal = await contextoCliente.newPage();
  await entrarComToken(portal, tokenCliente);

  await page.setViewportSize({ width: 1280, height: 800 });
  await entrarComToken(page, tokenAdmin);
  await page.goto(`/clientes/${clienteId}`);
  const desativar = page.getByRole("button", { name: `Desativar cliente ${nomeCliente}` });
  await aguardarHidratacao(desativar);
  await desativar.click();
  const confirmacao = page.getByRole("dialog", { name: `Desativar ${nomeCliente}?` });
  const caixa = confirmacao.getByRole("checkbox", { name: /Bloquear também o portal do cliente e os acessos das pessoas da empresa/ });
  await expect(caixa).toBeChecked();
  expect(await confirmacao.evaluate((janela) => getComputedStyle(janela, "::backdrop").cursor)).toBe("pointer");
  await expect(confirmacao.getByText("1 acesso", { exact: true })).toBeVisible();
  await confirmacao.getByRole("button", { name: "Desativar cadastro" }).click();
  await expect(page.getByRole("button", { name: `Reativar cliente ${nomeCliente}` })).toBeVisible();
  await expect(page.getByText("Reative o cadastro do cliente para desbloquear o acesso.")).toBeVisible();

  await page.goto("/clientes?desativados=1");
  const linha = page.getByRole("region", { name: "Tabela de clientes" }).getByRole("row").filter({ hasText: nomeCliente });
  await expect(linha.getByText("Bloqueado", { exact: true })).toBeVisible();

  // A sessão aberta do cliente cai, e o login com a senha é recusado.
  await portal.reload();
  await expect(portal).toHaveURL(/\/login/);
  await entrarComSenha(portal);
  await expect(portal.getByText("E-mail ou senha inválidos.")).toBeVisible();

  await page.goto(`/clientes/${clienteId}`);
  const reativar = page.getByRole("button", { name: `Reativar cliente ${nomeCliente}` });
  await aguardarHidratacao(reativar);
  await reativar.click();
  const confirmacaoReativar = page.getByRole("dialog", { name: `Reativar ${nomeCliente}?` });
  await expect(confirmacaoReativar.getByRole("checkbox", { name: /Desbloquear também os acessos bloqueados junto com a desativação/ })).toBeChecked();
  expect(await confirmacaoReativar.evaluate((janela) => getComputedStyle(janela, "::backdrop").cursor)).toBe("pointer");
  await confirmacaoReativar.getByRole("button", { name: "Reativar cadastro" }).click();
  await expect(page.getByRole("button", { name: `Desativar cliente ${nomeCliente}` })).toBeVisible();

  // A sessão de antes do bloqueio não volta a valer: o cliente precisa entrar de novo com a senha.
  await portal.goto("/portal");
  await expect(portal).toHaveURL(/\/login/);
  await entrarComSenha(portal);
  await expect(portal).not.toHaveURL(/\/login/);
  await contextoCliente.close();
});
