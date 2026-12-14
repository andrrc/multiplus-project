/** Fase 3: a aba "Da equipe" e os comentários da tarefa e do projeto para o colaborador interno, no celular e no desktop. */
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
let tarefaDoColegaId = "";
let tarefaDoExternoId = "";
let tarefaMinhaId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: nome("Cliente equipe"), segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const prazoVencido = new Date("2000-01-10T00:00:00Z");
  const projeto = await db.projeto.create({ data: { clienteId, nome: nome("Projeto equipe"), status: "EM_ANDAMENTO", dataPrevistaConclusao: prazoVencido } });
  const semItens = await db.projeto.create({ data: { clienteId, nome: nome("Arquivo em revisão"), dataPrevistaConclusao: prazoVencido } });
  projetoId = projeto.id;
  const usuario = (dados: { nome: string; perfil: "ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO"; email: string }) => db.usuario.create({ data: dados });
  const eu = await usuario({ nome: "Colaborador de teste", perfil: "ADMIN_INTERNO", email: `eu-${sufixo}@teste.local` });
  const colega = await usuario({ nome: "Colega de Equipe", perfil: "ADMIN_INTERNO", email: `colega-${sufixo}@teste.local` });
  const externo = await usuario({ nome: "Carlos Externo", perfil: "ADMIN_EXTERNO", email: `externo-${sufixo}@teste.local` });
  const admin = await usuario({ nome: "Talita Administradora", perfil: "ADMIN", email: `admin-${sufixo}@teste.local` });
  await db.tokenAcesso.create({ data: {
    usuarioId: eu.id, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000),
  } });
  await db.atribuicao.createMany({ data: [
    { usuarioId: eu.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
    { usuarioId: eu.id, entidadeTipo: "PROJETO", entidadeId: semItens.id },
    { usuarioId: colega.id, entidadeTipo: "PROJETO", entidadeId: projetoId },
  ] });
  const prazo = new Date("2030-01-05T00:00:00.000Z");
  tarefaMinhaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa minha"), prazo, responsavelUsuarioId: eu.id } })).id;
  tarefaDoColegaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa do colega"), prazo, responsavelUsuarioId: colega.id } })).id;
  tarefaDoExternoId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa do externo"), prazo, responsavelUsuarioId: externo.id, comprovanteExigido: true, comprovanteQuantidade: 1 } })).id;
  await db.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefaDoExternoId } });
  // O externo enviou um comprovante, que espera conferência (o banco conta os arquivos do envio).
  const pedido = await db.solicitacaoConclusao.create({
    data: { tarefaId: tarefaDoExternoId, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, statusAnterior: "EM_ANDAMENTO" },
  });
  await db.arquivoComprovante.create({
    data: { tarefaId: tarefaDoExternoId, solicitacaoId: pedido.id, chave: `comprovantes/equipe-${sufixo}.pdf`, nomeOriginal: "inventario.pdf", tipo: "application/pdf", tamanhoBytes: 2048, enviadoPorId: externo.id, enviadoPorNome: externo.nome },
  });
  // A administração já comentou na tarefa e no projeto: o interno precisa ler o comentário de outra pessoa, com o nome dela.
  await db.comentario.createMany({ data: [
    { tarefaId: tarefaDoColegaId, texto: nome("Comentário da administração na tarefa"), autorId: admin.id },
    { projetoId, texto: nome("Comentário da administração no projeto"), autorId: admin.id },
  ] });
});

