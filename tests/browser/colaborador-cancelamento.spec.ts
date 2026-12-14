/** Fase 3b-3: o colaborador interno cancela tarefa e subtarefa com motivo, no celular e no desktop. */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const token = randomBytes(32).toString("hex");
let clienteId: string | undefined;
let projetoId = "";
let tarefaId = "";
let outraTarefaId = "";
let subtarefaId = "";
let recorrenteId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: nome("Cliente cancelamento"), segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto cancelamento"), status: "EM_ANDAMENTO" } })).id;
  const eu = await db.usuario.create({ data: { nome: "Colaborador de teste", perfil: "ADMIN_INTERNO", email: `eu-${sufixo}@teste.local` } });
  const colega = await db.usuario.create({ data: { nome: "Colega de Equipe", perfil: "ADMIN_INTERNO", email: `colega-${sufixo}@teste.local` } });
  await db.tokenAcesso.create({ data: { usuarioId: eu.id, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000) } });
  await db.atribuicao.createMany({ data: [
    { usuarioId: eu.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
    { usuarioId: colega.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
  ] });
  const prazo = new Date("2030-01-05T00:00:00.000Z");
  tarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa a cancelar"), prazo, status: "EM_ANDAMENTO", responsavelUsuarioId: colega.id } })).id;
  await db.subtarefa.createMany({ data: [
    { tarefaId, titulo: nome("Etapa um"), atribuidoAUsuarioId: colega.id },
    { tarefaId, titulo: nome("Etapa dois"), atribuidoAUsuarioId: colega.id },
  ] });
  outraTarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa que fica"), prazo, status: "EM_ANDAMENTO" } })).id;
  subtarefaId = (await db.subtarefa.create({ data: { tarefaId: outraTarefaId, titulo: nome("Etapa a cancelar"), atribuidoAUsuarioId: colega.id } })).id;
  recorrenteId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa recorrente"), prazo, periodicidade: "MENSAL", serieId: `serie-${sufixo}`, prazoOriginal: prazo } })).id;
});

test.afterAll(async () => {
  // O histórico é imutável (inclusive pela chave do autor): as tarefas saem antes dos usuários.
  await db.tarefa.deleteMany({ where: { projetoId } });
  await db.notificacao.deleteMany({ where: { evento: "TAREFA_CANCELADA", usuario: { email: { contains: sufixo } } } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.$disconnect();
});

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function entrar(page: Page) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Colaborador$/, level: 1 })).toBeVisible();
}

test("o interno cancela a tarefa e a subtarefa com motivo e vê o cancelamento no histórico", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page);

  // Cancelar a tarefa: a tela avisa da cascata e exige o motivo.
  await page.goto(`/minhas-tarefas/${tarefaId}`);
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("menuitem", { name: "Cancelar tarefa" }).click();
  await expect(page.getByRole("heading", { name: "Cancelar tarefa", level: 1 })).toBeVisible();
  await expect(page.getByText("A tarefa e as 2 subtarefas em andamento dela serão canceladas")).toBeVisible();
  expect(await semRolagemLateral(page), "cancelar tarefa a 375 px").toBe(true);
  await page.locator('textarea[name="motivo"]').fill("Cliente desistiu do serviço");
  await page.getByRole("button", { name: "Cancelar tarefa" }).click();

  await expect(page).toHaveURL(new RegExp(`/minhas-tarefas/${tarefaId}$`));
  await expect(page.getByText("Cancelada", { exact: true }).first()).toBeVisible();
  // Tarefa cancelada não se edita nem se cancela de novo, e o histórico guarda o motivo.
  await page.getByRole("button", { name: "Mais ações" }).click();
  await expect(page.getByRole("menuitem", { name: "Cancelar tarefa" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Editar", exact: true })).toHaveCount(0);
  await expect(page.getByText("Motivo: Cliente desistiu do serviço").first()).toBeVisible();
  expect(await semRolagemLateral(page), "tarefa cancelada a 375 px").toBe(true);

  // Cancelar só uma subtarefa: a tarefa continua em andamento.
  await page.goto(`/minhas-tarefas/${outraTarefaId}?subtarefa=${subtarefaId}`);
  await page.getByRole("link", { name: "Cancelar subtarefa" }).click();
  await expect(page.getByRole("heading", { name: "Cancelar subtarefa", level: 1 })).toBeVisible();
  expect(await semRolagemLateral(page), "cancelar subtarefa a 375 px").toBe(true);
  await page.locator('textarea[name="motivo"]').fill("Etapa deixou de ser necessária");
  await page.getByRole("button", { name: "Cancelar subtarefa" }).click();
  await expect(page).toHaveURL(new RegExp(`/minhas-tarefas/${outraTarefaId}$`));
  await expect(page.getByText("Motivo: Etapa deixou de ser necessária")).toBeVisible();
  await page.getByRole("button", { name: "Mais ações" }).click();
  await expect(page.getByRole("menuitem", { name: "Cancelar tarefa" })).toBeVisible();

  // Tarefa recorrente: só a administração cancela.
  await page.goto(`/minhas-tarefas/${recorrenteId}`);
  await page.getByRole("button", { name: "Mais ações" }).click();
  await expect(page.getByRole("menuitem", { name: "Cancelar tarefa" })).toHaveCount(0);
  await page.goto(`/minhas-tarefas/${recorrenteId}/cancelar`);
  await expect(page.getByText("só a administração a cancela")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar tarefa" })).toHaveCount(0);

  // Desktop.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/minhas-tarefas/${tarefaId}`);
  expect(await semRolagemLateral(page), "tarefa cancelada a 1280 px").toBe(true);
});
