/** Fase 3b-2: o colaborador interno edita tarefa e subtarefa, troca o status e vê o histórico, no celular e no desktop. */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const token = randomBytes(32).toString("hex");
let clienteId: string | undefined;
let projetoId = "";
let tarefaId = "";
let subtarefaId = "";
let recorrenteId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: nome("Cliente edição"), segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto edição"), status: "EM_ANDAMENTO" } })).id;
  const eu = await db.usuario.create({ data: { nome: "Colaborador de teste", perfil: "ADMIN_INTERNO", email: `eu-${sufixo}@teste.local` } });
  const colega = await db.usuario.create({ data: { nome: "Colega de Equipe", perfil: "ADMIN_INTERNO", email: `colega-${sufixo}@teste.local` } });
  await db.tokenAcesso.create({ data: { usuarioId: eu.id, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000) } });
  await db.atribuicao.createMany({ data: [
    { usuarioId: eu.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
    { usuarioId: colega.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
  ] });
  tarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa para editar"), descricao: "Descrição inicial", prazo: new Date("2030-01-05T00:00:00.000Z"), status: "EM_ANDAMENTO", responsavelUsuarioId: colega.id } })).id;
  subtarefaId = (await db.subtarefa.create({ data: { tarefaId, titulo: nome("Etapa para editar"), atribuidoAUsuarioId: colega.id } })).id;
  recorrenteId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa recorrente"), prazo: new Date("2030-02-05T00:00:00.000Z"), periodicidade: "MENSAL", serieId: `serie-${sufixo}`, prazoOriginal: new Date("2030-02-05T00:00:00.000Z") } })).id;
  await db.tarefa.create({ data: {
    projetoId, nome: nome("Tarefa recorrente"), prazo: new Date("2030-01-05T00:00:00.000Z"),
    periodicidade: "MENSAL", serieId: `serie-${sufixo}`, status: "CONCLUIDO",
  } });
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
  const entrar = page.getByRole("button", { name: "Definir senha e entrar" });
  await aguardarHidratacao(entrar);
  await entrar.click();
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Colaborador$/, level: 1 })).toBeVisible();
}

test("o interno edita a tarefa e a subtarefa, troca o status e vê o histórico", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page);

  // Editar a tarefa: nome, descrição, prazo e responsável.
  await page.goto(`/minhas-tarefas/${tarefaId}`);
  await page.getByRole("link", { name: "Editar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Editar tarefa", level: 1 })).toBeVisible();
  expect(await semRolagemLateral(page), "editar tarefa a 375 px").toBe(true);
  const nomeNovo = nome("Tarefa já editada");
  await page.locator('input[name="nome"]').fill(nomeNovo);
  await page.locator('input[name="prazo"]').fill("2030-03-10");
  await page.locator('select[name="responsavelId"]').selectOption({ label: "Colaborador de teste" });
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("heading", { name: nomeNovo, level: 1 })).toBeVisible();

  // Trocar o status: só os intermediários.
  const status = page.getByRole("button", { name: "Em andamento", exact: true });
  await aguardarHidratacao(status);
  await status.click();
  await expect(page.getByRole("menuitem")).toHaveCount(8);
  await expect(page.getByRole("menuitem", { name: /^(Concluída|Cancelada)$/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Protocolado" }).click();
  await expect(page.getByRole("button", { name: "Protocolado", exact: true })).toBeVisible();

  // Editar a subtarefa.
  await page.goto(`/minhas-tarefas/${tarefaId}?subtarefa=${subtarefaId}`);
  await page.getByRole("link", { name: "Editar subtarefa" }).click();
  await expect(page.getByRole("heading", { name: "Editar subtarefa", level: 1 })).toBeVisible();
  expect(await semRolagemLateral(page), "editar subtarefa a 375 px").toBe(true);
  const tituloNovo = nome("Etapa já editada");
  await page.locator('input[name="titulo"]').fill(tituloNovo);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText(tituloNovo).first()).toBeVisible();

  // O histórico mostra o que mudou, com autor e o antes e o depois.
  await expect(page.getByRole("heading", { name: "Comentários e histórico" })).toBeVisible();
  await expect(page.getByText(`Nome: ${nome("Tarefa para editar")}`)).toBeVisible();
  await expect(page.locator("li", { hasText: "Status" }).getByText("Protocolado", { exact: true })).toBeVisible();
  await expect(page.locator("li", { hasText: "Prazo" }).getByText("10/03/2030", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Colaborador de teste · /).first()).toBeVisible();
  await expect(page.getByText(`Título: ${nome("Etapa para editar")}`)).toBeVisible();
  expect(await semRolagemLateral(page), "tarefa com histórico a 375 px").toBe(true);

  // Tarefa recorrente: o prazo não se edita.
  await page.goto(`/minhas-tarefas/${recorrenteId}/editar`);
  await expect(page.locator('input[name="prazo"]')).toHaveAttribute("readonly", "");
  await expect(page.getByText("só a administração altera")).toBeVisible();

  await page.setViewportSize({ width: 1050, height: 800 });
  await page.goto(`/minhas-tarefas/${recorrenteId}`);
  await expect(page.getByRole("region", { name: "Resumo da tarefa" })).toContainText("05/03/2030");
  await page.getByText("Ver histórico", { exact: true }).click();
  await expect(page.getByRole("link", { name: /TAR-.*05\/01\/2030/ })).toBeVisible();
  expect(await semRolagemLateral(page), "tarefa recorrente a 1050 px").toBe(true);

  // Desktop.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/minhas-tarefas/${tarefaId}`);
  await expect(page.getByRole("link", { name: "Editar", exact: true })).toBeVisible();
  expect(await semRolagemLateral(page), "tarefa a 1280 px").toBe(true);

  // Concluir no detalhe pede confirmação e aceita comentário, sem pausar o prazo de um pedido sem comprovante.
  const protocolado = page.getByRole("button", { name: "Protocolado", exact: true });
  await aguardarHidratacao(protocolado);
  await protocolado.click();
  await page.getByRole("menuitem", { name: "Concluir e enviar para confirmação" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo.getByText(/O prazo continua contando enquanto o item aguarda confirmação\./)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogo).toHaveCount(0);
  await protocolado.click();
  await page.getByRole("menuitem", { name: "Concluir e enviar para confirmação" }).click();
  await dialogo.getByLabel("Comentário (opcional)").fill("Relatório entregue para revisão.");
  await dialogo.getByRole("button", { name: "Enviar para confirmação" }).click();
  await expect(page.getByText("Sua solicitação de conclusão aguarda confirmação.")).toBeVisible();
  await expect(page.getByText("Relatório entregue para revisão.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Protocolado", exact: true })).toHaveCount(0);
});