test.afterAll(async () => {
  // O histórico de pedidos é imutável (inclusive pela chave estrangeira do autor): os pedidos saem antes dos usuários.
  await db.solicitacaoConclusao.deleteMany({ where: { tarefaId: tarefaDoExternoId } });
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

test("o interno vê o que é da equipe, conclui só o que é dele e comenta na tarefa e no projeto", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page);

  // Abas: "Minhas" traz só o que é dele; "Da equipe" traz tudo dos projetos dele, com o responsável de cada item.
  await page.goto("/minhas-tarefas");
  const abas = page.getByRole("navigation", { name: "Visão das tarefas" });
  await expect(abas.getByRole("link", { name: "Minhas" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: nome("Tarefa minha") })).toBeVisible();
  await expect(page.getByRole("link", { name: nome("Tarefa do colega") })).toHaveCount(0);

  await abas.getByRole("link", { name: "Da equipe" }).click();
  await expect(page).toHaveURL(/aba=equipe/);
  await expect(abas.getByRole("link", { name: "Da equipe" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: nome("Tarefa do colega") })).toBeVisible();
  await expect(page.getByRole("link", { name: nome("Tarefa do externo") })).toBeVisible();
  // Coluna Responsável: o nome e o papel de cada um; o próprio colaborador aparece como "Você".
  const tabela = page.getByRole("region", { name: "Tabela de itens da equipe" });
  await expect(tabela.getByText("Colega de Equipe", { exact: true })).toBeVisible();
  await expect(tabela.getByText("Carlos Externo", { exact: true })).toBeVisible();
  await expect(tabela.getByText("Colaborador externo", { exact: true })).toBeVisible();
  await expect(tabela.getByText("Você", { exact: true })).toBeVisible();
  expect(await semRolagemLateral(page), "aba Da equipe a 375 px").toBe(true);

  // "Conferir" só no item do externo com comprovante; "Concluir" só no item dele; nada atrasado, então sem "Cobrar".
  await expect(page.getByRole("link", { name: "Conferir" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Concluir / })).toHaveCount(1);
  await expect(page.getByRole("button", { name: `Concluir ${nome("Tarefa minha")}` })).toBeVisible();
  await expect(page.getByText("Cobrar")).toHaveCount(0);

  // O filtro por responsável mantém a aba, e "Limpar filtros" também.
  await page.getByLabel("Responsável").selectOption({ label: "Colega de Equipe" });
  await expect(page).toHaveURL(/aba=equipe/);
  await expect(page).toHaveURL(/responsavel=usuario%3A/);
  await expect(page.getByRole("link", { name: nome("Tarefa do colega") })).toBeVisible();
  await expect(page.getByRole("link", { name: nome("Tarefa do externo") })).toHaveCount(0);
  await page.getByRole("link", { name: "Limpar filtros" }).click();
  await expect(page).toHaveURL(/aba=equipe/);
  await expect(page.getByRole("link", { name: nome("Tarefa do externo") })).toBeVisible();

  // "Conferir" leva à página do item, onde a conferência já existe.
  await page.getByRole("link", { name: "Conferir" }).click();
  await expect(page).toHaveURL(new RegExp(`/minhas-tarefas/${tarefaDoExternoId}`));

  // Comentário da tarefa: lê o da administração (com o nome dela) e escreve o dele.
  await page.goto(`/minhas-tarefas/${tarefaDoColegaId}`);
  const comentarioDaAdministracao = page.locator("#linha-do-tempo").getByRole("listitem")
    .filter({ hasText: nome("Comentário da administração na tarefa") });
  await expect(comentarioDaAdministracao).toBeVisible();
  await expect(comentarioDaAdministracao.getByText("Talita Administradora", { exact: true })).toBeVisible();
  const resposta = nome("Resposta do interno na tarefa");
  await page.locator('textarea[name="texto"]:visible').first().fill(resposta);
  await page.getByRole("button", { name: "Publicar", exact: true }).first().click();
  await expect(page.getByText(resposta)).toBeVisible();
  expect(await semRolagemLateral(page), "tarefa a 375 px").toBe(true);

  // Comentário do projeto, na página do projeto do interno.
  await page.goto(`/meus-projetos/${projetoId}`);
  const filtrosProjeto = page.getByRole("navigation", { name: "Filtrar tarefas" });
  const lateral = page.getByRole("complementary").filter({ has: page.getByRole("heading", { name: "Quem acessa este projeto" }) });
  await expect(lateral.getByText("Colaborador de teste (Você)", { exact: true })).toBeVisible();
  await expect(lateral.getByText("Colaborador externo · 1 tarefa", { exact: true })).toBeVisible();
  await expect(filtrosProjeto.getByRole("link", { name: /^Abertas/ })).toHaveAttribute("aria-current", "page");
  const minhaLinha = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: nome("Tarefa minha"), exact: true }) });
  await expect(minhaLinha.getByText("Você", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo do projeto" })).toContainText("1 envio para conferir");
  await expect(page.getByRole("region", { name: "Resumo do projeto" }).getByText("Nada atrasado", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: nome("Cliente equipe") })).toHaveAttribute("href", `/meus-clientes/${clienteId}`);
  await filtrosProjeto.getByRole("link", { name: /^Concluídas/ }).click();
  await expect(page.getByText("Nenhuma tarefa nesta seleção.")).toBeVisible();
  await filtrosProjeto.getByRole("link", { name: /^Todas/ }).click();
  await expect(minhaLinha).toBeVisible();
  await expect(page.getByText(nome("Comentário da administração no projeto"))).toBeVisible();
  const respostaProjeto = nome("Resposta do interno no projeto");
  await page.locator('textarea[name="texto"]:visible').first().fill(respostaProjeto);
  await page.getByRole("button", { name: "Publicar", exact: true }).first().click();
  await expect(page.getByText(respostaProjeto)).toBeVisible();
  expect(await semRolagemLateral(page), "projeto a 375 px").toBe(true);

  // Desktop: a aba da equipe também cabe, e a tarefa dele continua só na aba "Minhas".
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/minhas-tarefas?aba=equipe");
  await expect(page.getByRole("link", { name: nome("Tarefa minha") })).toBeVisible();
  expect(await semRolagemLateral(page), "aba Da equipe a 1280 px").toBe(true);
  expect(tarefaMinhaId).not.toBe("");

  // PDF do colaborador: o botão leva a aba e os filtros, e os três arquivos saem de verdade (a sessão é a do navegador).
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", /\/api\/exportacao-pdf\/minhas-tarefas\?.*aba=equipe/);
  for (const rota of [
    "/api/exportacao-pdf/minhas-tarefas?aba=equipe",
    "/api/exportacao-pdf/minhas-tarefas",
    "/api/exportacao-pdf/meus-projetos",
    `/api/exportacao-pdf/meu-projeto?id=${projetoId}`,
    "/api/exportacao-pdf/minha-agenda?mes=2030-01&tipo=meus",
  ]) {
    const resposta = await page.request.get(rota);
    expect(resposta.status(), rota).toBe(200);
    expect(resposta.headers()["content-type"], rota).toBe("application/pdf");
    expect((await resposta.body()).subarray(0, 4).toString(), rota).toBe("%PDF");
  }
  // As listas da administração seguem negadas ao colaborador.
  expect((await page.request.get("/api/exportacao-pdf/tarefas")).status()).toBe(403);
  await page.goto("/meus-projetos");
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", /\/api\/exportacao-pdf\/meus-projetos/);
  await page.getByRole("button", { name: /^Com atraso\s*2$/ }).click();
  await page.getByRole("combobox", { name: "Ordenar" }).selectOption("minhas");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([nome("Projeto equipe"), nome("Arquivo em revisão")]);
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", /situacao=atraso&ordem=minhas/);
  await page.goto(`/meus-projetos/${projetoId}`);
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", `/api/exportacao-pdf/meu-projeto?id=${projetoId}`);
  expect(await semRolagemLateral(page), "projeto com o botão a 1280 px").toBe(true);
  await lateral.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(lateral.getByText("Este documento também poderá aparecer no portal do cliente.")).toBeVisible();
  await lateral.getByLabel("Nome do documento").fill(nome("Licença operacional"));
  await lateral.getByLabel("Link do Google Drive").fill("https://drive.google.com/file/d/licenca-operacional");
  await lateral.getByRole("button", { name: "Salvar", exact: true }).click();
  const licenca = lateral.getByRole("link", { name: /Licença operacional/ });
  await expect(licenca).toBeVisible();
  await page.reload();
  await expect(licenca).toHaveAttribute("href", "https://drive.google.com/file/d/licenca-operacional");

  // Agenda: o painel do dia mostra quem responde por cada item ("Você" e o nome do colega, que ele não lê em usuarios),
  // e o "Só os meus" deixa só o que é dele; o PDF leva os filtros.
  await page.goto("/minha-agenda?mes=2030-01&dia=5");
  const painelDoDia = page.locator("li").filter({ has: page.getByRole("link", { name: nome("Tarefa do colega") }) });
  await expect(painelDoDia.getByText("Colega de Equipe")).toBeVisible();
  await expect(page.locator("li").filter({ has: page.getByRole("link", { name: nome("Tarefa minha") }) }).getByText("Você", { exact: true })).toBeVisible();
  await page.getByRole("group", { name: "Tipo" }).getByRole("button", { name: "Só os meus" }).click();
  await expect(page).toHaveURL(/tipo=meus/);
  await expect(page.getByRole("link", { name: nome("Tarefa do colega") })).toHaveCount(0);
  await expect(page.getByRole("link", { name: nome("Tarefa minha") }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", /\/api\/exportacao-pdf\/minha-agenda\?.*tipo=meus/);
  expect(await semRolagemLateral(page), "agenda a 1280 px").toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/minha-agenda?mes=2030-01");
  await expect(page.getByRole("group", { name: "Tipo" })).toBeVisible();
  expect(await semRolagemLateral(page), "agenda a 375 px").toBe(true);
});
