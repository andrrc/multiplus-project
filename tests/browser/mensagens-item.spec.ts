import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const tokens = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
const senha = "SenhaForte123!";
const nomeTarefa = `Vistoria da caldeira ${sufixo}`;
const pergunta = "Preciso de uma orientação sobre o equipamento da caldeira.";
const resposta = "Pode seguir com a vistoria normalmente, sem esperar o laudo.";
const comentarioInterno = `Combinar com o cliente antes de responder ${sufixo}`;
let tarefaId: string;
let clienteId: string;

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
}

async function conferirRolagem(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test.beforeAll(async () => {
  const [externo, admin] = await Promise.all([
    db.usuario.create({ data: { nome: "Carlos Mensagem", email: `externo-mensagem-${sufixo}@teste.local`, perfil: "ADMIN_EXTERNO" } }),
    db.usuario.create({ data: { nome: "Talita Mensagem", email: `admin-mensagem-${sufixo}@teste.local`, perfil: "ADMIN" } }),
  ]);
  for (const [i, usuario] of [externo, admin].entries()) {
    await db.tokenAcesso.create({ data: {
      usuarioId: usuario.id, tokenHash: createHash("sha256").update(tokens[i]).digest("hex"),
      tipo: "DEFINIR_SENHA", expiraEm: new Date(Date.now() + 3_600_000),
    } });
  }
  clienteId = (await db.cliente.create({ data: { razaoSocial: `Cliente ${sufixo}`, segmento: "Teste", origemContato: "Teste" } })).id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Projeto ${sufixo}` } });
  tarefaId = (await db.tarefa.create({ data: {
    nome: nomeTarefa, projetoId: projeto.id, prazo: new Date(Date.UTC(new Date().getUTCFullYear() + 1, 5, 30)),
    responsavelUsuarioId: externo.id, status: "EM_ANDAMENTO",
  } })).id;
  await db.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefaId } });
  // Comentário interno da equipe: o externo não pode ver.
  await db.comentario.create({ data: { tarefaId, autorId: admin.id, texto: comentarioInterno } });
});

test.afterAll(async () => {
  // A mensagem é imutável e o externo dono dela não pode ser apagado enquanto ela existir.
  if (tarefaId) await db.mensagemItem.deleteMany({ where: { tarefaId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  await db.$disconnect();
});

test("o externo escreve pelo celular, a administração responde no desktop e o externo vê a resposta, sem ver comentário interno", async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await entrar(page, tokens[0]);
  await expect(page.getByRole("heading", { name: "Olá, Carlos", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: nomeTarefa, exact: false }).click();
  await expect(page.getByRole("heading", { name: nomeTarefa, level: 1 })).toBeVisible();

  await expect(page.getByText("Mensagens com a Múltiplus")).toBeVisible();
  await expect(page.getByText(comentarioInterno)).toHaveCount(0);
  await page.getByLabel("Sua mensagem").fill(pergunta);
  await conferirRolagem(page);
  await page.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(page.getByText(pergunta)).toBeVisible();
  await expect(page.getByText("Você ·", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Sua mensagem")).toHaveValue("");
  await expect.poll(() => db.notificacao.count({
    where: { evento: "MENSAGEM_ITEM", usuario: { email: `admin-mensagem-${sufixo}@teste.local` } },
  })).toBe(1);
  await conferirRolagem(page);

  const sessao = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
  try {
    const administracao = await sessao.newPage();
    await entrar(administracao, tokens[1]);
    await expect(administracao.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();
    await administracao.goto(`/tarefas/${tarefaId}`);
    await expect(administracao.getByText("Mensagens do colaborador externo", { exact: false })).toBeVisible();
    await expect(administracao.getByText(pergunta)).toBeVisible();
    // A equipe continua vendo os comentários internos, em outro bloco.
    await expect(administracao.getByText(comentarioInterno)).toBeVisible();
    await administracao.getByLabel("Responder a Carlos Mensagem").fill(resposta);
    await administracao.getByRole("button", { name: "Enviar mensagem" }).click();
    // A tela de tarefa da administração é pesada e, no servidor de desenvolvimento, a atualização automática da lista pode
    // passar dos 5 s do teste. O que importa aqui é a resposta gravada e visível ao recarregar a página.
    await expect.poll(() => db.mensagemItem.count({ where: { tarefaId, autorNome: "Talita Mensagem" } })).toBe(1);
    await administracao.reload();
    await expect(administracao.getByText(resposta)).toBeVisible();
    await conferirRolagem(administracao);
  } finally {
    await sessao.close();
  }

  await page.reload();
  await expect(page.getByText(resposta)).toBeVisible();
  await expect(page.getByText(comentarioInterno)).toHaveCount(0);
  await expect.poll(() => db.notificacao.count({
    where: { evento: "MENSAGEM_ITEM", usuario: { email: `externo-mensagem-${sufixo}@teste.local` } },
  })).toBe(1);
  // O aviso não leva o texto da resposta.
  const aviso = await db.notificacao.findFirstOrThrow({ where: { evento: "MENSAGEM_ITEM", usuario: { email: `externo-mensagem-${sufixo}@teste.local` } } });
  expect(`${aviso.titulo} ${aviso.mensagem}`).not.toContain("laudo");
  await conferirRolagem(page);
});
