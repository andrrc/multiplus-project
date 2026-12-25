import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { CORES_ETIQUETA } from "../../src/lib/etiqueta-colors";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { criarAdminComConvite, definirSenhaEEntrar, semRolagemLateral } from "./apoio/sessao";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });

test("a confirmação de exclusão mantém as cores e o botão Salvar acessíveis", async ({ page }) => {
  const nome = "Etiqueta " + randomUUID().replaceAll("-", "").slice(0, 31);
  const email = `etiquetas-${randomUUID()}@teste.local`;
  try {
    const { token } = await criarAdminComConvite(db, "Admin Etiquetas", email);
    const etiqueta = await db.etiqueta.create({ data: { nome, cor: CORES_ETIQUETA[0].fundo } });
    await definirSenhaEEntrar(page, token);
    await page.goto("/etiquetas");
    const linha = page.locator(`#etiqueta-${etiqueta.id}`);
    const excluir = linha.getByRole("button", { name: "Excluir", exact: true });
    await aguardarHidratacao(excluir);
    await excluir.click();
    const confirmar = linha.getByRole("button", { name: "Confirmar exclusão" });
    await expect(confirmar).toBeVisible();
    const editor = linha.locator("form").filter({ has: page.getByRole("button", { name: "Salvar" }) });
    const botoes = editor.getByRole("button");
    await expect(botoes).toHaveCount(CORES_ETIQUETA.length + 1);

    for (const width of [1280, 1024, 768, 640, 375]) {
      await page.setViewportSize({ width, height: 890 });
      const fimEditor = await editor.evaluate((el) => el.getBoundingClientRect().bottom);
      const inicioAviso = await linha.getByText(/será removida de/).evaluate((el) => el.getBoundingClientRect().top);
      expect(inicioAviso, `Confirmação abaixo do editor a ${width} px`).toBeGreaterThanOrEqual(fimEditor);
      // A mera visibilidade não detecta outro botão por cima da cor.
      for (const botao of await botoes.all()) await botao.hover();
      await confirmar.hover();
      expect(await semRolagemLateral(page), `Catálogo a ${width} px`).toBe(true);
    }
    await linha.getByRole("button", { name: "Cancelar" }).click();
    await expect(excluir).toBeVisible();
    await expect(linha.getByRole("textbox")).toHaveValue(nome);
  } finally {
    await db.etiqueta.deleteMany({ where: { nome } });
    await db.usuario.deleteMany({ where: { email } });
    await db.$disconnect();
  }
});
