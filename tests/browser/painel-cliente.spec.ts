/**
 * Fase 5.3b-1 — o cliente vê no Painel a situação geral, o "Precisa de vocês" com nome e setor do responsável, a linha
 * do tempo e os consultores com e-mail e WhatsApp, em 375 px e no desktop, sem rolagem lateral.
 * Fase 5.3b-2 — o Painel lista só os projetos em andamento; a página Projetos tem os filtros, e o endereço antigo do
 * Painel com filtro redireciona para ela. O cartão da página Projetos abre no lugar, com as etapas e as atualizações
 * (protótipo cliente/02-projetos).
 */
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { dataDeHojeEmSaoPaulo } from "../../src/lib/datas";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const tokens = [0, 1, 2].map(() => randomBytes(32).toString("hex"));
const usuarios: string[] = [];
let clienteId: string;

// Os prazos partem do dia de hoje em Brasília, como o Painel conta os dias: entre 21h e meia-noite o UTC já está no
// dia seguinte.
const daqui = (dias: number) => new Date(dataDeHojeEmSaoPaulo() + dias * 86_400_000);

test.beforeAll(async () => {
  clienteId = (await db.cliente.create({ data: { razaoSocial: `Empresa Painel ${sufixo}`, segmento: "Teste", origemContato: "Teste" } })).id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Licença ${sufixo}`, status: "EM_ANDAMENTO" } });
  await db.projeto.create({ data: { clienteId, nome: `Licença antiga ${sufixo}`, status: "CONCLUIDO" } });
  const carlos = await db.pessoaEnvolvida.create({ data: { clienteId, nome: "Carlos Souza", cargo: "Manutenção" } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Laudos de efluentes", prazo: daqui(-12), responsavelId: carlos.id } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Inventário trimestral", prazo: daqui(5) } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: "Análise do órgão", status: "SOB_ANALISE_ORGAO_AMBIENTAL", prazo: daqui(20) } });
  const consultor = await db.usuario.create({ data: { perfil: "ADMIN_INTERNO", nome: "André Vieira", cargo: "Engenheiro ambiental", telefone: "(15) 99999-0000", email: `painel-consultor-${sufixo}@teste.local` } });
  await db.atribuicao.create({ data: { usuarioId: consultor.id, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
  // A trigger do banco só deixa a equipe interna marcar o comentário como visível: a transação se apresenta como ela.
  await db.$transaction([
    db.$executeRaw`SELECT set_config('app.perfil', 'ADMIN_INTERNO', true)`,
    db.comentario.create({ data: { projetoId: projeto.id, autorId: consultor.id, texto: "Aguardamos os laudos de efluentes.", visivelCliente: true } }),
  ]);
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
  const senha = page.getByLabel("Nova senha");
  // Sem esperar a hidratação, o que se digita pode ser apagado e o login não sai quando a máquina está lenta.
  await aguardarHidratacao(senha);
  await senha.fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).toHaveURL(/\/portal$/);
}

test.describe.configure({ mode: "serial" });

for (const [indice, largura] of [375, 1280].entries()) {
  test(`o cliente vê a situação geral, o que precisa dele e os consultores em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 });
    await entrar(page, tokens[indice]);

    // Subtítulo como no protótipo cliente/01-painel: a empresa e quando foi a última atualização.
    await expect(page.getByText(new RegExp(`^Gestão ambiental da Empresa Painel ${sufixo}`))).toBeVisible();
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

test("o Painel mostra só os em andamento e a página Projetos filtra, inclusive pelo endereço antigo", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await entrar(page, tokens[2]);

  const andamento = page.getByRole("region", { name: "Projetos em andamento" });
  await expect(andamento.getByRole("link", { name: `Licença ${sufixo}`, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: `Licença antiga ${sufixo}` })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Situação dos projetos" })).toHaveCount(0);

  // O endereço antigo do Painel com filtro leva à página Projetos com a mesma situação.
  await page.goto("/portal?situacao=concluidos");
  await expect(page).toHaveURL(/\/portal\/projetos\?situacao=concluidos$/);
  await expect(page.getByRole("heading", { name: "Projetos", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: `Licença antiga ${sufixo}` })).toBeVisible();
  await expect(page.getByRole("link", { name: `Licença ${sufixo}`, exact: true })).toHaveCount(0);

  const filtros = page.getByRole("group", { name: "Situação dos projetos" });
  await expect(filtros.getByRole("link", { name: /^Concluídos/ })).toHaveAttribute("aria-current", "true");
  await expect(filtros.getByRole("link", { name: /^Todos/ })).toHaveText(/Todos\s*2/);
  await filtros.getByRole("link", { name: /^Em andamento/ }).click();
  await expect(page).toHaveURL(/\/portal\/projetos$/);
  const lista = page.getByRole("region", { name: "Projetos em andamento" });
  // Como no protótipo: subtítulo com o nome da empresa, contagem, cartão sem título e "Unidade · Responsável".
  await expect(page.getByText(`Todos os projetos da Empresa Painel ${sufixo} com a Múltiplus.`)).toBeVisible();
  await expect(page.getByText("1 projeto", { exact: true })).toBeVisible();
  await expect(lista.getByRole("heading", { name: "Projetos em andamento" })).toHaveCount(0);
  // O projeto do teste não tem unidade: a linha fica só com o responsável, sem o código e o status.
  await expect(lista.getByText("Responsável: André Vieira", { exact: true })).toBeVisible();
  await expect(lista.getByText(/PROJ-/)).toHaveCount(0);
  // O primeiro projeto já vem aberto, com as etapas e o comentário marcado "Visível ao cliente"; o resumo fecha o cartão.
  const resumo = lista.locator("summary").first();
  await expect(resumo).toHaveText(/Ocultar detalhes/);
  await expect(lista.getByRole("region", { name: "Etapas" }).getByText("Inventário trimestral").first()).toBeVisible();
  const atualizacoes = lista.getByRole("region", { name: "Atualizações da Múltiplus" });
  await expect(atualizacoes.getByText("Aguardamos os laudos de efluentes.")).toBeVisible();
  await resumo.click();
  await expect(resumo).toHaveText(/Ver etapas e atualizações/);
  await expect(atualizacoes.getByText("Aguardamos os laudos de efluentes.")).toBeHidden();
  await resumo.click();
  await expect(atualizacoes.getByText("Aguardamos os laudos de efluentes.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  // O menu do cliente segue o protótipo: Painel, Projetos e Relatórios, no mesmo grupo e nessa ordem.
  const menu = page.getByRole("complementary", { name: "Menu principal" });
  await expect(menu.getByRole("link").filter({ hasText: /^(Painel|Projetos|Relatórios)$/ })).toHaveText(["Painel", "Projetos", "Relatórios"]);
  // O grupo do menu leva o nome da empresa, e "Gerar relatório" fica na barra superior.
  await expect(menu.getByText(`Empresa Painel ${sufixo}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Gerar relatório" })).toHaveAttribute("href", "/portal/relatorios");
  await expect(page.getByRole("link", { name: "Projetos", exact: true }).first()).toHaveAttribute("href", "/portal/projetos");
  await lista.getByRole("link", { name: `Licença ${sufixo}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: `Licença ${sufixo}`, level: 1 })).toBeVisible();
  const voltar = page.getByRole("navigation", { name: "Caminho" }).getByRole("link", { name: "Projetos", exact: true });
  await expect(voltar).toHaveAttribute("href", "/portal/projetos");
});
