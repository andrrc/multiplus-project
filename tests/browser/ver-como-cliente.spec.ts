/**
 * Fase 5.5 — "Ver como o cliente": a administração abre pela ficha o portal da empresa em modo somente leitura, navega
 * por Painel, Projetos, detalhe e Relatórios (com o PDF) sem sair da visão, e volta à ficha, que mostra a última
 * visualização. Empresa sem acesso fica com o botão indisponível. Outro perfil não abre a visão nem o PDF.
 * Em 375 px e no desktop, sem rolagem lateral.
 */
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const tokensAdmin = [0, 1, 2].map(() => randomBytes(32).toString("hex"));
const tokenInterno = randomBytes(32).toString("hex");
const usuarios: string[] = [];
const clientes: string[] = [];
let clienteId: string;
let semAcessoId: string;
let projetoId: string;
const empresa = `Empresa Visão ${sufixo}`;

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: empresa, segmento: "Teste", origemContato: "Teste" } })).id;
  semAcessoId = (await db.cliente.create({ data: { razaoSocial: `Empresa sem acesso ${sufixo}`, segmento: "Teste", origemContato: "Teste" } })).id;
  clientes.push(clienteId, semAcessoId);
  projetoId = (await db.projeto.create({ data: { clienteId, nome: `Licença ${sufixo}`, status: "EM_ANDAMENTO" } })).id;
  await db.tarefa.create({ data: { projetoId, nome: "Laudos de efluentes", status: "AGUARDANDO_DOCUMENTO_CLIENTE", prazo: new Date(Date.now() - 4 * 86_400_000) } });

  const admins = await Promise.all([0, 1, 2].map((indice) => db.usuario.create({
    data: { perfil: "ADMIN", nome: "Talita Admin", email: `visao-admin-${indice}-${sufixo}@teste.local` },
  })));
  const interno = await db.usuario.create({ data: { perfil: "ADMIN_INTERNO", nome: "Interno", email: `visao-interno-${sufixo}@teste.local` } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Marcos Lima", email: `visao-cliente-${sufixo}@teste.local` } });
  usuarios.push(...admins.map((a) => a.id), interno.id, cliente.id);
  await db.tokenAcesso.createMany({
    data: [...admins.map((admin, indice) => [admin.id, tokensAdmin[indice]]), [interno.id, tokenInterno]].map(([usuarioId, token]) => ({
      usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000),
    })),
  });
});

test.afterAll(async () => {
  await db.usuario.deleteMany({ where: { id: { in: usuarios } } });
  await db.cliente.deleteMany({ where: { id: { in: clientes } } });
  await db.$disconnect();
});

async function entrar(page: Page, token: string) {
  await page.goto(`/definir-senha?token=${token}`);
  const senha = page.getByLabel("Nova senha");
  // Sem esperar a hidratação, o que se digita pode ser apagado e o login não sai quando a máquina está lenta.
  await aguardarHidratacao(senha);
  await senha.fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

async function semRolagemLateral(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test.describe.configure({ mode: "serial" });

for (const [indice, largura] of [375, 1280].entries()) {
  test(`a administração vê o portal como a empresa e volta à ficha em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await entrar(page, tokensAdmin[indice]);
    const base = `/clientes/${clienteId}/como-cliente`;

    await page.goto(`/clientes/${clienteId}`);
    await page.getByRole("link", { name: "Ver como o cliente" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}$`));
    const faixa = page.getByRole("region", { name: "Visão do cliente" });
    await expect(faixa.getByText(/Você está vendo o portal como/)).toContainText(empresa);
    await expect(faixa.getByText(/Somente leitura/)).toBeVisible();
    await expect(page.getByRole("heading", { name: `Painel de ${empresa}`, level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: /Precisa de vocês/ }).getByText("Laudos de efluentes")).toBeVisible();
    await semRolagemLateral(page);

    const abas = faixa.getByRole("navigation", { name: "Páginas do portal do cliente" });
    await abas.getByRole("link", { name: "Projetos" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/projetos$`));
    await expect(abas.getByRole("link", { name: "Projetos" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("link", { name: `Licença ${sufixo}` }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/${projetoId}$`));
    await expect(page.getByRole("heading", { name: `Licença ${sufixo}`, level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: "Projetos", exact: true })).toHaveAttribute("href", `${base}/projetos`);
    await semRolagemLateral(page);

    await abas.getByRole("link", { name: "Relatórios" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/relatorios$`));
    const pdf = page.getByRole("link", { name: "Baixar PDF" });
    const href = await pdf.getAttribute("href");
    expect(href).toMatch(new RegExp(`^/api${base}/relatorio\\?`));
    const resposta = await page.request.get(href!);
    expect(resposta.status()).toBe(200);
    expect(resposta.headers()["content-type"]).toBe("application/pdf");
    await semRolagemLateral(page);

    await faixa.getByRole("link", { name: "Sair da visão do cliente" }).click();
    await expect(page).toHaveURL(new RegExp(`/clientes/${clienteId}$`));
    await expect(page.getByText(/Visto como cliente por Talita Admin em/)).toBeVisible();

    const paginas = (await db.visualizacaoComoCliente.findMany({ where: { clienteId, administradorId: usuarios[indice] } })).map((v) => v.pagina);
    expect(paginas).toEqual(expect.arrayContaining(["PAINEL", "PROJETOS", "PROJETO", "RELATORIOS", "RELATORIO_PDF"]));
  });
}

test("empresa sem acesso fica com o botão indisponível, e outro perfil não abre a visão nem o PDF", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await entrar(page, tokensAdmin[2]);
  await page.goto(`/clientes/${semAcessoId}`);
  await expect(page.getByRole("button", { name: "Ver como o cliente" })).toBeDisabled();
  await expect(page.getByText("A empresa ainda não tem acesso ativo ao portal.")).toBeVisible();
  await page.goto(`/clientes/${semAcessoId}/como-cliente`);
  await expect(page.getByText("A empresa ainda não tem acesso ativo ao portal.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Visão do cliente" })).toHaveCount(0);

  await page.context().clearCookies();
  await entrar(page, tokenInterno);
  await page.goto(`/clientes/${clienteId}/como-cliente`);
  await expect(page).not.toHaveURL(/como-cliente/);
  expect((await page.request.get(`/api/clientes/${clienteId}/como-cliente/relatorio`)).status()).toBe(404);
});
