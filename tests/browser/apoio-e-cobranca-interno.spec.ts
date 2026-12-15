import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { removerObjeto } from "../../src/lib/storage";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { CELULAR, DESKTOP, entrarComSenha, novaSessao, semRolagemLateral, SENHA_TESTE } from "./apoio/sessao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const email = (conta: string) => `apoio-cobranca-${conta}-${sufixo}@teste.local`;
const tituloTarefa = `Relatório de visita ${sufixo}`;
const tituloSubtarefa = `Conferir medições ${sufixo}`;
let clienteId: string;
let projetoId: string;
let tarefaId: string;
let tarefaDaEquipeId: string;
let avisoId: string;
let subtarefaId: string;
let responsavelId: string;

test.beforeAll(async () => {
  const senhaHash = await bcrypt.hash(SENHA_TESTE, 4);
  const interno = await db.usuario.create({ data: { email: email("interno"), nome: "Coordenador", perfil: "ADMIN_INTERNO", senhaHash } });
  const colega = await db.usuario.create({ data: { email: email("colega"), nome: "Colega de campo", perfil: "ADMIN_INTERNO" } });
  responsavelId = colega.id;
  await db.usuario.create({ data: { email: email("admin"), nome: "Administradora", perfil: "ADMIN", senhaHash } });
  const cliente = await db.cliente.create({ data: { razaoSocial: `Empresa da visita ${sufixo}`, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Projeto da visita ${sufixo}` } });
  projetoId = projeto.id;
  await db.atribuicao.create({ data: { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projetoId } });
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const prazo = new Date(Date.parse(`${hoje}T00:00:00Z`) - 86_400_000 * 5);
  const tarefa = await db.tarefa.create({ data: { projetoId, nome: tituloTarefa, responsavelUsuarioId: interno.id, status: "EM_ANDAMENTO", prazo } });
  tarefaId = tarefa.id;
  tarefaDaEquipeId = (await db.tarefa.create({ data: { projetoId, nome: "Medições de campo", status: "EM_ANDAMENTO" } })).id;
  const subtarefa = await db.subtarefa.create({ data: {
    tarefaId: tarefaDaEquipeId, titulo: tituloSubtarefa, atribuidoAUsuarioId: responsavelId, status: "EM_ANDAMENTO", prazo,
  } });
  subtarefaId = subtarefa.id;
  avisoId = (await db.notificacao.create({ data: {
    usuarioId: interno.id, evento: "ATRASO_NA_EQUIPE", titulo: "Atraso na equipe", mensagem: "Há um item atrasado no projeto.",
    url: "/minhas-notificacoes", alvoTipo: "SUBTAREFA", alvoId: subtarefaId,
    dedupeKey: `equipe:SUBTAREFA:${subtarefaId}:${prazo.toISOString().slice(0, 10)}:${interno.id}`,
  } })).id;
});

test.afterAll(async () => {
  if (tarefaId) {
    const anexos = await db.anexoApoioConclusao.findMany({ where: { tarefaId }, select: { chave: true } });
    await Promise.all(anexos.map(({ chave }) => removerObjeto(chave)));
    await db.anexoApoioConclusao.deleteMany({ where: { tarefaId } });
    await db.solicitacaoConclusao.deleteMany({ where: { tarefaId } });
  }
  if (projetoId) await db.tarefa.deleteMany({ where: { projetoId } });
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { endsWith: `-${sufixo}@teste.local` } } });
  await db.$disconnect();
});

test("o interno anexa um arquivo no celular e a administração abre o anexo do pedido", async ({ page, browser }) => {
  await page.setViewportSize(CELULAR);
  await entrarComSenha(page, email("interno"));
  await expect(page).toHaveURL(/\/painel$/);
  await page.goto(`/minhas-tarefas/${tarefaId}`);
  await page.getByRole("button", { name: "Em andamento", exact: true }).click();
  await page.getByRole("menuitem", { name: "Concluir e enviar para confirmação" }).click();
  const janela = page.getByRole("dialog");
  await expect(janela).toContainText("O prazo continua contando");
  const arquivo = Buffer.from("%PDF-1.4\n%%EOF\n");
  const campo = janela.getByLabel("Anexos de apoio (opcional)");
  await expect(campo).toBeEnabled();
  await campo.setInputFiles({ name: "notas-da-visita.pdf", mimeType: "application/pdf", buffer: arquivo });
  await expect(janela.getByRole("link", { name: "notas-da-visita.pdf" })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  await janela.getByRole("button", { name: "Enviar para confirmação" }).click();
  await expect(janela).not.toBeVisible();
  const pedido = await db.solicitacaoConclusao.findFirstOrThrow({ where: { tarefaId, status: "PENDENTE" } });
  expect(pedido.quantidadeArquivos).toBe(0);

  const { contexto, page: admin } = await novaSessao(browser, DESKTOP);
  try {
    await entrarComSenha(admin, email("admin"));
    await expect(admin).not.toHaveURL(/\/login/);
    await admin.goto(`/tarefas/${tarefaId}`);
    const anexos = admin.getByRole("list", { name: "Anexos de apoio" });
    const link = anexos.getByRole("link", { name: /notas-da-visita\.pdf/ });
    await expect(link).toBeVisible();
    const resposta = await admin.request.get((await link.getAttribute("href"))!);
    expect(resposta.ok()).toBe(true);
    expect(await resposta.body()).toEqual(arquivo);
  } finally {
    await contexto.close();
  }
});

test("a cobrança nos Avisos abre a subtarefa e marca o aviso como lido após cobrar", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await entrarComSenha(page, email("interno"));
  await expect(page).toHaveURL(/\/painel$/);
  await page.goto("/minhas-notificacoes");
  const aviso = page.getByRole("listitem").filter({ hasText: `Atraso na equipe · ${tituloSubtarefa}` });
  await expect(aviso.getByRole("img", { name: "Não lido" })).toBeVisible();
  await aviso.getByRole("link", { name: "Abrir registro" }).click();
  await expect(page).toHaveURL(`/minhas-tarefas/${tarefaDaEquipeId}?subtarefa=${subtarefaId}#subtarefa-${subtarefaId}`);
  await expect(page.locator(`#subtarefa-${subtarefaId}`)).toBeVisible();
  await db.notificacao.update({ where: { id: avisoId }, data: { lida: false } });
  await page.setViewportSize(CELULAR);
  await page.goto("/minhas-notificacoes");
  await expect(aviso.getByRole("img", { name: "Não lido" })).toBeVisible();
  await aviso.getByRole("button", { name: "Cobrar responsável" }).click();
  await expect(aviso.getByRole("status")).toContainText("Cobrado: Colega de campo.");
  await expect(aviso.getByRole("button", { name: "Marcar como não lido" })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  await expect.poll(() => db.notificacao.count({ where: { evento: "COBRANCA", usuarioId: responsavelId, alvoId: subtarefaId } })).toBe(1);
});
