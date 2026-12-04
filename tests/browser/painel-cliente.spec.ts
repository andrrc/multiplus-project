/**
 * Fase 5.3b-1 — o cliente vê no Painel a situação geral, o "Precisa de vocês" com nome e setor do responsável, a linha
 * do tempo e os consultores com e-mail e WhatsApp, em 375 px e no desktop, sem rolagem lateral.
 */
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const tokens = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
const usuarios: string[] = [];
let clienteId: string;

const daqui = (dias: number) => {
  const hoje = new Date();
  return new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + dias));
};

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: `Empresa Painel ${sufixo}`, segmento: "Teste", origemContato: "Teste" } })).id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Licença ${sufixo}`, status: "EM_ANDAMENTO" } });
  const carlos = await db.pessoaEnvolvida.create({ data: { clienteId, nome: "Carlos Souza", cargo: "Manutenção" } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Laudos de efluentes", prazo: daqui(-12), responsavelId: carlos.id } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Inventário trimestral", prazo: daqui(5) } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Análise do órgão", status: "SOB_ANALISE_ORGAO_AMBIENTAL", prazo: daqui(20) } });
  const consultor = await db.usuario.create({ data: { perfil: "ADMIN_INTERNO", nome: "André Vieira", cargo: "Engenheiro ambiental", telefone: "(15) 99999-0000", email: `painel-consultor-${sufixo}@teste.local` } });
  await db.atribuicao.create({ data: { usuarioId: consultor.id, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
  const cliente = await db.usuario.create({ data: { perfil: "CLIENTE", clienteId, nome: "Marcos Lima", email: `painel-cliente-${sufixo}@teste.local` } });
  usuarios.push(consultor.id, cliente.id);
  await db.tokenAcesso.createMany({
    data: tokens.map((valor) => ({
      usuarioId: cliente.id, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(valor).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000),
    })),
  });
});

test.afterAll(async () => {
  await db.usuario.deleteMany({ where: { id: { in: usuarios } } });
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  await db.$disconnect();
});

async function entrar(page: Page, valor: string) {
  await page.goto(`/definir-senha?token=${valor}`);
  await page.getByLabel("Nova senha").fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).toHaveURL(/\/portal$/);
}

test.describe.configure({ mode: "serial" });

for (const [indice, largura] of [375, 1280].entries()) {
  test(`o cliente vê a situação geral, o que precisa dele e os consultores em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await entrar(page, tokens[indice]);

    const situacao = page.getByRole("region", { name: "Situação geral" });
    await expect(situacao.getByText("2 de 3 obrigações em dia")).toBeVisible();
    await expect(situacao.getByText("1 atrasada. Veja abaixo com quem está cada uma.")).toBeVisible();
    await expect(situacao.getByRole("img", { name: "67% das obrigações em dia" })).toBeVisible();

    const precisa = page.getByRole("region", { name: /Precisa de vocês/ });
    await expect(precisa.getByText("Laudos de efluentes")).toBeVisible();
    await expect(precisa.getByText("Carlos Souza · Manutenção")).toBeVisible();
    await expect(precisa.getByText("Atrasado 12 dias")).toBeVisible();
    await expect(precisa.getByText(/Os responsáveis de setor enviam pelo próprio acesso/)).toBeVisible();

    await expect(page.getByText("Responsável: André Vieira")).toBeVisible();
    await expect(page.getByRole("region", { name: "Próximos 90 dias" }).getByText("Inventário trimestral")).toBeVisible();

    const consultores = page.getByRole("region", { name: "Seus consultores" });
    await expect(consultores.getByText("Engenheiro ambiental")).toBeVisible();
    await expect(consultores.getByRole("link", { name: /E-mail para André Vieira/ })).toHaveAttribute("href", `mailto:painel-consultor-${sufixo}@teste.local`);
    await expect(consultores.getByRole("link", { name: /WhatsApp de André Vieira/ })).toHaveAttribute("href", "https://wa.me/5515999990000");

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}
