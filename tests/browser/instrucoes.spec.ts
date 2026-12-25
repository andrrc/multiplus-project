import { expect, test, type Page } from "@playwright/test";
import { PrismaClient, type ConfiguracaoInstrucao } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { removerObjeto } from "../../src/lib/storage";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const tokenAdmin = randomBytes(32).toString("hex");
const tokenExterno = randomBytes(32).toString("hex");
const nomeTarefa = `Conferir armazenamento ${sufixo}`;
const tituloModelo = `Planilha de resíduos ${sufixo}`;
const conteudoModelo = "resíduo,quantidade\nPapel,12\n";
const videoIncorporado = "https://www.youtube-nocookie.com/embed/AbC_012-xYz";
const urlPrivacidade = "https://exemplo.test/privacidade";
let clienteId: string | undefined;
let adminId: string | undefined;
let configuracaoAnterior: ConfiguracaoInstrucao | undefined;

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
}

async function conferirLargura(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test.beforeAll(async () => {
  configuracaoAnterior = await db.configuracaoInstrucao.findUniqueOrThrow({ where: { id: 1 } });
  await db.configuracaoInstrucao.update({
    where: { id: 1 },
    data: { videoUrl: null, contatoGeralNome: null, contatoGeralTelefone: null, contatoGeralEmail: null, politicaPrivacidadeUrl: null },
  });
  const cliente = await db.cliente.create({ data: { razaoSocial: `Cliente instruções ${sufixo}`, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Projeto instruções ${sufixo}` } });
  const admin = await db.usuario.create({ data: { nome: "Admin Instruções", email: `admin-instrucoes-${sufixo}@teste.local`, perfil: "ADMIN" } });
  adminId = admin.id;
  const externo = await db.usuario.create({ data: { nome: "Externo Instruções", email: `externo-instrucoes-${sufixo}@teste.local`, perfil: "ADMIN_EXTERNO" } });
  const interno = await db.usuario.create({ data: { nome: "Coordenadora Ivone", telefone: "(11) 91234-5678", email: `interno-instrucoes-${sufixo}@teste.local`, perfil: "ADMIN_INTERNO" } });
  for (const [usuarioId, token] of [[admin.id, tokenAdmin], [externo.id, tokenExterno]] as const) {
    await db.tokenAcesso.create({
      data: { usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000) },
    });
  }
  const tarefa = await db.tarefa.create({
    data: { projetoId: projeto.id, nome: nomeTarefa, responsavelUsuarioId: externo.id },
  });
  await db.atribuicao.createMany({ data: [
    { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefa.id },
  ] });
});

test.afterAll(async () => {
  try {
    if (adminId) {
      const modelos = await db.modeloInstrucao.findMany({ where: { criadoPorId: adminId }, select: { chave: true } });
      try {
        await Promise.all(modelos.map(({ chave }) => removerObjeto(chave)));
      } finally {
        await db.modeloInstrucao.deleteMany({ where: { criadoPorId: adminId } });
      }
    }
  } finally {
    if (configuracaoAnterior) {
      const { id, ...dados } = configuracaoAnterior;
      await db.configuracaoInstrucao.update({ where: { id }, data: dados });
    }
    if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
    await db.usuario.deleteMany({ where: { email: { endsWith: `-${sufixo}@teste.local` } } });
    await db.$disconnect();
  }
});

test("a administração cadastra as instruções e o externo vê o vídeo, baixa o modelo e encontra o contato", async ({ page, browser }) => {
  const externo = await browser.newContext({ baseURL: "http://localhost:3105", viewport: { width: 375, height: 812 } });
  // A incorporação passa pelo CSP real, sem depender da disponibilidade do provedor de vídeo.
  await externo.route(videoIncorporado, (route) => route.fulfill({
    contentType: "text/html; charset=utf-8",
    body: "<p>Vídeo de teste</p>",
  }));
  try {
    await test.step("Cadastrar configuração e modelo pela administração", async () => {
      await entrar(page, tokenAdmin);
      await expect(page).toHaveURL(/\/painel$/);
      await page.goto("/configuracoes?aba=instrucoes");
      await expect(page.getByRole("link", { name: "Instruções do externo" })).toHaveAttribute("aria-current", "page");
      await page.getByLabel("Link do vídeo").fill("https://youtu.be/AbC_012-xYz");
      await page.getByLabel("Nome do contato geral").fill("Suporte Múltiplus");
      await page.getByLabel("E-mail do contato geral").fill("suporte@exemplo.test");
      await page.getByLabel("Telefone do contato geral").fill("(21) 91234-5678");
      await page.getByLabel("Link da política de privacidade").fill(urlPrivacidade);
      await page.getByRole("button", { name: "Salvar configuração" }).click();
      await expect(page.getByText("Configuração salva.")).toBeVisible();

      await page.getByLabel("Título do modelo").fill(tituloModelo);
      const arquivo = page.getByLabel("Arquivo do modelo");
      await expect(arquivo).toHaveCSS("cursor", "pointer");
      await expect(page.getByText("Arquivo do modelo", { exact: false })).toHaveCSS("cursor", "pointer");
      await arquivo.setInputFiles({
        name: "modelo-residuos.csv", mimeType: "text/csv", buffer: Buffer.from(conteudoModelo),
      });
      await page.getByRole("button", { name: "Cadastrar modelo" }).click();
      await expect(page.getByText("Modelo cadastrado.")).toBeVisible();
      await expect(page.getByRole("link", { name: `Baixar ${tituloModelo}` })).toBeVisible();
      await conferirLargura(page);
      await page.setViewportSize({ width: 375, height: 812 });
      await conferirLargura(page);
    });

    await test.step("Acessar a página e baixar o modelo como colaborador externo", async () => {
      const paginaExterna = await externo.newPage();
      await entrar(paginaExterna, tokenExterno);
      await expect(paginaExterna).toHaveURL(/\/minhas-tarefas$/);
      await paginaExterna.setViewportSize({ width: 1280, height: 800 });
      await paginaExterna.getByRole("link", { name: "Instruções", exact: true }).click();
      await expect(paginaExterna.getByRole("heading", { name: "Instruções de uso" })).toBeVisible();
      const prazos = paginaExterna.getByRole("region", { name: "Prazos e avisos" });
      await conferirLargura(paginaExterna);
      expect((await prazos.boundingBox())?.width).toBe(760);
      await paginaExterna.setViewportSize({ width: 375, height: 812 });
      await conferirLargura(paginaExterna);
      const iframe = paginaExterna.locator('iframe[title="Como enviar um comprovante pelo celular"]');
      await expect(iframe).toHaveAttribute("src", videoIncorporado);
      await iframe.scrollIntoViewIfNeeded();
      await expect(iframe.contentFrame().getByText("Vídeo de teste")).toBeVisible();
      await expect(paginaExterna.getByRole("link", { name: "Ler a política de privacidade completa" })).toHaveAttribute("href", urlPrivacidade);
      await expect(paginaExterna.getByText(`Coordena: ${nomeTarefa}`)).toBeVisible();
      await expect(paginaExterna.getByRole("link", { name: "WhatsApp de Coordenadora Ivone" })).toHaveAttribute("href", "https://wa.me/5511912345678");
      await expect(paginaExterna.getByRole("link", { name: "suporte@exemplo.test" })).toBeVisible();
      const [download] = await Promise.all([
        paginaExterna.waitForEvent("download"),
        paginaExterna.getByRole("link", { name: `Baixar ${tituloModelo}` }).click(),
      ]);
      expect(download.suggestedFilename()).toBe("modelo-residuos.csv");
      expect(await readFile(await download.path(), "utf8")).toBe(conteudoModelo);

      const pergunta = paginaExterna.locator("summary").filter({ hasText: "Enviei a foto errada" });
      const resposta = paginaExterna.getByText(/A Múltiplus devolve o item para correção/);
      await expect(resposta).toBeHidden();
      await pergunta.press("Enter");
      await expect(resposta).toBeVisible();
      await pergunta.press("Enter");
      await expect(resposta).toBeHidden();

      await expect(prazos).toContainText("O prazo do item fica pausado enquanto o comprovante aguarda conferência.");
      await prazos.getByRole("link", { name: "Avisos que você recebe" }).click();
      await expect(paginaExterna).toHaveURL(/\/meu-perfil#avisos$/);
      await expect(paginaExterna.getByRole("table", { name: "Avisos que você recebe" })).toBeVisible();
    });
  } finally {
    await externo.close();
  }
});
