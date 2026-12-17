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
let tarefaDeContextoId = "";
let subtarefaAvulsaId = "";
let subtarefaAlheiaId = "";
const prazoVencido = new Date("2020-01-06T00:00:00.000Z");

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: nome("Cliente A iniciar"), segmento: "Teste", origemContato: "Teste" } })).id;
  const projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto A iniciar"), status: "EM_ANDAMENTO" } })).id;
  const pessoa = await db.pessoaEnvolvida.create({ data: { clienteId, nome: "Externo que começa", temAcesso: true } });
  const externo = await db.usuario.create({ data: { nome: "Externo que começa", perfil: "ADMIN_EXTERNO", email: `externo-${sufixo}@teste.local`, pessoaEnvolvidaId: pessoa.id } });
  tarefaId = (await db.tarefa.create({ data: {
    projetoId, nome: nome("Tarefa com subtarefa nova"), prazo: PRAZO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id,
    colaboradorPodeCriarSubtarefas: true,
  } })).id;
  subtarefaId = (await db.subtarefa.create({ data: {
    tarefaId, titulo: nome("Medir a vazão"), prazo: PRAZO, atribuidoAUsuarioId: externo.id, criadoPorId: externo.id,
  } })).id;
  tarefaDeContextoId = (await db.tarefa.create({ data: { projetoId, nome: nome("Inspeção geral"), prazo: PRAZO, status: "EM_ANDAMENTO" } })).id;
  subtarefaAvulsaId = (await db.subtarefa.create({ data: {
    tarefaId: tarefaDeContextoId, titulo: nome("Fotografar o reservatório"), prazo: prazoVencido, atribuidoAId: pessoa.id,
    comprovanteExigido: true, comprovanteQuantidade: 2, comprovanteInstrucoes: ["Mostrar a identificação do reservatório"],
  } })).id;
  subtarefaAlheiaId = (await db.subtarefa.create({ data: { tarefaId: tarefaDeContextoId, titulo: nome("Inspeção da equipe") } })).id;
  await db.tokenAcesso.create({ data: { usuarioId: externo.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenExterno), expiraEm: new Date(Date.now() + 3_600_000) } });
});

test.afterAll(async () => {
  await db.tarefa.deleteMany({ where: { id: { in: [tarefaId, tarefaDeContextoId] } } });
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

  const lista = page.getByRole("region", { name: "Para fazer" });
  const avulsa = lista.getByRole("link", { name: new RegExp(nome("Fotografar o reservatório")) });
  await expect(avulsa).toContainText("06/01/2020");
  await expect(avulsa).toContainText(/Atrasado/);
  await expect(avulsa).toContainText("2 fotos ou arquivos");
  await expect(page.getByLabel("Resumo das tarefas")).toContainText("1 atrasada");
  await expect(lista.locator(`a[href="/minhas-tarefas/${tarefaDeContextoId}"]`)).toHaveCount(0);
  await expect(lista.getByRole("link", { name: /Medir a vazão/ })).toHaveCount(1);
  await avulsa.click();
  await expect(page).toHaveURL(`/minhas-tarefas/${tarefaDeContextoId}?subtarefa=${subtarefaAvulsaId}#subtarefa-${subtarefaAvulsaId}`);
  await expect(page.getByRole("heading", { level: 1, name: nome("Fotografar o reservatório") })).toBeVisible();
  await expect(page.getByRole("group", { name: "Prazo e envio" })).toContainText("06/01/2020");
  await expect(page.getByText("Mostrar a identificação do reservatório")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mensagens com a Múltiplus" })).toBeVisible();
  await expect(page.getByText(nome("Inspeção da equipe"))).toHaveCount(0);
  for (const url of [
    `/minhas-tarefas/${tarefaDeContextoId}?subtarefa=${subtarefaAlheiaId}`,
    `/minhas-tarefas/${tarefaId}?subtarefa=${subtarefaAvulsaId}`,
  ]) {
    expect((await page.goto(url))?.status()).toBe(404);
  }

  await page.goto(`/minhas-tarefas/${tarefaId}`);
  await expect(page.getByRole("link", { name: /Nova subtarefa/ })).toHaveCount(0);
  expect((await page.goto(`/minhas-tarefas/${tarefaId}/subtarefas/nova`))?.status()).toBe(404);
  await page.goto(`/minhas-tarefas/${tarefaId}?subtarefa=${subtarefaId}`);
  const item = page.locator(`#subtarefa-${subtarefaId}`);
  const prazoEEnvio = item.getByRole("group", { name: "Prazo e envio" });
  await expect(prazoEEnvio).toContainText("A iniciar");
  const comecar = item.getByRole("button", { name: "Começar" });
  await aguardarHidratacao(comecar);
  expect(await semRolagemLateral(page)).toBe(true);
  await comecar.click();

  await expect(prazoEEnvio).toContainText("Em andamento");
  await expect(item.getByRole("button", { name: "Começar" })).toHaveCount(0);
  expect((await db.subtarefa.findUniqueOrThrow({ where: { id: subtarefaId } })).status).toBe("EM_ANDAMENTO");
  expect(await semRolagemLateral(page)).toBe(true);
});
