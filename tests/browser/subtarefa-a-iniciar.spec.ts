/**
 * Fase 7, situação "A iniciar" da subtarefa: o externo responsável abre a tarefa no celular, vê a subtarefa "A iniciar" e toca
 * em "Começar"; ela passa a "Em andamento" e o botão some. Análise: docs/analises/fase7-subtarefa-a-iniciar.md.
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
const tokenExterno = randomBytes(32).toString("hex");
const PRAZO = new Date("2035-01-05T00:00:00.000Z");
let clienteId: string | undefined;
let tarefaId = "";
let subtarefaId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: nome("Cliente A iniciar"), segmento: "Teste", origemContato: "Teste" } })).id;
  const projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto A iniciar"), status: "EM_ANDAMENTO" } })).id;
  const pessoa = await db.pessoaEnvolvida.create({ data: { clienteId, nome: "Externo que começa", temAcesso: true } });
  const externo = await db.usuario.create({ data: { nome: "Externo que começa", perfil: "ADMIN_EXTERNO", email: `externo-${sufixo}@teste.local`, pessoaEnvolvidaId: pessoa.id } });
  tarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa com subtarefa nova"), prazo: PRAZO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } })).id;
  subtarefaId = (await db.subtarefa.create({ data: { tarefaId, titulo: nome("Medir a vazão"), prazo: PRAZO, atribuidoAUsuarioId: externo.id } })).id;
  await db.tokenAcesso.create({ data: { usuarioId: externo.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenExterno), expiraEm: new Date(Date.now() + 3_600_000) } });
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  await db.$disconnect();
});

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

test("o externo começa a subtarefa pelo celular e ela passa a Em andamento", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  expect((await db.subtarefa.findUniqueOrThrow({ where: { id: subtarefaId } })).status).toBe("A_INICIAR");
  await entrar(page, tokenExterno);

  await page.goto(`/minhas-tarefas/${tarefaId}?subtarefa=${subtarefaId}`);
  const item = page.locator(`#subtarefa-${subtarefaId}`);
  await expect(item.locator("summary")).toContainText("A iniciar");
  const comecar = item.getByRole("button", { name: "Começar" });
  await aguardarHidratacao(comecar);
  expect(await semRolagemLateral(page)).toBe(true);
  await comecar.click();

  await expect(item.locator("summary")).toContainText("Em andamento");
  await expect(item.getByRole("button", { name: "Começar" })).toHaveCount(0);
  expect((await db.subtarefa.findUniqueOrThrow({ where: { id: subtarefaId } })).status).toBe("EM_ANDAMENTO");
  expect(await semRolagemLateral(page)).toBe(true);
});
