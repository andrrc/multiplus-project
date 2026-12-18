/** Telas do colaborador interno (minhas tarefas, meus projetos, clientes): abrem e cabem no celular. */
import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const email = `colab-${sufixo}@teste.local`;
const senha = "SenhaForte123!";
const token = randomBytes(32).toString("hex");
const nomeCliente = `Cliente colaborador ${sufixo}`;
let clienteId: string | undefined;
let usuarioId: string | undefined;
let projetoId: string | undefined;
let tarefaId: string | undefined;
let externoId: string | undefined;
let clienteUsuarioId: string | undefined;
const emailCliente = `cliente-${sufixo}@teste.local`;
const tokenCliente = randomBytes(32).toString("hex");
const emailExterno = `externo-${sufixo}@teste.local`;
const tokenExterno = randomBytes(32).toString("hex");

test.beforeAll(async () => {
  const usuario = await db.usuario.create({ data: { nome: "Colaborador de teste", email, perfil: "ADMIN_INTERNO" } });
  usuarioId = usuario.id;
  await db.tokenAcesso.create({ data: {
    usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"),
    expiraEm: new Date(Date.now() + 3_600_000),
  } });
  const cliente = await db.cliente.create({ data: { razaoSocial: nomeCliente, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Projeto colaborador ${sufixo}`, status: "EM_ANDAMENTO", dataPrevistaConclusao: new Date("2030-01-10T00:00:00.000Z") } });
  projetoId = projeto.id;
  await db.atribuicao.create({ data: { usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
  const tarefa = await db.tarefa.create({ data: { projetoId, nome: `Tarefa colaborador ${sufixo}`, prazo: new Date("2030-01-05T00:00:00.000Z"), responsavelUsuarioId: usuarioId } });
  tarefaId = tarefa.id;
  await db.subtarefa.create({ data: { tarefaId, titulo: "Subtarefa do colaborador", atribuidoAUsuarioId: usuarioId } });
  // Colaborador externo: recebe a tarefa por atribuição.
  const externo = await db.usuario.create({ data: { nome: "Carlos de Teste", email: emailExterno, perfil: "ADMIN_EXTERNO" } });
  externoId = externo.id;
  await db.tokenAcesso.create({ data: {
    usuarioId: externoId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(tokenExterno).digest("hex"),
    expiraEm: new Date(Date.now() + 3_600_000),
  } });
  await db.atribuicao.create({ data: { usuarioId: externoId, entidadeTipo: "TAREFA", entidadeId: tarefaId } });
  await db.notificacao.create({ data: {
    usuarioId: externoId, evento: "ATRIBUICAO_RECEBIDA", titulo: "Tarefa atribuída",
    mensagem: "Você recebeu uma tarefa de teste.", url: `/minhas-tarefas/${tarefaId}`, alvoTipo: "TAREFA", alvoId: tarefaId,
  } });
  // Cliente do portal: vinculado ao cadastro do cliente.
  const clienteUsuario = await db.usuario.create({ data: { nome: "Marcos de Teste", email: emailCliente, perfil: "CLIENTE", clienteId } });
  clienteUsuarioId = clienteUsuario.id;
  await db.tokenAcesso.create({ data: {
    usuarioId: clienteUsuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(tokenCliente).digest("hex"),
    expiraEm: new Date(Date.now() + 3_600_000),
  } });
});

test.afterAll(async () => {
  // Os usuários saem primeiro: o do cliente é apagado junto com o cadastro, e a ordem evita apagar duas vezes.
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.$disconnect();
});

const semRolagemLateral = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("colaborador interno abre as telas e elas cabem no celular", async ({ page }) => {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  // A tela inicial do colaborador interno é o painel, com a saudação do dia.
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Colaborador$/, level: 1 })).toBeVisible();

  const telas: Array<[string, string | RegExp]> = [
    ["/painel", /^(Bom dia|Boa tarde|Boa noite), Colaborador$/],
    ["/minhas-tarefas", "Minhas tarefas"],
    ["/meus-projetos", "Meus projetos"],
    [`/meus-projetos/${projetoId}`, `Projeto colaborador ${sufixo}`],
    [`/minhas-tarefas/${tarefaId}`, `Tarefa colaborador ${sufixo}`],
    ["/meus-clientes", "Clientes"],
    ["/minha-agenda", "Agenda"],
    [`/busca?q=${encodeURIComponent(`Projeto colaborador ${sufixo}`)}`, "Busca"],
    [`/meus-clientes/${clienteId}`, nomeCliente],
    ["/meu-perfil", "Meu perfil"],
  ];
  for (const [rota, titulo] of telas) {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto(rota);
    for (const largura of [1024, 375]) {
      await page.setViewportSize({ width: largura, height: 800 });
      await expect(page.getByRole("heading", { name: titulo, level: 1 })).toBeVisible();
      expect(await semRolagemLateral(page), `${rota} a ${largura} px`).toBe(true);
    }
  }

  await expect(page.getByLabel("Telefone", { exact: true })).toHaveAccessibleDescription(/Use um número de trabalho/);
  const perfil = page.locator("main").filter({ has: page.getByRole("heading", { name: "Meu perfil" }) });
  await expect(perfil.getByText("· Múltiplus Ambiental", { exact: true })).toBeVisible();
  await expect(perfil.getByText("CT", { exact: true })).toHaveCSS("font-size", "18px");
  const atribuicao = perfil.getByRole("listitem").filter({ hasText: nomeCliente });
  const nome = perfil.getByLabel(/^Nome/);
  const telefone = perfil.getByLabel("Telefone", { exact: true });
  const tituloSenha = perfil.getByRole("heading", { name: "Senha", exact: true });
  const ajudaSenha = perfil.getByText("Para trocar, informe a senha atual.");
  for (const largura of [375, 900, 901, 1280]) {
    await page.setViewportSize({ width: largura, height: 800 });
    const estreita = largura <= 900;
    await expect(atribuicao).toHaveCSS("flex-direction", estreita ? "column" : "row");
    const topo = (elemento: typeof nome) => elemento.evaluate(el => el.getBoundingClientRect().top);
    expect(await topo(telefone) > await topo(nome)).toBe(estreita);
    const fimDoTitulo = await tituloSenha.evaluate(el => el.getBoundingClientRect().bottom);
    expect(await topo(ajudaSenha) >= fimDoTitulo).toBe(estreita);
    expect(await semRolagemLateral(page)).toBe(true);
  }
  await page.setViewportSize({ width: 1024, height: 800 });
  // Meus projetos e Clientes: abas, busca e filtros, sobre o que o colaborador já alcança.
  await page.goto("/meus-projetos");
  await expect(page.getByRole("group", { name: "Situação dos projetos" })).toBeVisible();
  await expect(page.getByRole("link", { name: `Projeto colaborador ${sufixo}` })).toBeVisible();
  const buscaDeProjetos = page.getByRole("searchbox", { name: "Buscar projetos" });
  await aguardarHidratacao(buscaDeProjetos);
  await buscaDeProjetos.fill("sem-resultado-xyz");
  await expect(page.getByText("Nenhum projeto nesta seleção.")).toBeVisible();
  await page.goto("/meus-clientes");
  const buscaDeClientes = page.getByRole("searchbox", { name: "Buscar clientes" });
  await aguardarHidratacao(buscaDeClientes);
  await buscaDeClientes.fill(nomeCliente);
  await expect(page.getByRole("link", { name: nomeCliente })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Projetos comigo" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Com atraso/ })).toBeVisible();
  await page.goto("/minhas-tarefas");
  await expect(page.getByRole("button", { name: /^Aguardando outras pessoas/ })).toBeVisible();
  await page.goto("/painel");
  await expect(page.getByRole("link", { name: /Aguardando outras pessoas/ })).toBeVisible();

  // A lista de tarefas tem os filtros de situação e abre a tarefa pela linha.
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/minhas-tarefas");
  await expect(page.getByRole("group", { name: "Situação do prazo" })).toBeVisible();
  // Tarefas e subtarefas juntas, com o filtro de tipo (lista de seleção) na URL; as abas trazem a contagem.
  await expect(page.getByRole("navigation", { name: "Visão das tarefas" }).getByRole("link", { name: /^Minhas\s*\d+$/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Ação" })).toHaveCount(0);
  const tipoDeTarefa = page.getByRole("combobox", { name: /^Tipo/ });
  await aguardarHidratacao(tipoDeTarefa);
  await tipoDeTarefa.selectOption("subtarefas");
  await expect(page).toHaveURL(/tipo=subtarefas/);
  await aguardarHidratacao(tipoDeTarefa);
  await tipoDeTarefa.selectOption("tarefas");
  await expect(page).toHaveURL(/tipo=tarefas/);
  await page.goto("/minhas-tarefas");
  await page.getByRole("link", { name: `Tarefa colaborador ${sufixo}` }).click();
  await expect(page.getByRole("region", { name: "Resumo da tarefa" })).toBeVisible();
});

test("colaborador externo vê a tela própria de tarefas e ela cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/definir-senha?token=${tokenExterno}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Carlos", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Para fazer" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(`Tarefa colaborador ${sufixo}`) })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  const barra = page.getByRole("navigation", { name: "Menu do colaborador externo" });
  await expect(barra).toBeVisible();
  await expect(barra).toHaveCSS("position", "fixed");
  await expect(barra.getByRole("link")).toHaveCount(4);
  await expect(barra.getByRole("link", { name: "Tarefas", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Abrir menu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  const avisos = barra.getByRole("link", { name: /Avisos/ });
  await expect(avisos.getByLabel("1 aviso não lido")).toBeVisible();
  await avisos.click();
  await expect(page.getByRole("heading", { name: "Avisos", level: 1 })).toBeVisible();
  await expect(avisos).toHaveAttribute("aria-current", "page");
  await barra.getByRole("link", { name: "Instruções", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Instruções de uso", level: 1 })).toBeVisible();
  await expect(barra.getByRole("link", { name: "Instruções", exact: true })).toHaveAttribute("aria-current", "page");
  await barra.getByRole("link", { name: "Tarefas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Olá, Carlos", level: 1 })).toBeVisible();
  // Abrir a tarefa continua levando ao detalhe de sempre.
  await page.getByRole("link", { name: new RegExp(`Tarefa colaborador ${sufixo}`) }).click();
  await expect(page.getByRole("heading", { name: `Tarefa colaborador ${sufixo}`, level: 1 })).toBeVisible();
  await expect(barra.getByRole("link", { name: "Tarefas", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("group", { name: "Prazo e envio" })).toContainText("Prazo 05/01/2030");
  // O externo não tem projetos, clientes nem agenda: a URL direta é negada e ele volta às tarefas.
  for (const rota of ["/meus-projetos", "/meus-clientes", "/minha-agenda", "/busca"]) {
    await page.goto(rota);
    await expect(page).toHaveURL(/\/minhas-tarefas/);
  }
  const subtarefaDoExterno = await db.subtarefa.create({ data: {
    tarefaId: tarefaId!, titulo: "Fotos atribuídas no perfil", atribuidoAUsuarioId: externoId!,
  } });
  const dadosDaSerie = {
    projetoId: projetoId!, nome: "Inspeção mensal do perfil", periodicidade: "MENSAL" as const,
    serieId: `serie-perfil-${sufixo}`, responsavelUsuarioId: externoId!,
  };
  const primeiraOcorrencia = await db.tarefa.create({ data: { ...dadosDaSerie, prazo: new Date("2030-01-10") } });
  await db.tarefa.create({ data: { ...dadosDaSerie, prazo: new Date("2030-02-10") } });

  // O perfil reúne os itens em aberto e abre a primeira ocorrência de cada série ou a subtarefa em foco.
  await barra.getByRole("link", { name: "Perfil", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Meu perfil", level: 1 })).toBeVisible();
  await expect(barra.getByRole("link", { name: "Perfil", exact: true })).toHaveAttribute("aria-current", "page");
  const itensAtribuidos = page.locator("section").filter({ has: page.getByRole("heading", { name: "Itens atribuídos a você", level: 2 }) });
  await expect(itensAtribuidos.getByRole("link", { name: "Ver contatos" })).toHaveAttribute("href", "/instrucoes#contatos");
  await expect(itensAtribuidos.getByRole("link", { name: /^Tarefa colaborador / })).toContainText("Avulsa");
  const serie = itensAtribuidos.getByRole("link", { name: /Inspeção mensal do perfil/ });
  await expect(serie).toHaveCount(1);
  await expect(serie).toHaveAttribute("href", `/minhas-tarefas/${primeiraOcorrencia.id}`);
  const frequencia = serie.getByText("Todo mês", { exact: true });
  expect((await frequencia.boundingBox())!.y).toBeGreaterThan((await serie.getByText("Inspeção mensal do perfil").boundingBox())!.y);
  await itensAtribuidos.getByRole("link", { name: /Fotos atribuídas no perfil/ }).click();
  await expect(page).toHaveURL(new RegExp(`subtarefa=${subtarefaDoExterno.id}#subtarefa-${subtarefaDoExterno.id}$`));
  await expect(page.getByRole("heading", { name: "Fotos atribuídas no perfil", level: 1 })).toBeVisible();
  await barra.getByRole("link", { name: "Perfil", exact: true }).click();
  await expect(page.getByRole("button", { name: "Alterar senha", exact: true })).toBeDisabled();
  const salvarDados = page.getByRole("button", { name: "Salvar alterações" });
  await aguardarHidratacao(salvarDados);
  await expect(salvarDados).toBeDisabled();
  await page.getByLabel(/^Nome/).fill("Carlos de Teste Silva");
  await expect(salvarDados).toBeEnabled();
  await page.getByLabel(/^Nome/).fill("Carlos de Teste");
  await expect(salvarDados).toBeDisabled();

  const telefone = page.getByLabel("Telefone", { exact: true });
  await expect(page.getByText(/Use um número de trabalho/)).toHaveCount(0);
  await telefone.fill("1187654321");
  await salvarDados.click();
  await expect(page.getByRole("alert").filter({ hasText: "O celular deve ter DDD e 9 dígitos." })).toBeVisible();

  await telefone.fill("+55 11 98765-4321");
  await expect(telefone).toHaveValue("(11) 98765-4321");
  await salvarDados.click();
  await expect(page.getByText("Dados atualizados.", { exact: true })).toBeVisible();
  await expect(salvarDados).toBeDisabled();
  await page.reload();
  await expect(telefone).toHaveValue("(11) 98765-4321");

  await aguardarHidratacao(salvarDados);
  await telefone.clear();
  await salvarDados.click();
  await expect(page.getByText("Dados atualizados.", { exact: true })).toBeVisible();
  await expect(salvarDados).toBeDisabled();
  await page.reload();
  await expect(telefone).toHaveValue("");
  await page.getByLabel("Senha atual").fill(senha);
  await page.locator('input[name="senhaNova"]').fill("NovaSenha123");
  await page.getByLabel("Confirmar nova senha").fill("NovaSenha123");
  await expect(page.getByRole("button", { name: "Alterar senha", exact: true })).toBeEnabled();
  await page.getByLabel("Confirmar nova senha").fill("Diferente123");
  await expect(page.getByRole("button", { name: "Alterar senha", exact: true })).toBeDisabled();
  const canais = page.getByRole("table", { name: "Avisos que você recebe" });
  await expect(canais.getByRole("row", { name: /^Resultado do pedido de conclusão/ })).toBeVisible();
  await expect(canais.getByRole("row", { name: /^Cobrança/ })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  await page.setViewportSize({ width: 820, height: 812 });
  expect((await telefone.boundingBox())!.y).toBeGreaterThan((await page.getByLabel(/^Nome/).boundingBox())!.y);
  expect(await semRolagemLateral(page)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  expect((await page.locator("#avisos").boundingBox())!.width).toBe(760);
  await expect(barra).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Menu principal" })).toBeVisible();

  await page.getByLabel("Confirmar nova senha").fill("NovaSenha123");
  await page.getByRole("button", { name: "Alterar senha", exact: true }).click();
  await expect(page).toHaveURL(/\/login\?motivo=senha-alterada$/);
  await expect(page.getByText("Senha alterada. Entre com a nova senha.", { exact: true })).toBeVisible();
});

test("cliente abre o painel do portal e ele cabe no celular", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/definir-senha?token=${tokenCliente}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Marcos", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: `Projeto colaborador ${sufixo}` })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  // Detalhe do projeto: resumo, tarefas e documentos, sem rolagem lateral.
  await page.getByRole("link", { name: `Projeto colaborador ${sufixo}` }).click();
  await expect(page.getByRole("heading", { name: `Projeto colaborador ${sufixo}`, level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo do projeto" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `Tarefa colaborador ${sufixo}`, level: 3 })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  // Perfil do cliente: "O que você acessa" mostra o painel da empresa e a pasta do Drive (Fase 5.2),
  // sem a lista de atribuições, que é só dos colaboradores.
  await page.goto("/meu-perfil");
  await expect(page.getByRole("heading", { name: "Meu perfil", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "O que você acessa", level: 2 })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Painel da empresa" })).toHaveAttribute("href", "/portal");
  await expect(page.getByText("Ainda não cadastrada pela Múltiplus.")).toBeVisible();
  await expect(page.getByText("Você ainda não tem nada atribuído.", { exact: false })).toHaveCount(0);
  expect(await semRolagemLateral(page)).toBe(true);
});
