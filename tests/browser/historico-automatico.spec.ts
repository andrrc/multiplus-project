/** Fase 4, histórico automático: o que a administração e o sistema mudam aparece na linha do tempo (comentários e histórico) da tarefa e do projeto, no celular e no desktop. */
import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const tokenAdmin = randomBytes(32).toString("hex");
const tokenInterno = randomBytes(32).toString("hex");
// O token de definição de senha é de uso único: cada jornada que entra precisa do próprio usuário.
const tokenAdminDaLinha = randomBytes(32).toString("hex");
let clienteId: string | undefined;
let projetoId = "";
let tarefaId = "";

const nome = (texto: string) => `${texto} ${sufixo}`;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: nome("Cliente histórico"), segmento: "Teste", origemContato: "Teste" } })).id;
  projetoId = (await db.projeto.create({ data: { clienteId, nome: nome("Projeto histórico"), status: "EM_ANDAMENTO" } })).id;
  tarefaId = (await db.tarefa.create({ data: { projetoId, nome: nome("Tarefa histórico"), prazo: new Date("2030-01-05T00:00:00.000Z"), status: "EM_ANDAMENTO" } })).id;
  const admin = await db.usuario.create({ data: { nome: "Admin do histórico", perfil: "ADMIN", email: `admin-${sufixo}@teste.local` } });
  const adminDaLinha = await db.usuario.create({ data: { nome: "Admin da linha do tempo", perfil: "ADMIN", email: `linha-${sufixo}@teste.local` } });
  const interno = await db.usuario.create({ data: { nome: "Interno do histórico", perfil: "ADMIN_INTERNO", email: `interno-${sufixo}@teste.local` } });
  await db.tokenAcesso.createMany({ data: [
    { usuarioId: admin.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenAdmin), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: interno.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenInterno), expiraEm: new Date(Date.now() + 3_600_000) },
    { usuarioId: adminDaLinha.id, tipo: "DEFINIR_SENHA", tokenHash: hash(tokenAdminDaLinha), expiraEm: new Date(Date.now() + 3_600_000) },
  ] });
  await db.atribuicao.create({ data: { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projetoId } });
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  await db.$disconnect();
});

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  // O login também tem um h1: a sessão só está aberta quando a página sai de /login e de /definir-senha.
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

test("a administração edita a tarefa e o histórico mostra quem mudou, o antes e o depois", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenAdmin);

  await page.goto(`/tarefas/${tarefaId}/editar`);
  const campoNome = page.locator('input[name="nome"]');
  await aguardarHidratacao(campoNome);
  const nomeNovo = nome("Tarefa renomeada");
  await campoNome.fill(nomeNovo);
  await page.locator('select[name="status"]').selectOption({ label: "Protocolado" });
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("heading", { name: nomeNovo, level: 1 })).toBeVisible();

  const historico = page.locator("section, div").filter({ has: page.getByRole("heading", { name: "Comentários e histórico" }) }).last();
  await expect(historico.getByText(`Nome: ${nome("Tarefa histórico")}`)).toBeVisible();
  await expect(historico.getByText(`Nome: ${nomeNovo}`)).toBeVisible();
  await expect(historico.getByText("Em andamento")).toBeVisible();
  await expect(historico.getByText("Protocolado")).toBeVisible();
  await expect(historico.getByText("Admin do histórico").first()).toBeVisible();
  expect(await semRolagemLateral(page), "tarefa com histórico a 375 px").toBe(true);

  // Salvar de novo sem mudar nada não acrescenta evento.
  const total = await db.historicoItem.count({ where: { tarefaId } });
  await page.goto(`/tarefas/${tarefaId}/editar`);
  await aguardarHidratacao(page.locator('input[name="nome"]'));
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("heading", { name: nomeNovo, level: 1 })).toBeVisible();
  expect(await db.historicoItem.count({ where: { tarefaId } })).toBe(total);
});

test("o interno atribuído vê no projeto o que o sistema mudou, com o autor Sistema", async ({ page }) => {
  // Sem sessão (como uma rotina do sistema), o autor do evento é "Sistema".
  await db.projeto.update({ where: { id: projetoId }, data: { status: "CONCLUIDO" } });
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenInterno);

  await page.goto(`/meus-projetos/${projetoId}`);
  await expect(page.getByRole("heading", { name: nome("Projeto histórico"), level: 1 })).toBeVisible();
  const historico = page.locator("section, div").filter({ has: page.getByRole("heading", { name: "Comentários e histórico" }) }).last();
  await expect(historico.getByText("Em andamento")).toBeVisible();
  await expect(historico.getByText("Concluído")).toBeVisible();
  await expect(historico.getByText("Sistema").first()).toBeVisible();
  expect(await semRolagemLateral(page), "projeto com histórico a 375 px").toBe(true);

  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await semRolagemLateral(page), "projeto com histórico no desktop").toBe(true);
});

test("a linha do tempo mistura comentário e histórico e o filtro separa os dois", async ({ page }) => {
  // Uma mudança do sistema entra no histórico; o comentário é escrito pela administração.
  await db.tarefa.update({ where: { id: tarefaId }, data: { status: "SOB_ANALISE_ORGAO_AMBIENTAL" } });
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokenAdminDaLinha);

  await page.goto(`/tarefas/${tarefaId}`);
  const texto = page.locator('textarea[name="texto"]').first();
  await aguardarHidratacao(texto);
  const comentario = nome("Conferi com o cliente");
  await texto.fill(comentario);
  await page.getByRole("button", { name: "Publicar", exact: true }).click();

  const linha = page.locator("section#linha-do-tempo");
  await expect(linha.getByText(comentario)).toBeVisible();
  await expect(linha.getByText("Sob análise do órgão ambiental")).toBeVisible();
  // O mais novo vem primeiro: o comentário está acima do evento do sistema.
  const caixaComentario = await linha.getByText(comentario).boundingBox();
  const caixaEvento = await linha.getByText("Sob análise do órgão ambiental").boundingBox();
  expect(caixaComentario!.y).toBeLessThan(caixaEvento!.y);

  await linha.getByRole("link", { name: "Histórico", exact: true }).click();
  await expect(page).toHaveURL(/linha=historico/);
  await expect(page.locator("section#linha-do-tempo").getByText("Sob análise do órgão ambiental")).toBeVisible();
  await expect(page.locator("section#linha-do-tempo").getByText(comentario)).toHaveCount(0);

  await page.locator("section#linha-do-tempo").getByRole("link", { name: "Comentários", exact: true }).click();
  await expect(page).toHaveURL(/linha=comentarios/);
  await expect(page.locator("section#linha-do-tempo").getByText(comentario)).toBeVisible();
  await expect(page.locator("section#linha-do-tempo").getByText("Sob análise do órgão ambiental")).toHaveCount(0);
  expect(await semRolagemLateral(page), "linha do tempo a 375 px").toBe(true);
});
