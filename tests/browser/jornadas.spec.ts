/** RF-014/RF-030/RF-031 e listagem de subtarefas: jornadas reais de navegador. */
import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(8).toString("hex");
const email = `browser-${sufixo}@teste.local`;
const senha = "SenhaForte123!";
const token = randomBytes(32).toString("hex");
let usuarioId: string | undefined;
let clienteId: string | undefined;

test.beforeAll(async () => {
  const usuario = await db.usuario.create({ data: { nome: "Admin de teste", email, perfil: "ADMIN" } });
  usuarioId = usuario.id;
  await db.tokenAcesso.create({ data: {
    usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"),
    expiraEm: new Date(Date.now() + 3_600_000),
  } });
  const cliente = await db.cliente.create({ data: { razaoSocial: `Cliente teste ${sufixo}`, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: "Projeto teste" } });
  const tarefa = await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa teste" } });
  await db.subtarefa.create({ data: { tarefaId: tarefa.id, titulo: "Subtarefa teste do navegador" } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Prazo de exemplo", prazo: new Date("2026-11-10T00:00:00.000Z") } });
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  if (usuarioId) await db.usuario.delete({ where: { id: usuarioId } });
  await db.$disconnect();
});

test("CSP entrega nonce diferente por requisição e permite hidratação", async ({ page }) => {
  const erros: string[] = [];
  page.on("console", (mensagem) => {
    if (mensagem.type() === "error" && /content security policy/i.test(mensagem.text())) erros.push(mensagem.text());
  });
  const primeira = await page.goto("/login");
  const politica = primeira?.headers()["content-security-policy"] ?? "";
  expect(politica).toMatch(/script-src[^;]*'nonce-[^']+'/);
  expect(politica.match(/script-src[^;]*/)?.[0]).not.toContain("'unsafe-inline'");
  const segunda = await page.reload();
  expect(segunda?.headers()["content-security-policy"]).not.toBe(politica);
  await expect(page.getByLabel("E-mail")).toBeVisible();
  expect(erros).toEqual([]);
});

test("convite, login e lista responsiva exibem a tabela sem rolagem lateral", async ({ page }) => {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sair" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("SenhaErrada123!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1024, height: 800 });
  // Depois do login a administradora cai no Painel; a lista de subtarefas é aberta pelo menu.
  await page.goto("/subtarefas");
  const tabela = page.getByRole("region", { name: "Tabela de subtarefas" });
  const aviso = page.getByText("Deslize para ver as demais colunas");
  await expect(aviso).toHaveCount(0);
  await expect.poll(() => tabela.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(tabela.getByRole("columnheader", { name: "Status" })).toBeVisible();
  await expect(aviso).toHaveCount(0);

  for (const [rota, rotulo] of [["/projetos", "Tabela de projetos"], ["/tarefas", "Tabela de tarefas"]] as const) {
    await page.goto(rota);
    const lista = page.getByRole("region", { name: rotulo });
    await expect(lista).toBeVisible();
    await expect.poll(() => lista.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(lista.getByRole("columnheader", { name: "Status" }).or(lista.getByRole("columnheader", { name: "Situação" }))).toBeVisible();
  }
  // Tarefas: busca de texto e ordenação pelo cabeçalho.
  await page.goto("/tarefas");
  await aguardarHidratacao(page.getByRole("searchbox", { name: "Buscar na lista" }));
  await page.getByRole("searchbox", { name: "Buscar na lista" }).fill("Tarefa teste");
  await expect(page).toHaveURL(/busca=Tarefa\+teste/);
  const tabelaTarefas = page.getByRole("region", { name: "Tabela de tarefas" });
  await expect(tabelaTarefas.getByRole("link", { name: "Tarefa teste", exact: true })).toBeVisible();
  await expect(tabelaTarefas.getByRole("link", { name: "Prazo de exemplo", exact: true })).toHaveCount(0);
  await tabelaTarefas.getByRole("columnheader", { name: /Prazo/ }).getByRole("link").click();
  await expect(page).toHaveURL(/ordem=prazo/);
  await page.goto("/clientes");
  const clientes = page.getByRole("region", { name: "Tabela de clientes" });
  await expect(clientes).toBeVisible();
  await expect.poll(() => clientes.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(clientes.getByRole("columnheader", { name: "Cidade" })).toBeVisible();
  await expect(clientes.getByRole("columnheader", { name: "Pendências" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Com pendências/ })).toBeVisible();
  await page.getByRole("button", { name: /^Cadastro incompleto/ }).click();
  await expect(page).toHaveURL(/situacao=incompleto/);
  await expect(page.getByRole("button", { name: /^Cadastro incompleto/ })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/clientes");

  // Ficha do cliente: abre pela linha da lista, mostra o resumo e os projetos e cabe nos dois tamanhos.
  await clientes.getByRole("link", { name: `Cliente teste ${sufixo}` }).click();
  await expect(page.getByRole("heading", { name: `Cliente teste ${sufixo}`, level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo do cliente" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Projeto teste", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("region", { name: "Resumo do cliente" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1024, height: 800 });

  // Avisos e agenda: filtros presentes, e a agenda alterna entre o calendário e a lista.
  await page.goto("/notificacoes");
  await expect(page.getByRole("heading", { name: "Avisos", level: 1 })).toBeVisible();
  await expect(page.getByRole("group", { name: "Lidos" })).toBeVisible();
  await page.goto("/agenda?mes=2026-11");
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  await expect(page.getByRole("group", { name: "Visualização" })).toBeVisible();
  // Filtro por responsável e exportação em PDF do mês, que levam os filtros em uso.
  await expect(page.getByRole("combobox", { name: "Responsável" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", /\/api\/exportacao-pdf\/agenda\?mes=2026-11/);
  await page.getByRole("link", { name: "Lista", exact: true }).click();
  await expect(page).toHaveURL(/visao=lista/);
  await expect(page.getByRole("link", { name: "Prazo de exemplo" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  // Painel e Configurações: o painel abre pela tela inicial e as configurações têm abas.
  await page.goto("/painel");
  await expect(page.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Indicadores" })).toBeVisible();
  await page.goto("/configuracoes");
  await expect(page.getByRole("heading", { name: "Configurações", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Semáforo de prazos" })).toBeVisible();
  await page.getByRole("link", { name: "Notificações por perfil" }).click();
  await expect(page.getByRole("heading", { name: "Notificações por perfil", level: 2 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  // Usuários: a lista cabe na largura e o formulário mostra o rodapé com o envio do convite.
  await page.goto("/usuarios");
  const usuarios = page.getByRole("region", { name: "Usuários e acessos" });
  await expect(usuarios).toBeVisible();
  await expect(usuarios.getByRole("columnheader", { name: "Situação" })).toBeVisible();
  await expect(usuarios.getByRole("columnheader", { name: "Último acesso" })).toBeVisible();
  await expect.poll(() => usuarios.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.goto("/usuarios/novo");
  await expect(page.getByRole("heading", { name: "Novo usuário", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salvar e enviar convite" })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("button", { name: "Salvar e enviar convite" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1024, height: 800 });

  // Lista de projetos: exportação em PDF, filtro por cliente e busca geral da barra superior.
  await page.goto("/projetos");
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", "/api/exportacao-pdf/projetos");
  await expect(page.getByRole("combobox", { name: "Cliente" })).toBeVisible();
  await aguardarHidratacao(page.getByRole("searchbox", { name: "Buscar no sistema" }));
  await page.getByRole("searchbox", { name: "Buscar no sistema" }).fill("Projeto teste");
  await page.getByRole("searchbox", { name: "Buscar no sistema" }).press("Enter");
  await expect(page).toHaveURL(/\/busca\?q=Projeto\+teste/);
  await expect(page.getByRole("link", { name: /Projeto teste/ }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.goto("/projetos");
  await page.getByRole("link", { name: "Projeto teste", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Projeto teste", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo do projeto" })).toBeVisible();
  // Quem acessa o projeto e exportação do projeto em PDF.
  await expect(page.getByText("Quem acessa este projeto", { exact: true })).toBeVisible();
  // Exportar, duplicar e desativar ficam no menu "Mais ações" (protótipo 04-projeto).
  await page.getByRole("button", { name: "Mais ações" }).click();
  await expect(page.getByRole("menuitem", { name: "Exportar PDF do projeto" })).toHaveAttribute("href", /\/api\/exportacao-pdf\/projeto\?id=/);
  await expect(page.getByRole("menuitem", { name: "Duplicar projeto" })).toHaveAttribute("href", /\/projetos\/.+\/duplicar$/);
  // Desativar pede confirmação: cancelar fecha a janela sem alterar o projeto.
  await page.getByRole("menuitem", { name: "Desativar projeto" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: /Desativar o projeto/ })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: "Tarefa teste", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tarefa teste", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo da tarefa" })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("region", { name: "Resumo da tarefa" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1024, height: 800 });

  await page.goto("/subtarefas");
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole("link", { name: "Abrir subtarefa Subtarefa teste do navegador" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.goto("/agenda?mes=2026-11");
  await expect(page.getByRole("link", { name: "Prazo de exemplo" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.goto("/meu-perfil");
  await expect(page.getByLabel("Telefone", { exact: true })).toHaveAccessibleDescription(/Use um número de trabalho/);
  // O formulário de senha fica sempre à vista; o botão só habilita com os requisitos atendidos.
  await page.getByLabel("Senha atual").fill(senha);
  await page.locator('input[name="senhaNova"]').fill("OutraSenha123!");
  await page.getByLabel("Confirmar nova senha").fill("OutraSenha123!");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByRole("button", { name: "Alterar senha", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("OutraSenha123!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();
});
