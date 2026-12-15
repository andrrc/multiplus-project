import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { dataDeHojeEmSaoPaulo } from "../../src/lib/datas";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { CELULAR, DESKTOP, entrarComSenha, semRolagemLateral, SENHA_TESTE } from "./apoio/sessao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const email = `agenda-${randomBytes(6).toString("hex")}@teste.local`;
const nomeInterno = "Colaborador interno com nome comprido para o menu da agenda";
const hoje = new Date(dataDeHojeEmSaoPaulo());
const diaDoMes = (deslocamento: number, dia: number) => new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + deslocamento, dia));
const mes = diaDoMes(0, 1).toISOString().slice(0, 7);
let usuarioId: string | undefined;
let clienteId: string | undefined;
let projetoId: string;
let tarefaId: string;
let subtarefaId: string;
let visitaId: string;

test.beforeAll(async () => {
  const usuario = await db.usuario.create({
    data: { nome: nomeInterno, perfil: "ADMIN_INTERNO", email, senhaHash: await bcrypt.hash(SENHA_TESTE, 4) },
  });
  usuarioId = usuario.id;
  const cliente = await db.cliente.create({ data: { razaoSocial: "Cliente da agenda", segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: "Marco do projeto", dataPrevistaConclusao: diaDoMes(-1, 2) } });
  projetoId = projeto.id;
  await db.atribuicao.create({ data: { usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId } });
  const tarefa = await db.tarefa.create({ data: { projetoId, nome: "Tarefa da agenda", prazo: diaDoMes(0, 18) } });
  tarefaId = tarefa.id;
  const subtarefa = await db.subtarefa.create({ data: { tarefaId, titulo: "Subtarefa atrasada", prazo: diaDoMes(-1, 1), atribuidoAUsuarioId: usuarioId } });
  subtarefaId = subtarefa.id;
  const visita = await db.tarefa.create({ data: { projetoId, nome: "Reunião da agenda", prazo: diaDoMes(0, 18), status: "VISITA_REUNIAO_AGENDADA" } });
  visitaId = visita.id;
});

test.afterAll(async () => {
  if (usuarioId) await db.usuario.deleteMany({ where: { id: usuarioId } });
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.$disconnect();
});

test("a faixa de atrasados abre os registros contados e o link da subtarefa abre sua linha", async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await entrarComSenha(page, email);
  await expect(page).toHaveURL(/\/painel$/);
  await page.goto(`/minha-agenda?mes=${mes}`);
  await expect(page.getByText("2 itens atrasados", { exact: true })).toBeVisible();
  await page.getByText("Ver atrasados", { exact: true }).click();
  const atraso = page.getByRole("list", { name: "Atrasados de meses anteriores" });
  await expect(atraso.getByRole("link")).toHaveText(["Subtarefa atrasada", "Marco do projeto"]);
  await expect(atraso.getByRole("link", { name: "Marco do projeto" })).toHaveAttribute("href", `/meus-projetos/${projetoId}`);
  expect(await semRolagemLateral(page)).toBe(true);
  await atraso.getByRole("link", { name: "Subtarefa atrasada" }).click();
  await expect(page.locator(`details[id="subtarefa-${subtarefaId}"]`)).toHaveJSProperty("open", true);
});

test("o interno edita a hora da visita e a Agenda a mostra no calendário, no dia e na lista", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await entrarComSenha(page, email);
  await expect(page).toHaveURL(/\/painel$/);
  await page.goto(`/minhas-tarefas/${visitaId}/editar`);
  await page.getByLabel("Horário da visita ou reunião (Brasília)").fill("00:00");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("heading", { name: "Reunião da agenda", exact: true, level: 1 })).toBeVisible();
  await page.goto(`/minha-agenda?mes=${mes}&tipo=visitas&dia=18`);
  await expect(page.getByRole("link", { name: "00:00 Reunião da agenda", exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").getByText(/^00:00 · Visita ou reunião/)).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  await page.getByRole("link", { name: "Lista", exact: true }).click();
  await expect(page.getByRole("region", { name: /^Prazos em 18/ }).getByText(/^00:00 · Visita ou reunião/)).toBeVisible();
  const exportar = page.getByRole("link", { name: "Exportar PDF" });
  const href = await exportar.getAttribute("href");
  expect(href).toContain("tipo=visitas");
  const pdf = await page.request.get(href!);
  expect(pdf.ok()).toBe(true);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
});

test("o interno vê os grupos do menu e a Agenda se ajusta entre lista, calendário e painel lateral", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await entrarComSenha(page, email);
  await expect(page).toHaveURL(/\/painel$/);
  const menu = page.getByRole("complementary", { name: "Menu principal" });
  await expect(menu.getByRole("group", { name: "Dia a dia" }).getByRole("link")).toHaveText(["Painel", "Agenda", /Avisos/]);
  await expect(menu.getByRole("group", { name: "Trabalho" }).getByRole("link")).toHaveText(["Meus projetos", "Minhas tarefas"]);
  await expect(menu.getByRole("group", { name: "Consulta" }).getByRole("link")).toHaveText(["Clientes"]);
  const linhasDoNome = await menu.getByText(nomeInterno, { exact: true }).evaluate((no) => {
    const texto = document.createRange();
    texto.selectNodeContents(no);
    return texto.getClientRects().length;
  });
  expect(linhasDoNome).toBeGreaterThan(1);

  const mesAnterior = diaDoMes(-1, 1).toISOString().slice(0, 7);
  await page.goto(`/minha-agenda?mes=${mesAnterior}&dia=2`);
  const noCalendario = page.getByTitle("Marco do projeto — Prazo do projeto · Cliente da agenda");
  const noPainel = page.getByRole("listitem").getByRole("link", { name: "Marco do projeto", exact: true });
  await expect(noCalendario.locator("svg")).toBeVisible();

  await page.setViewportSize({ width: 1101, height: 800 });
  expect((await noPainel.boundingBox())!.x).toBeGreaterThan((await noCalendario.boundingBox())!.x);
  for (const largura of [1100, 901]) {
    await page.setViewportSize({ width: largura, height: 800 });
    const marco = (await noCalendario.boundingBox())!;
    const painel = (await noPainel.boundingBox())!;
    expect(painel.y).toBeGreaterThan(marco.y);
    expect(painel.x).toBeLessThan(marco.x + marco.width);
    expect(await semRolagemLateral(page)).toBe(true);
  }
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(noCalendario).toBeHidden();
  await expect(page.getByRole("region", { name: /^Prazos em 02/ }).getByRole("link", { name: "Marco do projeto" })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
});
