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
let clienteId: string;

test.beforeAll(async () => {
  const empresa = await db.cliente.create({
    data: { razaoSocial: `Cliente Unidades ${sufixo}`, cnpj: "13MULTI5000871", segmento: "Teste", origemContato: "Teste" },
  });
  clienteId = empresa.id;
  const principal = await db.unidadeCliente.findFirstOrThrow({ where: { clienteId, principal: true } });
  await db.projeto.create({
    data: {
      clienteId, unidadeId: principal.id, nome: "Projeto da principal", status: "EM_ANDAMENTO",
      // Fase 5.3b-1: a situação geral conta as obrigações abertas dos projetos em andamento.
      tarefas: { create: [{ nome: "Vistoria concluída", status: "CONCLUIDO" }, { nome: "Licença vencida", prazo: new Date(Date.now() - 3 * 86_400_000) }] },
    },
  });

  const admin = await db.usuario.create({ data: { perfil: "ADMIN", nome: "Admin", email: `unidades-admin-${sufixo}@teste.local` } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Cliente", email: `unidades-cliente-${sufixo}@teste.local` } });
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

test("admin cadastra uma unidade e cliente filtra o resumo e os projetos em 375 px", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await entrar(page, tokenAdmin);
  await page.goto(`/clientes/${clienteId}`);
  await page.getByText("Nova unidade", { exact: true }).click();
  await page.getByRole("textbox", { name: /Nome da unidade/ }).fill("Filial Leste");
  const cnpj = page.getByLabel("CNPJ da unidade");
  await aguardarHidratacao(cnpj);
  await cnpj.fill("12abc34501de35");
  await expect(cnpj).toHaveValue("12.ABC.345/01DE-35");
  await page.getByRole("button", { name: "Cadastrar unidade" }).click();
  await expect(page.getByText("Filial Leste", { exact: true })).toBeVisible();
  await semRolagemLateral(page);

  await page.getByRole("link", { name: /Novo projeto/ }).click();
  const seletor = page.getByRole("combobox", { name: /^Unidade/ });
  const unidadeId = await seletor.locator("option", { hasText: "Filial Leste" }).getAttribute("value");
  if (!unidadeId) throw new Error("Unidade recém-cadastrada indisponível.");
  await seletor.selectOption(unidadeId);
  await page.getByLabel("Nome do projeto").fill("Projeto da Filial Leste");
  const valor = page.getByLabel("Valor contratado em reais");
  await aguardarHidratacao(valor);
  await valor.fill("10000");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByRole("heading", { name: "Projeto da Filial Leste" })).toBeVisible();
  const projeto = await db.projeto.findFirstOrThrow({ where: { clienteId, unidadeId } });
  await db.projeto.update({ where: { id: projeto.id }, data: { status: "EM_ANDAMENTO" } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Vistoria a iniciar" } });

  const portal = await browser.newPage({ viewport: { width: 375, height: 812 }, baseURL: "http://localhost:3105" });
  try {
    await entrar(portal, tokenCliente);
    await expect(portal).toHaveURL(/\/portal$/);
    await expect(portal.getByText("1 de 2 obrigações em dia")).toBeVisible();
    // O seletor fica na barra superior, como no protótipo, e filtra assim que a unidade é escolhida.
    const seletor = portal.getByRole("banner").getByRole("combobox", { name: "Unidade", exact: true });
    await aguardarHidratacao(seletor);
    await seletor.selectOption({ label: "Unidade Filial Leste" });
    await expect(portal).toHaveURL(new RegExp(`unidade=${unidadeId}`));
    await expect(portal.getByText("1 de 1 obrigações em dia")).toBeVisible();
    await expect(portal.getByRole("link", { name: "Projeto da principal" })).toHaveCount(0);
    // Fase 5.3b-2 — "Ver todos" leva à página Projetos, guardando a unidade.
    await portal.getByRole("link", { name: "Ver todos os projetos" }).click();
    await expect(portal).toHaveURL(new RegExp(`/portal/projetos\\?situacao=todos&unidade=${unidadeId}`));
    await expect(portal.getByRole("link", { name: "Projeto da principal" })).toHaveCount(0);
    await semRolagemLateral(portal);
    await portal.setViewportSize({ width: 1280, height: 800 });
    await semRolagemLateral(portal);
    await portal.getByRole("link", { name: "Projeto da Filial Leste" }).click();
    await expect(portal.getByRole("heading", { name: "Projeto da Filial Leste", level: 1 })).toBeVisible();
    await expect(portal.getByText("Filial Leste", { exact: true })).toBeVisible();
    const voltar = portal.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: "Projetos", exact: true });
    await expect(voltar).toHaveAttribute("href", `/portal/projetos?situacao=todos&unidade=${unidadeId}`);
    await voltar.click();
    await expect(portal).toHaveURL(new RegExp(`situacao=todos&unidade=${unidadeId}`));
  } finally {
    await portal.close();
  }
});
