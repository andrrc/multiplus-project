/**
 * Painel do colaborador interno: "Fazer agora" com tarefas e subtarefas, filtros, dia da semana e Concluir; comprovantes para
 * conferir, "Aguardando outras pessoas" com Cobrar, menções e o celular.
 */
import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const email = `painel-int-${sufixo}@teste.local`;
const token = randomBytes(32).toString("hex");
let clienteId: string | undefined;
let projetoId: string | undefined;

/** Hoje em Brasília mais N dias, como meia-noite UTC (o formato dos prazos). */
const diaDaqui = (dias: number) => {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return new Date(Date.parse(`${hoje}T00:00:00.000Z`) + dias * 86_400_000);
};
const nomes = {
  atrasada: `Atrasada ${sufixo}`,
  hoje: `Vence hoje ${sufixo}`,
  distante: `Distante ${sufixo}`,
  subtarefa: `Subtarefa amanhã ${sufixo}`,
  aguardando: `Aguarda colega ${sufixo}`,
  esperaCliente: `Espera documento ${sufixo}`,
  esperaOrgao: `Espera órgão ${sufixo}`,
  doExterno: `Fotos do externo ${sufixo}`,
};

/** Link do título na linha de "Fazer agora" (o tipo vem antes do nome; o link Comentar fica de fora). */
const item = (nome: string) => new RegExp(`^(Tarefa|Subtarefa) ${nome}$`);

