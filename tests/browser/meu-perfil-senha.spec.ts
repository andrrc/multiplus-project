import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import { randomUUID } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const perfis = ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO", "CLIENTE"] as const;
const sufixo = randomUUID();
const senhaAtual = "SenhaOriginal123!";
const senhaNova = "NovaSenhaTeste456!";
const emailDe = (perfil: typeof perfis[number]) => `${perfil.toLowerCase()}-${sufixo}@teste.local`;
let clienteId: string | undefined;

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: `Cliente do perfil ${sufixo}`, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const senhaHash = await hash(senhaAtual, 10);
  await db.usuario.createMany({ data: perfis.map((perfil) => ({
    nome: `Conta de teste ${perfil}`, email: emailDe(perfil), perfil, senhaHash,
    clienteId: perfil === "CLIENTE" ? cliente.id : null,
  })) });
});

test.afterAll(async () => {
  await db.usuario.deleteMany({ where: { email: { in: perfis.map(emailDe) } } });
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  await db.$disconnect();
});

for (const perfil of perfis) {
  test(`${perfil} recebe a confirmação ao trocar a própria senha`, async ({ page }) => {
    await page.goto("/meu-perfil");
    const entrar = page.getByRole("button", { name: "Entrar", exact: true });
    await aguardarHidratacao(entrar);
    await page.getByLabel("E-mail", { exact: true }).fill(emailDe(perfil));
    await page.getByLabel("Senha", { exact: true }).fill(senhaAtual);
    await entrar.click();

    await expect(page).toHaveURL(/\/meu-perfil$/);
    const alterar = page.getByRole("button", { name: "Alterar senha", exact: true });
    await aguardarHidratacao(alterar);
    await expect(alterar).toBeDisabled();
    await expect(alterar).not.toHaveCSS("cursor", "pointer");
    await page.getByLabel("Senha atual").fill(senhaAtual);
    await page.locator('input[name="senhaNova"]').fill(senhaNova);
    await page.getByLabel("Confirmar nova senha").fill(senhaNova);
    await expect(alterar).toHaveCSS("cursor", "pointer");
    await alterar.click();

    await expect(page).toHaveURL(/\/login\?motivo=senha-alterada$/);
    await expect(page.getByText("Senha alterada. Entre com a nova senha.", { exact: true })).toBeVisible();
  });
}
