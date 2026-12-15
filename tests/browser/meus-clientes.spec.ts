import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { entrarComSenha, gerarCpf, semRolagemLateral, SENHA_TESTE } from "./apoio/sessao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(5).toString("hex");
const email = `clientes-${sufixo}@teste.local`;
const emailParcial = `clientes-parcial-${sufixo}@teste.local`;
const nomeSp = `Alfa Comércio ${sufixo}`;
const nomeMg = `Alfa Serviços ${sufixo}`;
const nomeSemUf = `Alfa Consultoria ${sufixo}`;
const clientes: string[] = [];
let clienteSpId: string;

test.beforeAll(async () => {
  const senhaHash = await bcrypt.hash(SENHA_TESTE, 4);
  const usuario = await db.usuario.create({ data: { nome: "Colaborador de Clientes", perfil: "ADMIN_INTERNO", email, senhaHash } });
  const parcial = await db.usuario.create({ data: { nome: "Acesso por item", perfil: "ADMIN_INTERNO", email: emailParcial, senhaHash } });
  const dados = { municipio: "Bom Jesus", segmento: "Indústria", origemContato: "Indicação" };
  const sp = await db.cliente.create({ data: { ...dados, razaoSocial: nomeSp, estado: "SP", cnpj: "33444555000103" } });
  clienteSpId = sp.id;
  clientes.push(sp.id);
  const mg = await db.cliente.create({ data: { ...dados, razaoSocial: nomeMg, estado: "MG", tipo: "PESSOA_FISICA", cpf: gerarCpf() } });
  clientes.push(mg.id);
  const semUf = await db.cliente.create({ data: { ...dados, razaoSocial: nomeSemUf } });
  clientes.push(semUf.id);
  const projetos = await db.projeto.createManyAndReturn({ data: clientes.map((clienteId) => ({ clienteId, nome: "Licenciamento" })) });
  await db.atribuicao.createMany({ data: projetos.map((projeto) => ({
    usuarioId: usuario.id, entidadeTipo: "PROJETO", entidadeId: projeto.id,
  })) });
  const projetoSp = projetos.find((projeto) => projeto.clienteId === sp.id)!;
  await db.tarefa.createMany({ data: [{
    projetoId: projetoSp.id,
    nome: "Vistoria em atraso", prazo: new Date("2020-01-01T00:00:00Z"), responsavelUsuarioId: usuario.id,
  }, {
    projetoId: projetoSp.id,
    nome: "Entrega futura", prazo: new Date("2999-01-01T00:00:00Z"), responsavelUsuarioId: parcial.id,
  }] });
  await db.pessoaEnvolvida.create({ data: { clienteId: sp.id, nome: "Lia da empresa", cargo: "Supervisora" } });
  await db.pontoContato.create({ data: {
    clienteId: sp.id, nome: "Aline do contato", email: "aline.contato@teste.local", telefone: "11999999999",
  } });
});

test.afterAll(async () => {
  await db.cliente.deleteMany({ where: { id: { in: clientes } } });
  await db.usuario.deleteMany({ where: { email: { in: [email, emailParcial] } } });
  await db.$disconnect();
});

