/**
 * Painel da administração alinhado ao protótipo 02-painel: o indicador "Vencem em N dias" usa o amarelo do semáforo
 * (docs/analises/painel-janela-vencimentos.md) e mostra até que dia vai a janela, a conclusão sem comprovante só é rejeitada com motivo (a mesma janela da página da tarefa) e, no celular,
 * os indicadores ficam dois por linha, sem rolagem lateral.
 */
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { textosJanelaVencimentos } from "../../src/lib/painel";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const tokenAdmin = randomBytes(32).toString("hex");
const PRAZO = new Date("2035-01-05T00:00:00.000Z");
const MOTIVO = "Falta a foto do equipamento C.";
let clienteId: string | undefined;
let pedidoId = "";
let tituloPedido = "";

const nome = (texto: string) => `${texto} ${sufixo}`;
const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: nome("Indústria Painel"), segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: nome("Gestão ambiental"), status: "EM_ANDAMENTO" } });
  const admin = await db.usuario.create({ data: { nome: "Admin do painel", perfil: "ADMIN", email: `painel-admin-${sufixo}@teste.local` } });
  const externo = await db.usuario.create({ data: { nome: "Externo do painel", perfil: "ADMIN_EXTERNO", email: `painel-externo-${sufixo}@teste.local` } });
  tituloPedido = nome("Lista de presença do treinamento");
  const tarefa = await db.tarefa.create({ data: { projetoId: projeto.id, nome: tituloPedido, prazo: PRAZO, status: "EM_ANDAMENTO", responsavelUsuarioId: externo.id } });
  pedidoId = (await db.solicitacaoConclusao.create({ data: { tarefaId: tarefa.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, statusAnterior: "EM_ANDAMENTO" } })).id;
  await db.tokenAcesso.create({
    data: { usuarioId: admin.id, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(tokenAdmin).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000) },
  });
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  await db.$disconnect();
});

/** Último dia da janela de N dias, contada a partir de hoje em Brasília, como "dd/mm". */
function ultimoDiaEsperado(dias: number) {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const fim = new Date(Date.parse(`${hoje}T00:00:00.000Z`) + dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(fim);
}

test("o painel pede o motivo ao rejeitar e cabe no celular", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/definir-senha?token=${tokenAdmin}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);

  await page.goto("/painel");
  const indicadores = page.getByRole("region", { name: "Indicadores" });
  // O número vem de Configurações; o teste lê o configurado em vez de mudá-lo, para não afetar as outras jornadas.
  const dias = (await db.configuracaoSemaforo.findUnique({ where: { id: 1 } }))?.diasAmareloAte ?? 5;
  const textos = textosJanelaVencimentos(dias);
  await expect(indicadores.getByRole("link", { name: new RegExp(`^${textos.indicador}`) })).toContainText(`até ${ultimoDiaEsperado(dias)}`);
  await expect(page.getByRole("heading", { name: new RegExp(`^${textos.cartao}`) })).toBeVisible();

  // A linha da conclusão mostra quem enviou e quando; "Rejeitar" abre a janela com o motivo obrigatório.
  const linha = page.getByRole("listitem").filter({ hasText: tituloPedido });
  await expect(linha).toContainText("Enviado por Externo do painel hoje,");
  const rejeitar = linha.getByRole("button", { name: "Rejeitar" });
  await aguardarHidratacao(rejeitar);
  await rejeitar.click();
  const janela = page.getByRole("dialog", { name: "Rejeitar a conclusão?" });
  await expect(janela).toBeVisible();
  // Sem motivo o navegador não envia: o pedido continua pendente e a janela, aberta.
  await janela.getByRole("button", { name: "Rejeitar e avisar" }).click();
  await expect(janela).toBeVisible();
  expect((await db.solicitacaoConclusao.findUniqueOrThrow({ where: { id: pedidoId } })).status).toBe("PENDENTE");

  await janela.getByLabel("Motivo (obrigatório)").fill(MOTIVO);
  await janela.getByRole("button", { name: "Rejeitar e avisar" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: tituloPedido })).toHaveCount(0);
  const decidido = await db.solicitacaoConclusao.findUniqueOrThrow({ where: { id: pedidoId } });
  expect(decidido.status).toBe("REJEITADA");
  expect(decidido.comentarioDecisao).toBe(MOTIVO);

  // No celular, os quatro indicadores ficam dois por linha, como no protótipo.
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  const cartoes = indicadores.getByRole("link");
  await expect(cartoes).toHaveCount(4);
  const [primeiro, segundo] = await Promise.all([cartoes.nth(0).boundingBox(), cartoes.nth(1).boundingBox()]);
  expect(primeiro && segundo && Math.abs(primeiro.y - segundo.y) < 1).toBe(true);
  expect(await semRolagemLateral(page)).toBe(true);
});
