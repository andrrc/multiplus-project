/** Fase 3b-1: o colaborador interno cria tarefa e subtarefa pelo "Novo" e duplica tarefa, no celular e no desktop. */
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
let tarefaBaseId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: nome("Cliente escrita"), segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto escrita"), status: "EM_ANDAMENTO", dataPrevistaConclusao: new Date("2030-01-10T00:00:00.000Z") } })).id;
  const eu = await db.usuario.create({ data: { nome: "Colaborador de teste", perfil: "ADMIN_INTERNO", email: `eu-${sufixo}@teste.local` } });
  const colega = await db.usuario.create({ data: { nome: "Colega de Equipe", perfil: "ADMIN_INTERNO", email: `colega-${sufixo}@teste.local` } });
  await db.tokenAcesso.create({ data: { usuarioId: eu.id, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000) } });
  await db.atribuicao.createMany({ data: [
    { usuarioId: eu.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
    { usuarioId: colega.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
  ] });
  tarefaBaseId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa base"), prazo: new Date("2030-01-05T00:00:00.000Z"), responsavelUsuarioId: colega.id } })).id;
  await db.subtarefa.create({ data: { tarefaId: tarefaBaseId, titulo: nome("Etapa da base"), atribuidoAUsuarioId: colega.id } });
});

test.afterAll(async () => {
  // O histórico é imutável (inclusive pela chave do autor): as tarefas saem antes dos usuários.
  await db.tarefa.deleteMany({ where: { projetoId } });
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

test("o interno cria tarefa e subtarefa pelo Novo e duplica uma tarefa", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page);

  // O "Novo" dele tem só tarefa e subtarefa, sem projeto, cliente nem usuário.
  await page.getByRole("button", { name: "Novo" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Nova tarefa", "Nova subtarefa"]);
  await page.getByRole("menuitem", { name: "Nova tarefa" }).click();

  // Com um projeto só, o formulário já abre nele.
  await expect(page).toHaveURL(new RegExp(`/meus-projetos/nova-tarefa\\?projeto=${projetoId}`));
  await expect(page.getByRole("heading", { name: "Nova tarefa", level: 1 })).toBeVisible();
  await expect(page.getByText(nome("Projeto escrita"), { exact: false }).first()).toBeVisible();
  expect(await semRolagemLateral(page), "nova tarefa a 375 px").toBe(true);
  const responsaveis = await page.locator('select[name="responsavelId"] option').allTextContents();
  expect(responsaveis).toEqual(expect.arrayContaining(["Sem responsável", "Colaborador de teste", "Colega de Equipe"]));
  expect(responsaveis.join("|")).not.toContain("Administra");
  // Sem recorrência nem comprovante: são da administração.
  await expect(page.locator('input[name="periodicidade"], select[name="periodicidade"], input[name="comprovanteExigido"]')).toHaveCount(0);

  const nomeNova = nome("Tarefa criada pelo interno");
  await page.locator('input[name="nome"]').fill(nomeNova);
  await page.locator('input[name="prazo"]').fill("2030-05-10");
  await page.locator('select[name="status"]').selectOption({ label: "Em andamento" });
  await page.locator('select[name="responsavelId"]').selectOption({ label: "Colega de Equipe" });
  await page.getByRole("button", { name: "Criar tarefa" }).click();

  await expect(page).toHaveURL(/\/minhas-tarefas\/[^/]+$/);
  await expect(page.getByRole("heading", { name: nomeNova, level: 1 })).toBeVisible();
  await expect(page.getByText("Criada por Colaborador de teste")).toBeVisible();
  const tarefaNovaId = page.url().split("/").pop()!;
  expect(await semRolagemLateral(page), "tarefa criada a 375 px").toBe(true);

  // Subtarefa na tarefa nova: o responsável é escolhido entre as pessoas do projeto.
  await page.getByRole("link", { name: "+ Nova subtarefa" }).click();
  await expect(page.getByRole("heading", { name: "Nova subtarefa", level: 1 })).toBeVisible();
  expect(await semRolagemLateral(page), "nova subtarefa a 375 px").toBe(true);
  const tituloSub = nome("Subtarefa do interno");
  await page.locator('input[name="titulo"]').fill(tituloSub);
  await page.locator('select[name="responsavelId"]').selectOption({ label: "Colega de Equipe" });
  await page.getByRole("button", { name: "Criar subtarefa" }).click();
  await expect(page).toHaveURL(new RegExp(`/minhas-tarefas/${tarefaNovaId}$`));
  // O título aparece na lista de subtarefas e, desde a 3b-2, também no histórico da tarefa.
  await expect(page.locator("details").getByText(tituloSub)).toBeVisible();

  // Duplicar: a cópia leva as subtarefas não canceladas e nasce "A iniciar".
  await page.goto(`/minhas-tarefas/${tarefaBaseId}`);
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("menuitem", { name: "Duplicar tarefa" }).click();
  await expect(page.getByRole("heading", { name: "Duplicar tarefa", level: 1 })).toBeVisible();
  await expect(page.locator('input[name="nome"]')).toHaveValue(nome("Cópia de Tarefa base"));
  expect(await semRolagemLateral(page), "duplicar a 375 px").toBe(true);
  await page.locator('input[name="prazo"]').fill("2030-07-01");
  await page.getByRole("button", { name: "Duplicar tarefa" }).click();
  await expect(page).toHaveURL(/\/minhas-tarefas\/[^/]+$/);
  await expect(page.getByRole("heading", { name: nome("Cópia de Tarefa base"), level: 1 })).toBeVisible();
  await expect(page.getByText(nome("Etapa da base"))).toBeVisible();
  await expect(page.getByText("A iniciar").first()).toBeVisible();

  // "Nova subtarefa" pelo Novo: escolhe a tarefa e cai no mesmo formulário.
  await page.getByRole("button", { name: "Novo" }).click();
  await page.getByRole("menuitem", { name: "Nova subtarefa" }).click();
  await expect(page).toHaveURL(/\/meus-projetos\/nova-subtarefa$/);
  await expect(page.getByRole("link", { name: new RegExp(`^${nome("Tarefa base")}`) })).toBeVisible();
  expect(await semRolagemLateral(page), "escolha da tarefa a 375 px").toBe(true);
  await page.getByRole("link", { name: new RegExp(`^${nome("Tarefa base")}`) }).first().click();
  await expect(page.getByRole("heading", { name: "Nova subtarefa", level: 1 })).toBeVisible();

  // Desktop: o projeto dele tem o botão "Nova tarefa" já no projeto certo.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/meus-projetos/${projetoId}`);
  await expect(page.getByRole("link", { name: "Nova tarefa" })).toHaveAttribute("href", `/meus-projetos/nova-tarefa?projeto=${projetoId}`);
  expect(await semRolagemLateral(page), "projeto a 1280 px").toBe(true);
  await page.goto(`/meus-projetos/nova-tarefa?projeto=${projetoId}`);
  expect(await semRolagemLateral(page), "nova tarefa a 1280 px").toBe(true);
});