test("Clientes separa municípios homônimos por UF e mantém os filtros ao voltar da ficha", async ({ page }) => {
  await entrarComSenha(page, email);
  await expect(page).toHaveURL(/\/painel$/);
  await page.goto("/meus-clientes?cidade=Bom+Jesus");
  await expect(page.getByRole("link", { name: nomeSp })).toBeVisible();
  await expect(page.getByRole("link", { name: nomeMg })).toBeVisible();
  await expect(page.getByRole("link", { name: nomeSemUf })).toBeVisible();
  await expect(page.getByText("CNPJ 33.444.555/0001-03")).toBeVisible();
  await expect(page.getByText(/^CPF \d/)).toBeVisible();

  await page.goto("/meus-clientes?busca=Alfa&segmento=Ind%C3%BAstria");
  const cidade = page.getByRole("combobox", { name: "Filtrar por cidade" });
  await cidade.selectOption({ label: "Bom Jesus" });
  await expect(page.getByRole("link", { name: nomeSemUf })).toBeVisible();
  await expect(page.getByRole("link", { name: nomeSp })).toHaveCount(0);
  await cidade.selectOption({ label: "Bom Jesus/MG" });
  await expect(page.getByRole("link", { name: nomeMg })).toBeVisible();
  await expect(page.getByRole("link", { name: nomeSp })).toHaveCount(0);
  await cidade.selectOption({ label: "Bom Jesus/SP" });
  await page.getByRole("button", { name: /^Com pendências minhas/ }).click();
  await expect(page).toHaveURL(/situacao=pendencias/);
  await expect(page.getByText("1 atrasada", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Com atraso/ }).click();
  await expect(page).toHaveURL(/situacao=atraso/);
  const selecao = new URL(page.url()).search;

  const coluna = page.getByRole("columnheader", { name: "Projetos comigo" });
  for (const largura of [375, 850, 900]) {
    await page.setViewportSize({ width: largura, height: 800 });
    await expect(coluna).toBeHidden();
    expect(await semRolagemLateral(page)).toBe(true);
  }
  await page.setViewportSize({ width: 901, height: 800 });
  await expect(coluna).toBeVisible();
  await page.getByRole("link", { name: nomeSp }).click();
  await expect(page.getByRole("heading", { name: nomeSp, level: 1 })).toBeVisible();
  await expect(page.getByText("CNPJ 33.444.555/0001-03")).toBeVisible();
  const resumo = page.getByRole("region", { name: "Resumo do cliente" });
  await expect(resumo.getByText("Minhas pendências")).toBeVisible();
  await expect(resumo.getByRole("link", { name: "Entrega futura" })).toHaveAttribute("href", /\/minhas-tarefas\//);
  await expect(page.getByRole("heading", { name: "Pessoas da empresa" })).toBeVisible();
  const pessoa = page.getByRole("listitem").filter({ hasText: "Lia da empresa" });
  await expect(pessoa).toContainText("Supervisora");
  await expect(pessoa).toContainText("Sem acesso");
  await expect(page.getByRole("link", { name: "aline.contato@teste.local" })).toHaveAttribute("href", "mailto:aline.contato@teste.local");
  await expect(page.getByText(/11999999999/)).toHaveCount(0);
  const grade = page.locator("main aside").filter({ hasText: "Dados da empresa" }).locator("..");
  for (const [largura, colunas] of [[375, 1], [1050, 1], [1100, 1], [1101, 2], [1440, 2]]) {
    await page.setViewportSize({ width: largura, height: 800 });
    const larguras = await grade.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" "));
    expect(larguras, `ficha a ${largura} px`).toHaveLength(colunas);
    expect(await semRolagemLateral(page)).toBe(true);
  }
  await page.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: "Clientes" }).click();
  await expect(page.getByRole("searchbox", { name: "Buscar clientes" })).toHaveValue("Alfa");
  expect(new URL(page.url()).search).toBe(selecao);
  await expect(cidade).toHaveValue("Bom Jesus/SP");
  await expect(page.getByRole("combobox", { name: "Filtrar por segmento" })).toHaveValue("Indústria");
  await expect(page.getByRole("button", { name: /^Com atraso/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: nomeSp })).toBeVisible();
  await expect(page.getByRole("link", { name: nomeMg })).toHaveCount(0);

  await page.setViewportSize({ width: 850, height: 800 });
  await page.goto("/minhas-tarefas");
  await expect(page.getByRole("columnheader", { name: "Prazo", exact: true })).toBeVisible();
});

test("o interno de uma tarefa abre a ficha sem os cartões reservados ao projeto inteiro", async ({ page }) => {
  await entrarComSenha(page, emailParcial);
  await expect(page).toHaveURL(/\/painel$/);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`/meus-clientes/${clienteSpId}`);
  await expect(page.getByRole("heading", { name: nomeSp, level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo do cliente" }).getByText("Nada atrasado")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pessoas da empresa" })).toHaveCount(0);
  await expect(page.getByText("Ponto de contato", { exact: true })).toHaveCount(0);
  expect(await semRolagemLateral(page)).toBe(true);
});
