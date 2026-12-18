/** Fase 6.3 — salvar a tabela em Configurações e consultar os canais em Meu perfil. */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient, type Perfil } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const usuarios = [{ perfil: "ADMIN", token: randomBytes(32).toString("hex") }, {
  perfil: "ADMIN_EXTERNO", token: randomBytes(32).toString("hex"),
}] satisfies { perfil: Perfil; token: string }[];
const chave = { perfil_evento: { perfil: "ADMIN_EXTERNO", evento: "PRAZO_VENCIDO" } } as const;
let preferenciasOriginais: { id: string; email: boolean; inApp: boolean }[] = [];

test.beforeAll(async () => {
  preferenciasOriginais = await db.preferenciaNotificacao.findMany({ select: { id: true, email: true, inApp: true } });
  await db.preferenciaNotificacao.update({ where: chave, data: { email: false, inApp: true } });
  for (const { perfil, token } of usuarios) {
    const { id } = await db.usuario.create({ data: { nome: perfil, perfil, email: `preferencias-${perfil}-${sufixo}@teste.local` } });
    await db.tokenAcesso.create({ data: {
      usuarioId: id, tipo: "DEFINIR_SENHA",
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiraEm: new Date(Date.now() + 3_600_000),
    } });
  }
});

test.afterAll(async () => {
  await db.$transaction(preferenciasOriginais.map(({ id, email, inApp }) =>
    db.preferenciaNotificacao.update({ where: { id }, data: { email, inApp } }),
  ));
  await db.usuario.deleteMany({ where: { email: { endsWith: `-${sufixo}@teste.local` } } });
  await db.$disconnect();
});

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

const semRolagemLateral = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("a administração salva a tabela única e o externo vê seus canais em Meu perfil a 375 px", async ({ page, browser, baseURL }) => {
  await entrar(page, usuarios[0].token);
  await page.goto("/notificacoes");
  await page.getByRole("link", { name: "Preferências" }).click();
  await expect(page).toHaveURL(/\/configuracoes\?aba=notificacoes$/);

  const form = page.getByRole("form", { name: "Notificações por perfil" });
  const salvar = form.getByRole("button", { name: "Salvar alterações" });
  await aguardarHidratacao(salvar);
  await expect(form.getByRole("button", { name: /Salvar/ })).toHaveCount(1);
  const prazo = form.getByRole("row", { name: /^Prazo vencido/ });
  await expect(prazo.getByText("Não se aplica", { exact: true })).toHaveCount(1);
  const mensal = form.getByRole("row", { name: /^Resumo mensal/ });
  const copia = mensal.getByRole("checkbox", { name: "E-mail: Resumo mensal, Administração" });
  await expect(mensal.getByRole("checkbox", { name: "E-mail: Resumo mensal, Cliente" })).toBeVisible();
  await expect(mensal.getByRole("checkbox", { name: /^Sistema:/ })).toHaveCount(0);
  await expect(mensal.getByText("Não se aplica", { exact: true })).toHaveCount(2);
  await copia.check();
  const email = prazo.getByRole("checkbox", { name: "E-mail: Prazo vencido, Colaborador externo" });
  const sistema = prazo.getByRole("checkbox", { name: "Sistema: Prazo vencido, Colaborador externo" });
  await expect(email).not.toBeChecked();
  await expect(sistema).toBeChecked();
  await email.check();
  await sistema.uncheck();
  await salvar.click();
  await expect(form.getByRole("status")).toHaveText("Alterações salvas.");
  await page.reload();
  await expect(email).toBeChecked();
  await expect(sistema).not.toBeChecked();
  await expect(copia).toBeChecked();
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await semRolagemLateral(page)).toBe(true);

  const externo = await browser.newPage({ baseURL, viewport: { width: 375, height: 812 } });
  try {
    await entrar(externo, usuarios[1].token);
    await externo.goto("/minhas-notificacoes");
    await externo.getByRole("link", { name: "Preferências" }).click();
    await expect(externo).toHaveURL(/\/meu-perfil#avisos$/);
    const itens = externo.locator("section").filter({ has: externo.getByRole("heading", { name: "Itens atribuídos a você" }) });
    await expect(itens).toContainText("Você não tem itens em aberto.");
    const quadro = externo.getByRole("table", { name: "Avisos que você recebe" });
    await expect(quadro.getByRole("row", { name: /^Prazo vencido/ }).getByRole("cell")).toHaveText(["Sim", "Não"]);
    await expect(quadro.getByRole("row", { name: /^Novo comentário/ })).toHaveCount(0);
    await expect(quadro.getByRole("checkbox")).toHaveCount(0);
    expect(await semRolagemLateral(externo)).toBe(true);
  } finally {
    await externo.close();
  }
});
