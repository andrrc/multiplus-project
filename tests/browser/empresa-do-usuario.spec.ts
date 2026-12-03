/**
 * Fase 4, empresa antes do perfil: no cadastro de usuário, a empresa vem primeiro, limita os perfis e as tarefas do externo, e o
 * rodapé resume o acesso (no celular e no desktop, sem rolagem lateral). O "Criar acesso" da ficha do cliente abre o mesmo formulário
 * com a pessoa preenchida e a empresa travada. Análise: docs/analises/fase4-empresa-antes-do-perfil.md.
 */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const tokenAdmin = randomBytes(32).toString("hex");
const tokenFicha = randomBytes(32).toString("hex");
const PRAZO = new Date("2035-01-05T00:00:00.000Z");
const clienteIds: string[] = [];
let empresa = "";
let tarefaDaEmpresa = "";
let tarefaDeOutra = "";
let clienteId = "";
let pessoaId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  const [alfa, beta] = await Promise.all([
    db.cliente.create({ data: { razaoSocial: nome("Indústria Alfa"), segmento: "Teste", origemContato: "Teste" } }),
    db.cliente.create({ data: { razaoSocial: nome("Metalúrgica Beta"), segmento: "Teste", origemContato: "Teste" } }),
  ]);
  clienteIds.push(alfa.id, beta.id);
  clienteId = alfa.id;
  empresa = alfa.razaoSocial;
  const [projetoAlfa, projetoBeta] = await Promise.all([
    db.projeto.create({ data: { clienteId: alfa.id, nome: nome("Gestão Alfa"), status: "EM_ANDAMENTO" } }),
    db.projeto.create({ data: { clienteId: beta.id, nome: nome("Gestão Beta"), status: "EM_ANDAMENTO" } }),
  ]);
  tarefaDaEmpresa = (await db.tarefa.create({ data: { projetoId: projetoAlfa.id, nome: nome("Inventário da Alfa"), prazo: PRAZO } })).nome;
  tarefaDeOutra = (await db.tarefa.create({ data: { projetoId: projetoBeta.id, nome: nome("Inventário da Beta"), prazo: PRAZO } })).nome;
  pessoaId = (await db.pessoaEnvolvida.create({ data: { clienteId: alfa.id, nome: nome("Paula Pessoa"), email: `paula-${sufixo}@teste.local` } })).id;
  const admin = await db.usuario.create({ data: { nome: "Admin da empresa", perfil: "ADMIN", email: `admin-${sufixo}@teste.local` } });
  // Um acesso por jornada: o link de definir senha vale uma vez.
  const adminDaFicha = await db.usuario.create({ data: { nome: "Admin da ficha", perfil: "ADMIN", email: `admin-ficha-${sufixo}@teste.local` } });
  await db.tokenAcesso.createMany({ data: [
    { usuarioId: admin.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenAdmin), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: adminDaFicha.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenFicha), expiraEm: new Date(Date.now() + 3_600_000) },
  ] });
});

test.afterAll(async () => {
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  if (clienteIds.length) await db.cliente.deleteMany({ where: { id: { in: clienteIds } } });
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

test("a empresa limita perfis e tarefas, e o externo nasce ligado ao cliente", async ({ page }) => {
  await entrar(page, tokenAdmin);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/usuarios/novo");

  // Equipe: só Administração e Colaborador interno.
  await expect(page.getByRole("radio", { name: /Colaborador interno/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Colaborador externo/ })).toHaveCount(0);

  const email = `dora-${sufixo}@teste.local`;
  await page.getByRole("textbox", { name: "Nome" }).fill("Dora Souza");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByRole("combobox", { name: "Empresa" }).selectOption({ label: empresa });

  // Empresa cliente: externo e Cliente; nenhum perfil da equipe; só as tarefas da empresa.
  await expect(page.getByRole("radio", { name: /Colaborador interno/ })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /Colaborador externo/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /^Cliente/ })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: tarefaDeOutra })).toHaveCount(0);
  await page.getByRole("checkbox", { name: tarefaDaEmpresa }).check();
  await expect(page.getByText(`Dora Souza verá 1 tarefa de ${empresa}.`)).toBeVisible();
  expect(await semRolagemLateral(page), "cadastro a 375 px").toBe(true);

  // O perfil Cliente leva à ficha do cliente; o envio fica bloqueado.
  await page.getByRole("radio", { name: /^Cliente/ }).check();
  await expect(page.getByRole("link", { name: `Abrir a ficha de ${empresa}` })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar e enviar convite" })).toBeDisabled();

  await page.getByRole("radio", { name: /Colaborador externo/ }).check();
  await page.getByRole("checkbox", { name: tarefaDaEmpresa }).check();
  await page.getByRole("button", { name: "Salvar e enviar convite" }).click();
  await expect(page).toHaveURL(/\/usuarios\?convite=/);

  const criado = await db.usuario.findUniqueOrThrow({ where: { email }, include: { pessoaEnvolvida: true, atribuicoes: true } });
  expect(criado.pessoaEnvolvida?.clienteId).toBe(clienteId);
  expect(criado.atribuicoes).toHaveLength(1);
});

test("o Criar acesso da ficha abre o formulário com a pessoa e a empresa", async ({ page }) => {
  await entrar(page, tokenFicha);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/clientes/${clienteId}`);
  await page.getByRole("link", { name: "Criar acesso", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/usuarios/novo\\?pessoa=${pessoaId}`));

  await expect(page.getByRole("textbox", { name: "Nome" })).toHaveValue(nome("Paula Pessoa"));
  await expect(page.getByRole("combobox", { name: "Empresa" })).toBeDisabled();
  await page.getByRole("button", { name: "Salvar e enviar convite" }).click();
  await expect(page).toHaveURL(/\/usuarios\?convite=/);

  const usuario = await db.usuario.findUniqueOrThrow({ where: { email: `paula-${sufixo}@teste.local` } });
  expect(usuario.pessoaEnvolvidaId).toBe(pessoaId);
  expect(usuario.perfil).toBe("ADMIN_EXTERNO");
});
