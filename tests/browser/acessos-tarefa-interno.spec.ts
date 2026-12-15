import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { CELULAR, DESKTOP, entrarComSenha, semRolagemLateral, SENHA_TESTE } from "./apoio/sessao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const email = (conta: string) => `acessos-tarefa-${conta}-${sufixo}@teste.local`;
const empresa = `Empresa de acessos ${sufixo}`;
const nomeDaTarefa = `Licença da empresa ${sufixo}`;
const nomeDaAdministradora = `Administradora de teste ${sufixo}`;
const tituloDaLista = "Quem acessa esta tarefa";
let clienteId: string;
let caminho: string;
let tarefaSemDestinatarioId: string | undefined;

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: empresa, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: "Projeto da empresa" } });
  const senhaHash = await bcrypt.hash(SENHA_TESTE, 4);
  const criar = (conta: string, nome: string, perfil: "ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO" | "CLIENTE") =>
    db.usuario.create({ data: { email: email(conta), nome, perfil, senhaHash, clienteId: perfil === "CLIENTE" ? clienteId : null } });
  const [coordenadora, responsavel, subtarefa, externo] = await Promise.all([
    criar("inteiro", "Coordenadora", "ADMIN_INTERNO"),
    criar("tarefa", "Responsável da licença", "ADMIN_INTERNO"),
    criar("subtarefa", "Apoio da licença", "ADMIN_INTERNO"),
    criar("externo", "Consultor externo", "ADMIN_EXTERNO"),
    criar("alheio", "Colaborador alheio", "ADMIN_INTERNO"),
    criar("portal-1", "Contato do portal", "CLIENTE"),
    criar("portal-2", "Outro contato do portal", "CLIENTE"),
    criar("admin", nomeDaAdministradora, "ADMIN"),
  ]);
  const tarefa = await db.tarefa.create({ data: { projetoId: projeto.id, nome: nomeDaTarefa, responsavelUsuarioId: responsavel.id } });
  caminho = `/minhas-tarefas/${tarefa.id}`;
  await db.atribuicao.createMany({ data: [
    { usuarioId: coordenadora.id, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefa.id },
  ] });
  await db.subtarefa.createMany({ data: [
    { tarefaId: tarefa.id, titulo: "Verificar licença", atribuidoAUsuarioId: subtarefa.id },
    { tarefaId: tarefa.id, titulo: "Organizar documentos", atribuidoAUsuarioId: subtarefa.id },
  ] });
  const semDestinatario = await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa sem responsável" } });
  tarefaSemDestinatarioId = semDestinatario.id;
  const prestador = await db.pessoaEnvolvida.create({ data: { clienteId, nome: "Prestador sem conta" } });
  await db.subtarefa.createMany({ data: [
    { tarefaId: semDestinatario.id, titulo: "Subtarefa da coordenadora", atribuidoAUsuarioId: coordenadora.id },
    { tarefaId: semDestinatario.id, titulo: "Subtarefa do prestador", atribuidoAId: prestador.id },
  ] });
});

test.afterAll(async () => {
  if (tarefaSemDestinatarioId) await db.tarefa.deleteMany({ where: { id: tarefaSemDestinatarioId } });
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { endsWith: `-${sufixo}@teste.local` } } });
  await db.$disconnect();
});

test("o interno do projeto vê os alcances na lateral e o portal agrupado, no celular e no desktop", async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto(caminho);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: tituloDaLista })).toHaveCount(0);
  await entrarComSenha(page, email("inteiro"));
  await expect(page).toHaveURL(/\/painel$/);
  await page.goto(caminho);
  await expect(page.getByRole("heading", { name: tituloDaLista })).toBeVisible();
  const lista = page.getByRole("list", { name: "Pessoas com acesso à tarefa" });
  await expect(lista.getByRole("listitem").filter({ hasText: "Você" })).toContainText("Colaborador interno · Pelo projeto");
  await expect(lista.getByRole("listitem").filter({ hasText: nomeDaAdministradora })).toContainText("Administração");
  await expect(lista.getByRole("listitem").filter({ hasText: "Responsável da licença" })).toContainText("Só esta tarefa");
  await expect(lista.getByRole("listitem").filter({ hasText: "Consultor externo" })).toContainText("Só esta tarefa");
  await expect(lista.getByRole("listitem").filter({ hasText: "Apoio da licença" })).toContainText("2 subtarefas");
  await expect(lista.getByRole("listitem").filter({ hasText: empresa })).toHaveCount(1);
  await expect(lista.getByRole("listitem").filter({ hasText: empresa })).toContainText("Portal do cliente · Visão resumida");
  await expect(lista).not.toContainText(/Contato do portal|Outro contato do portal|Colaborador alheio|@teste\.local/);
  expect(await semRolagemLateral(page)).toBe(true);

  await page.setViewportSize(DESKTOP);
  await expect(lista).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
});

test("o detalhe só oferece cobrança quando outra pessoa tem conta no item", async ({ page }) => {
  await entrarComSenha(page, email("inteiro"));
  await expect(page).toHaveURL(/\/painel$/);
  const cobrar = page.getByRole("button", { name: "Cobrar responsável", exact: true });
  await page.goto(caminho);
  await expect(page.getByRole("region", { name: "Resumo da tarefa" }).getByRole("button", { name: "Cobrar responsável" })).toBeVisible();
  await page.getByText("Verificar licença", { exact: true }).click();
  await expect(cobrar).toHaveCount(2);

  await page.goto(`/minhas-tarefas/${tarefaSemDestinatarioId}`);
  await page.getByText("Subtarefa da coordenadora", { exact: true }).click();
  await page.getByText("Subtarefa do prestador", { exact: true }).click();
  await expect(cobrar).toHaveCount(0);
});

for (const conta of ["tarefa", "subtarefa", "externo", "alheio", "portal-1"]) {
  test(`a consulta da página esconde a lista para ${conta}`, async ({ page }) => {
    await entrarComSenha(page, email(conta));
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto(caminho);
    if (conta === "portal-1") {
      await expect(page).toHaveURL(/\/portal$/);
    } else if (conta === "alheio") {
      await expect(page.getByRole("heading", { name: nomeDaTarefa })).toHaveCount(0);
    } else {
      await expect(page.getByRole("heading", { name: nomeDaTarefa, level: 1 })).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: tituloDaLista })).toHaveCount(0);
    await expect(page.getByText(nomeDaAdministradora, { exact: true })).toHaveCount(0);
  });
}
