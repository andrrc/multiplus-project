/**
 * Fase 5.4 — o cliente abre Relatórios pelo Painel, monta o relatório (a prévia muda), baixa o PDF e o resumo
 * mensal, em 375 px e no desktop, sem rolagem lateral. A administração não abre a página nem a rota do PDF.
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
const tokensCliente = [token(), token()];
const tokenAdmin = token();
const usuarios: string[] = [];
const PROJETO = `Licença ${sufixo}`;
let clienteId: string;

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: `Empresa Relatório ${sufixo}`, segmento: "Teste", origemContato: "Teste" } })).id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: PROJETO, status: "EM_ANDAMENTO" } });
  const hoje = new Date();
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Laudos de efluentes", status: "AGUARDANDO_DOCUMENTO_CLIENTE", prazo: new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + 15)) } });
  await db.resumoMensal.create({ data: {
    clienteId, mes: new Date(Date.UTC(2026, 9, 1)), enviadoEm: new Date("2026-11-03T12:00:00Z"),
    dados: { empresa: `Empresa Relatório ${sufixo}`, mes: "2026-10-01", projetos: [], entregas: [], vencimentos: [] },
  } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Marcos Lima", email: `relatorio-cliente-${sufixo}@teste.local` } });
  const admin = await db.usuario.create({ data: { perfil: "ADMIN", nome: "Admin", email: `relatorio-admin-${sufixo}@teste.local` } });
  usuarios.push(cliente.id, admin.id);
  await db.tokenAcesso.createMany({
    data: [...tokensCliente.map((t) => [cliente.id, t]), [admin.id, tokenAdmin]].map(([usuarioId, valor]) => ({
      usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(valor).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000),
    })),
  });
});

test.afterAll(async () => {
  await db.usuario.deleteMany({ where: { id: { in: usuarios } } });
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  await db.$disconnect();
});

async function entrar(page: Page, valor: string) {
  await page.goto(`/definir-senha?token=${valor}`);
  await page.getByLabel("Nova senha").fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

async function semRolagemLateral(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test.describe.configure({ mode: "serial" });

for (const [indice, largura] of [375, 1280].entries()) {
  test(`o cliente monta o relatório, baixa o PDF e o resumo mensal em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await entrar(page, tokensCliente[indice]);
    await page.getByRole("link", { name: "Gerar relatório" }).click();
    await expect(page).toHaveURL(/\/portal\/relatorios/);

    const folha = page.getByRole("article", { name: "Prévia do relatório" });
    await expect(folha.getByRole("heading", { name: "Relatório de gestão ambiental" })).toBeVisible();
    await expect(folha.getByText(PROJETO).filter({ visible: true }).first()).toBeVisible();
    await expect(folha.getByText("Laudos de efluentes").filter({ visible: true }).first()).toBeVisible();
    await expect(folha.getByText(/Gerado em .* por Marcos Lima/)).toBeVisible();
    await semRolagemLateral(page);

    // Desmarcar uma seção atualiza a prévia sem botão.
    const entregas = page.getByRole("checkbox", { name: "Entregas do período" });
    await aguardarHidratacao(entregas);
    await entregas.uncheck();
    await expect(page).toHaveURL(/montado=1/);
    await expect(folha.getByRole("heading", { name: /Entregas do período/ })).toHaveCount(0);
    // Com as 5 seções (5.3b-1), sem a de entregas, os vencimentos são a quarta.
    await expect(folha.getByRole("heading", { name: "4. Próximos vencimentos" })).toBeVisible();

    const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar PDF" }).click()]);
    expect(pdf.suggestedFilename()).toMatch(/^relatorio-empresa-relatorio-[a-z0-9-]+\.pdf$/);

    const [resumo] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /Baixar o resumo de Outubro de 2026/ }).click()]);
    expect(resumo.suggestedFilename()).toBe(`resumo-mensal-empresa-relatorio-${sufixo}-outubro-de-2026.pdf`);
    await semRolagemLateral(page);
  });
}

test("a administração não abre a página nem a rota do PDF do cliente", async ({ page }) => {
  await entrar(page, tokenAdmin);
  await page.goto("/portal/relatorios");
  await expect(page).not.toHaveURL(/\/portal\/relatorios/);
  const resposta = await page.request.get("/api/portal/relatorio");
  expect(resposta.status()).toBe(403);
});
