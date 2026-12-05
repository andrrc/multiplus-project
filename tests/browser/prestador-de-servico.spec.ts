/**
 * Colaborador externo prestador de serviço (docs/analises/externo-prestador-de-servico.md). No celular: o cadastro com
 * "+ Novo prestador" oferece tarefas de dois clientes, e a lista mostra a empresa com a etiqueta "Prestador". No desktop e no
 * celular: a aba "Prestadores de serviço" de Configurações cadastra, desativa e reativa, sem rolagem lateral.
 */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const tokenCadastro = randomBytes(32).toString("hex");
const tokenConfiguracoes = randomBytes(32).toString("hex");
const PRAZO = new Date("2035-01-05T00:00:00.000Z");
const clienteIds: string[] = [];
let tarefaAlfa = "";
let tarefaBeta = "";

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  const [alfa, beta] = await Promise.all([
    db.cliente.create({ data: { razaoSocial: nome("Indústria Alfa"), segmento: "Teste", origemContato: "Teste" } }),
    db.cliente.create({ data: { razaoSocial: nome("Metalúrgica Beta"), segmento: "Teste", origemContato: "Teste" } }),
  ]);
  clienteIds.push(alfa.id, beta.id);
  const [projetoAlfa, projetoBeta] = await Promise.all([
    db.projeto.create({ data: { clienteId: alfa.id, nome: nome("Gestão Alfa"), status: "EM_ANDAMENTO" } }),
    db.projeto.create({ data: { clienteId: beta.id, nome: nome("Gestão Beta"), status: "EM_ANDAMENTO" } }),
  ]);
  tarefaAlfa = (await db.tarefa.create({ data: { projetoId: projetoAlfa.id, nome: nome("Efluentes da Alfa"), prazo: PRAZO } })).nome;
  tarefaBeta = (await db.tarefa.create({ data: { projetoId: projetoBeta.id, nome: nome("Efluentes da Beta"), prazo: PRAZO } })).nome;
  // Um acesso por jornada: o link de definir senha vale uma vez.
  const [adminCadastro, adminConfiguracoes] = await Promise.all([
    db.usuario.create({ data: { nome: "Admin do cadastro", perfil: "ADMIN", email: `admin-cadastro-${sufixo}@teste.local` } }),
    db.usuario.create({ data: { nome: "Admin das configurações", perfil: "ADMIN", email: `admin-config-${sufixo}@teste.local` } }),
  ]);
  await db.tokenAcesso.createMany({ data: [
    { usuarioId: adminCadastro.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenCadastro), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: adminConfiguracoes.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenConfiguracoes), expiraEm: new Date(Date.now() + 3_600_000) },
  ] });
});

test.afterAll(async () => {
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  await db.prestador.deleteMany({ where: { nome: { contains: sufixo } } });
  if (clienteIds.length) await db.cliente.deleteMany({ where: { id: { in: clienteIds } } });
  await db.$disconnect();
});

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  const campo = page.getByLabel("Nova senha");
  await aguardarHidratacao(campo);
  await campo.fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

test("cadastra o externo com \"+ Novo prestador\" e tarefas de dois clientes, em 375 px", async ({ page }) => {
  await entrar(page, tokenCadastro);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/usuarios/novo");
  const email = `lia-${sufixo}@teste.local`;
  const laboratorio = nome("Laboratório Gama");

  // Antes de escolher o prestador, "Nome" é o único campo com esse começo.
  const campoNome = page.getByRole("textbox", { name: "Nome" });
  await aguardarHidratacao(campoNome);
  await campoNome.fill("Lia Souza");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByRole("combobox", { name: "Empresa" }).selectOption({ label: "+ Novo prestador" });

  // Prestador: só colaborador externo, com o texto do prestador, e as tarefas de todos os clientes.
  await expect(page.getByRole("radio", { name: /Colaborador externo/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Cliente/ })).toHaveCount(0);
  await expect(page.getByText(/Pessoa de um prestador de serviço/)).toBeVisible();
  await page.getByRole("textbox", { name: "Nome do prestador" }).fill(laboratorio);
  await page.getByRole("checkbox", { name: tarefaAlfa }).check();
  await page.getByRole("checkbox", { name: tarefaBeta }).check();
  await expect(page.getByText("Lia Souza verá 2 tarefas.")).toBeVisible();
  expect(await semRolagemLateral(page), "cadastro a 375 px").toBe(true);

  await page.getByRole("button", { name: "Salvar e enviar convite" }).click();
  await expect(page).toHaveURL(/\/usuarios\?convite=/);

  const criado = await db.usuario.findUniqueOrThrow({ where: { email }, include: { prestador: true, atribuicoes: true } });
  expect(criado.prestador?.nome).toBe(laboratorio);
  expect(criado.pessoaEnvolvidaId).toBeNull();
  expect(criado.atribuicoes).toHaveLength(2);

  // Na lista, a empresa é o prestador, com a etiqueta.
  await page.goto(`/usuarios?busca=${encodeURIComponent(email)}`);
  const linha = page.getByRole("row").filter({ hasText: "Lia Souza" });
  await expect(linha.getByText(laboratorio)).toBeVisible();
  await expect(linha.getByText("Prestador", { exact: true })).toBeVisible();
  expect(await semRolagemLateral(page), "lista a 375 px").toBe(true);

  // Na ficha, a empresa com a etiqueta e as tarefas dos dois clientes.
  await page.goto(`/usuarios/${criado.id}`);
  await expect(page.getByText(`Empresa: ${laboratorio}`)).toBeVisible();
  await expect(page.getByText(tarefaAlfa)).toBeVisible();
  await expect(page.getByText(tarefaBeta)).toBeVisible();
  expect(await semRolagemLateral(page), "ficha a 375 px").toBe(true);
});

test("Configurações cadastra, desativa e reativa prestadores, no desktop e em 375 px", async ({ page }) => {
  await entrar(page, tokenConfiguracoes);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/configuracoes?aba=prestadores");
  await expect(page.getByRole("link", { name: "Prestadores de serviço" })).toHaveAttribute("aria-current", "page");

  const delta = nome("Consultoria Delta");
  const campoNome = page.getByRole("textbox", { name: "Nome do prestador" }).first();
  await aguardarHidratacao(campoNome);
  await campoNome.fill(delta);
  await page.getByRole("button", { name: "Cadastrar prestador" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Prestador cadastrado." })).toBeVisible();

  const lista = page.getByRole("list", { name: "Prestadores cadastrados" });
  const item = lista.getByRole("listitem").filter({ hasText: delta });
  await expect(item.getByText("Sem CNPJ · 0 pessoas ativas")).toBeVisible();

  // Repetir o nome com outra caixa é recusado.
  await campoNome.fill(delta.toUpperCase());
  await page.getByRole("button", { name: "Cadastrar prestador" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Já existe um prestador com este nome." })).toBeVisible();

  await item.getByRole("button", { name: `Desativar ${delta}` }).click();
  await expect(item.getByText("Desativado", { exact: true })).toBeVisible();
  expect((await db.prestador.findFirstOrThrow({ where: { nome: delta } })).ativo).toBe(false);
  expect(await semRolagemLateral(page), "configurações no desktop").toBe(true);

  await page.setViewportSize({ width: 375, height: 812 });
  await item.getByRole("button", { name: `Reativar ${delta}` }).click();
  await expect(item.getByText("Desativado", { exact: true })).toHaveCount(0);
  expect((await db.prestador.findFirstOrThrow({ where: { nome: delta } })).ativo).toBe(true);
  expect(await semRolagemLateral(page), "configurações a 375 px").toBe(true);
});