test.beforeAll(async () => {
  const usuario = await db.usuario.create({ data: { nome: "Paula Interna", email, perfil: "ADMIN_INTERNO" } });
  const colega = await db.usuario.create({ data: { nome: "Colega de teste", email: `colega-${sufixo}@teste.local`, perfil: "ADMIN_INTERNO" } });
  await db.tokenAcesso.create({ data: {
    usuarioId: usuario.id, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"),
    expiraEm: new Date(Date.now() + 3_600_000),
  } });
  const cliente = await db.cliente.create({ data: { razaoSocial: `Cliente painel interno ${sufixo}`, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Projeto painel ${sufixo}`, status: "EM_ANDAMENTO", dataPrevistaConclusao: diaDaqui(30) } });
  projetoId = projeto.id;
  await db.atribuicao.create({ data: { usuarioId: usuario.id, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
  const tarefa = (nome: string, dias: number) =>
    db.tarefa.create({ data: { projetoId: projeto.id, nome, prazo: diaDaqui(dias), responsavelUsuarioId: usuario.id, status: "EM_ANDAMENTO" } });
  await tarefa(nomes.atrasada, -2);
  await tarefa(nomes.hoje, 0);
  const distante = await tarefa(nomes.distante, 20);
  await db.subtarefa.create({ data: { tarefaId: distante.id, titulo: nomes.subtarefa, prazo: diaDaqui(1), atribuidoAUsuarioId: usuario.id } });
  // Tarefa dele que depende de uma subtarefa da colega: vai para "Aguardando outras pessoas", não para "Fazer agora".
  const aguardando = await tarefa(nomes.aguardando, 3);
  await db.subtarefa.create({ data: { tarefaId: aguardando.id, titulo: `Parte da colega ${sufixo}`, prazo: diaDaqui(2), atribuidoAUsuarioId: colega.id } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: nomes.esperaCliente, prazo: diaDaqui(-3), status: "AGUARDANDO_DOCUMENTO_CLIENTE", responsavelUsuarioId: usuario.id } });
  await db.tarefa.create({ data: { projetoId: projeto.id, nome: nomes.esperaOrgao, status: "SOB_ANALISE_ORGAO_AMBIENTAL", responsavelUsuarioId: colega.id } });
  // Um colaborador externo do projeto enviou comprovantes: ela confere pelo Painel.
  const externo = await db.usuario.create({ data: { nome: "Carlos Externo", email: `externo-${sufixo}@teste.local`, perfil: "ADMIN_EXTERNO" } });
  const doExterno = await db.tarefa.create({ data: { projetoId: projeto.id, nome: nomes.doExterno, prazo: diaDaqui(4), responsavelUsuarioId: externo.id, status: "EM_ANDAMENTO" } });
  await db.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: doExterno.id } });
  const pedido = await db.solicitacaoConclusao.create({ data: { tarefaId: doExterno.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, statusAnterior: "EM_ANDAMENTO" } });
  await db.arquivoComprovante.create({ data: {
    tarefaId: doExterno.id, solicitacaoId: pedido.id, chave: `comprovantes/painel-${sufixo}.jpg`, nomeOriginal: "foto.jpg", tipo: "image/jpeg",
    tamanhoBytes: 2048, enviadoPorId: externo.id, enviadoPorNome: externo.nome,
  } });
  // Uma menção ainda não lida.
  await db.notificacao.create({ data: {
    usuarioId: usuario.id, evento: "NOVO_COMENTARIO", titulo: "Você foi mencionado em um comentário",
    mensagem: `Colega ${sufixo} mencionou você em um comentário.`, url: `/minhas-tarefas/${distante.id}`, alvoTipo: "TAREFA", alvoId: distante.id,
  } });
});

test.afterAll(async () => {
  // O histórico de pedidos é imutável (inclusive pela chave estrangeira do autor): pedidos e tarefas saem antes dos usuários.
  await db.arquivoComprovante.deleteMany({ where: { chave: { contains: sufixo } } });
  await db.solicitacaoConclusao.deleteMany({ where: { tarefa: { projetoId } } });
  await db.tarefa.deleteMany({ where: { projetoId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  if (clienteId) await db.cliente.deleteMany({ where: { id: clienteId } });
  await db.$disconnect();
});

test("o interno confere, cobra, vê as menções e trabalha Fazer agora por prazo e por dia", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/definir-senha?token=${token}`);
  await page.getByLabel("Nova senha").fill("SenhaForte123!");
  await page.getByLabel("Confirmar senha").fill("SenhaForte123!");
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Paula$/, level: 1 })).toBeVisible();
  await expect(page.getByText(/1 item atrasado e 1 comprovante para conferir\./)).toBeVisible();

  const fazerAgora = page.locator("#fazer-agora");
  for (const nome of [nomes.atrasada, nomes.hoje, nomes.distante, nomes.subtarefa]) {
    await expect(fazerAgora.getByRole("link", { name: item(nome) })).toBeVisible();
  }
  await expect(fazerAgora.getByRole("link", { name: item(nomes.aguardando) })).toHaveCount(0);
  await expect(fazerAgora.getByRole("link", { name: item(nomes.esperaCliente) })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Aguardando outras pessoas/ })).toContainText("2");
  await expect(page.getByText("6 itens seus abertos")).toBeVisible();

  // Aguardando outras pessoas: a subtarefa da colega, com o nome dela e Cobrar.
  const aguardando = page.locator("#aguardando");
  await expect(aguardando.getByRole("link", { name: new RegExp(`Parte da colega ${sufixo}`) })).toBeVisible();
  await expect(aguardando).toContainText("Colega de teste");
  const clienteEmEspera = aguardando.getByRole("listitem").filter({ hasText: nomes.esperaCliente });
  await expect(clienteEmEspera).toContainText(`Cliente painel interno ${sufixo}`);
  await expect(clienteEmEspera).toContainText("Aguardando documento do cliente");
  await expect(clienteEmEspera.getByRole("button", { name: "Cobrar" })).toHaveCount(0);
  await expect(aguardando.getByText(nomes.esperaOrgao)).toHaveCount(0);
  await aguardando.getByRole("button", { name: "Cobrar" }).click();
  await expect(aguardando.getByRole("button", { name: "Cobrança enviada" })).toBeVisible();

  // Menções e comentários: a menção não lida leva ao item.
  const mencoes = page.getByRole("region", { name: /Menções e comentários/ });
  await expect(mencoes.getByRole("link", { name: `Colega ${sufixo} mencionou você em um comentário.` })).toBeVisible();

  // Comprovantes para conferir: o envio do externo, confirmado no próprio Painel.
  const conferir = page.locator("#conferir");
  const projetos = await page.context().newPage();
  await projetos.setViewportSize({ width: 900, height: 900 });
  await projetos.goto("/meus-projetos");
  const cartao = projetos.getByRole("listitem").filter({ has: projetos.getByRole("heading", { name: `Projeto painel ${sufixo}` }) });
  await expect(cartao.getByText("1 para conferir")).toBeVisible();
  await expect(cartao.getByText("2 aguardando terceiros")).toBeVisible();
  await expect(cartao.locator("dt", { hasText: "Minhas pendências" }).locator("..")).toContainText("6");
  const grade = cartao.locator("..");
  await expect(grade).toHaveCSS("grid-template-columns", /^[\d.]+px$/);
  await projetos.setViewportSize({ width: 1440, height: 900 });
  await expect(grade).toHaveCSS("grid-template-columns", /^[\d.]+px [\d.]+px [\d.]+px$/);
  await expect(conferir.getByRole("link", { name: item(nomes.doExterno) })).toBeVisible();
  await expect(conferir).toContainText("Enviado por Carlos Externo hoje,");
  await conferir.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.locator("#conferir")).toHaveCount(0);
  await projetos.reload();
  await expect(cartao).toBeVisible();
  await expect(cartao.getByText(/para conferir/)).toHaveCount(0);
  await projetos.close();
  await expect(page.getByRole("link", { name: /Para conferir/ })).toContainText("0");

  // Filtro por prazo: só o atrasado.
  await fazerAgora.getByRole("link", { name: /^Atrasados/ }).click();
  await expect(page).toHaveURL(/filtro=atrasados/);
  await expect(fazerAgora.getByRole("link", { name: item(nomes.atrasada) })).toBeVisible();
  await expect(fazerAgora.getByRole("link", { name: item(nomes.hoje) })).toHaveCount(0);

  // Dia da faixa da semana: só o que vence hoje.
  await page.getByRole("navigation", { name: "Semana" }).getByRole("link", { name: /^Hoje, dia/ }).click();
  await expect(page).toHaveURL(/dia=\d{4}-\d{2}-\d{2}/);
  await expect(fazerAgora.getByRole("link", { name: item(nomes.hoje) })).toBeVisible();
  await expect(fazerAgora.getByRole("link", { name: item(nomes.atrasada) })).toHaveCount(0);

  // Concluir na linha abre a janela com o comentário opcional e envia o pedido; o item sai de "Fazer agora" porque já está
  // com a administração.
  await fazerAgora.getByRole("button", { name: `Concluir ${nomes.hoje}` }).click();
  const janela = page.getByRole("dialog", { name: `Concluir "${nomes.hoje}"` });
  await janela.getByLabel("Comentário (opcional)").fill("Feito pelo painel.");
  await janela.getByRole("button", { name: "Enviar para confirmação" }).click();
  await expect(fazerAgora.getByRole("link", { name: item(nomes.hoje) })).toHaveCount(0);
  await expect(fazerAgora.getByText("Nada neste filtro.")).toBeVisible();
  await expect(aguardando.getByRole("link", { name: item(nomes.hoje) })).toBeVisible();
  await expect(page.getByText("6 itens seus abertos")).toBeVisible();

  // No celular, a faixa da semana rola dentro dela e a página não ganha rolagem lateral.
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/painel");
  await expect(fazerAgora.getByRole("link", { name: item(nomes.subtarefa) })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.goto("/minhas-tarefas?situacao=atrasado");
  const filtroEspera = page.getByRole("button", { name: /^Aguardando outras pessoas/ });
  await expect(filtroEspera).toContainText("1");
  await filtroEspera.click();
  await expect(page).toHaveURL(/aguardando=1/);
  const minhas = page.getByRole("region", { name: "Tabela de minhas tarefas" });
  await expect(minhas.getByRole("link", { name: item(nomes.esperaCliente) })).toBeVisible();
  await expect(minhas.getByRole("link", { name: item(nomes.atrasada) })).toHaveCount(0);

  await page.getByRole("link", { name: /^Da equipe/ }).click();
  await expect(page).toHaveURL(/aba=equipe/);
  const equipe = page.getByRole("region", { name: "Tabela de itens da equipe" });
  await expect(equipe).toBeVisible();
  await expect(filtroEspera).toHaveAttribute("aria-pressed", "false");
  await filtroEspera.click();
  await expect(page).toHaveURL(/aguardando=1/);
  await expect(equipe.getByRole("link", { name: item(nomes.esperaOrgao) })).toBeVisible();
  await expect(equipe.getByRole("link", { name: new RegExp(`Parte da colega ${sufixo}`) })).toBeVisible();
  await expect(equipe.getByRole("link", { name: item(nomes.aguardando) })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Exportar PDF" })).toHaveAttribute("href", /aguardando=1/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
