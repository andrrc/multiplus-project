/**
 * Detalhe da tarefa como no protótipo 05-tarefa (análise tarefa-documentos-e-duplicar, aprovada em 10/12/2026): a
 * administração adiciona um documento de apoio à tarefa e duplica a tarefa pelo menu "Mais ações"; o externo da tarefa
 * vê o documento na própria tela, sem o "Adicionar".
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
const tokenExterno = randomBytes(32).toString("hex");
let clienteId: string | undefined;
let tarefaId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: nome("Cliente documentos"), segmento: "Teste", origemContato: "Teste" } })).id;
  const projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto documentos"), status: "EM_ANDAMENTO" } })).id;
  const admin = await db.usuario.create({ data: { nome: "Admin dos documentos", perfil: "ADMIN", email: `admin-${sufixo}@teste.local` } });
  const externo = await db.usuario.create({ data: { nome: "Externo dos documentos", perfil: "ADMIN_EXTERNO", email: `externo-${sufixo}@teste.local` } });
  tarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Registros mensais"), prazo: new Date("2035-01-05T00:00:00.000Z"), status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } })).id;
  await db.subtarefa.create({ data: { tarefaId, titulo: nome("Foto mensal"), atribuidoAUsuarioId: externo.id } });
  await db.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefaId } });
  await db.tokenAcesso.createMany({ data: [
    { usuarioId: admin.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenAdmin), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: externo.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenExterno), expiraEm: new Date(Date.now() + 3_600_000) },
  ] });
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  await db.$disconnect();
});

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

test("a administração adiciona documento de apoio e duplica a tarefa; o externo vê o documento", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await entrar(page, tokenAdmin);
  await page.goto(`/tarefas/${tarefaId}`);

  // Documentos de apoio: "Adicionar" abre o formulário e o documento aparece no bloco.
  const adicionar = page.getByRole("button", { name: "Adicionar", exact: true });
  await aguardarHidratacao(adicionar);
  await adicionar.click();
  await page.getByLabel("Classificação").selectOption("OPERACIONAL");
  await page.getByRole("textbox", { name: "Nome do documento" }).fill("Modelo de planilha");
  await page.getByRole("textbox", { name: "Link do Google Drive" }).fill("https://drive.google.com/file/d/teste");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("link", { name: /Modelo de planilha/ })).toHaveAttribute("href", "https://drive.google.com/file/d/teste");

  // "Duplicar tarefa" no menu "Mais ações" abre o formulário; a cópia nasce com o nome escolhido.
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("menuitem", { name: "Duplicar tarefa" }).click();
  await expect(page.getByRole("heading", { name: "Duplicar tarefa" })).toBeVisible();
  await page.getByLabel("Nome da nova tarefa").fill(nome("Registros mensais (cópia)"));
  await page.getByLabel("Prazo").fill("2035-02-05");
  // O externo da original não vem sugerido: sem empresa definida, ele não pode receber tarefa nova.
  await expect(page.getByLabel("Responsável")).toHaveValue("");
  await page.getByRole("button", { name: "Duplicar tarefa" }).click();
  await expect(page.getByRole("heading", { name: nome("Registros mensais (cópia)") })).toBeVisible();
  // A cópia não leva os documentos de apoio.
  await expect(page.getByText("Nenhum documento vinculado ainda.")).toBeVisible();

  // O externo da tarefa vê o documento na própria tela, sem o "Adicionar"; sem rolagem lateral no celular.
  const contexto = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const paginaExterno = await contexto.newPage();
  await entrar(paginaExterno, tokenExterno);
  await paginaExterno.goto(`/minhas-tarefas/${tarefaId}`);
  await expect(paginaExterno.getByRole("link", { name: /Modelo de planilha/ })).toBeVisible();
  await expect(paginaExterno.getByRole("button", { name: "Adicionar", exact: true })).toHaveCount(0);
  expect(await paginaExterno.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await contexto.close();
});
