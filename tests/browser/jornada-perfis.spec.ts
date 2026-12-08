/**
 * Jornada encadeada dos quatro perfis: o trabalho de um vira a entrada do próximo, como no uso real.
 *
 * Só o primeiro administrador é semeado (como faz o `prisma/seed.ts`); o resto nasce pela interface: a administração cadastra
 * cliente, prestador, projeto, a equipe interna, o colaborador externo do prestador e a tarefa com comprovante exigido; o
 * interno cria e começa uma subtarefa e comenta (uma atualização visível ao cliente e outra só da equipe); o externo anexa o
 * comprovante pelo celular e pede a conclusão; o interno confirma o envio; a administração vê o aviso e o "Ver como
 * cliente"; o cliente vê no portal a tarefa concluída e só a atualização liberada. Fecham a jornada as rotas negadas de cada
 * perfil e a desativação do externo, que derruba a sessão aberta.
 *
 * Os convites saem pelo "Gerar link de acesso" e pelo "Criar acesso do cliente", lidos da tela: sem RESEND_API_KEY o sistema
 * oferece o link para compartilhar. O comprovante sobe de verdade para o MinIO de teste (`/api/comprovantes`).
 *
 * Roteiro manual equivalente, para repetir no staging: `docs/roteiro-jornadas-por-perfil.md`.
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";
import {
  CELULAR,
  DESKTOP,
  criarAdminComConvite,
  definirSenhaEEntrar,
  entrarComSenha,
  gerarCpf,
  novaSessao,
  semRolagemLateral,
} from "./apoio/sessao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const nome = (texto: string) => `${texto} ${sufixo}`;
const email = (quem: string) => `jornada-${quem}-${sufixo}@teste.local`;

const pessoas = {
  admin: { nome: "Talita Jornada", email: email("admin") },
  interno: { nome: "Igor Interno", email: email("interno") },
  externo: { nome: "Elisa Externa", email: email("externo") },
  cliente: { nome: nome("Clara Cliente"), email: email("cliente") },
};
const nomes = {
  prestador: nome("Laboratório Jornada"),
  projeto: nome("Licença de operação"),
  tarefa: nome("Fotos do medidor"),
  subtarefa: nome("Separar documentos"),
  outroProjeto: nome("Projeto de outra empresa"),
};
const TEXTO_CLIENTE = `Vistoria agendada com o órgão ambiental ${sufixo}.`;
const TEXTO_INTERNO = `Anotação só da equipe ${sufixo}.`;
const OBSERVACAO = `Medidor fotografado na visita ${sufixo}.`;
// PNG de 1 pixel: o upload real passa pela conferência de tipo do servidor.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bN8AAAAASUVORK5CYII=", "base64");

// Estado que passa de uma etapa para a seguinte.
let tokenAdmin = "";
let clienteId = "";
let projetoId = "";
let tarefaId = "";
let outroProjetoId = "";
const convites: Partial<Record<"interno" | "externo" | "cliente", string>> = {};
const sessoes: Partial<Record<keyof typeof pessoas, { contexto: BrowserContext; page: Page }>> = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  ({ token: tokenAdmin } = await criarAdminComConvite(db, pessoas.admin.nome, pessoas.admin.email));
  // Outra empresa, que o cliente da jornada não pode enxergar pelo portal.
  const outro = await db.cliente.create({ data: { razaoSocial: nome("Outra Empresa"), segmento: "Teste", origemContato: "Teste" } });
  outroProjetoId = (await db.projeto.create({ data: { clienteId: outro.id, nome: nomes.outroProjeto, status: "EM_ANDAMENTO" } })).id;
});

test.afterAll(async () => {
  for (const sessao of Object.values(sessoes)) await sessao?.contexto.close();
  const usuarios = await db.usuario.findMany({ where: { email: { contains: sufixo } }, select: { id: true } });
  const usuarioIds = usuarios.map((u) => u.id);
  // Pelo sufixo, e não pelos ids capturados: uma etapa que falha no meio já pode ter criado o registro.
  const clientes = await db.cliente.findMany({ where: { razaoSocial: { contains: sufixo } }, select: { id: true } });
  const clienteIds = clientes.map((c) => c.id);
  const tarefas = await db.tarefa.findMany({ where: { projeto: { clienteId: { in: clienteIds } } }, select: { id: true } });
  const tarefaIds = tarefas.map((t) => t.id);
  // O histórico de pedidos e comentários referencia os autores: sai antes dos usuários.
  if (tarefaIds.length) {
    await db.solicitacaoConclusao.deleteMany({ where: { tarefaId: { in: tarefaIds } } });
    await db.arquivoComprovante.deleteMany({ where: { tarefaId: { in: tarefaIds } } });
  }
  if (clienteIds.length) await db.cliente.deleteMany({ where: { id: { in: clienteIds } } });
  if (usuarioIds.length) {
    await db.notificacao.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await db.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
  }
  await db.prestador.deleteMany({ where: { nome: nomes.prestador } });
  await db.$disconnect();
});

/** A sessão de um perfil, aberta na primeira vez que ele aparece na jornada. */
async function sessaoDe(
  browser: import("@playwright/test").Browser,
  quem: keyof typeof pessoas,
  viewport: { width: number; height: number } = DESKTOP,
) {
  if (!sessoes[quem]) sessoes[quem] = await novaSessao(browser, viewport);
  const sessao = sessoes[quem]!;
  await sessao.page.setViewportSize(viewport);
  return sessao.page;
}

/** Abre o "Gerar link de acesso" da linha do usuário na lista e devolve o link exibido. */
async function linkDeConvite(page: Page, emailDoUsuario: string) {
  await page.goto(`/usuarios?busca=${encodeURIComponent(emailDoUsuario)}`);
  const linha = page.getByRole("row").filter({ hasText: emailDoUsuario });
  const botao = linha.getByRole("button", { name: "Gerar link de acesso" });
  await aguardarHidratacao(botao);
  await botao.click();
  const campo = page.getByRole("dialog", { name: "Link de acesso" }).getByLabel("Link de acesso para compartilhar");
  await expect(campo).toHaveValue(/\/definir-senha\?token=/);
  const link = await campo.inputValue();
  await page.getByRole("dialog", { name: "Link de acesso" }).getByRole("button", { name: "Fechar", exact: true }).click();
  return link;
}

test("1. administração: entra pelo convite e monta cliente, prestador e projeto", async ({ browser }) => {
  const page = await sessaoDe(browser, "admin");
  await definirSenhaEEntrar(page, tokenAdmin);
  await expect(page).toHaveURL(/\/painel$/);
  await expect(page.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();

  // Cliente pessoa física, digitado à mão (a consulta de CNPJ é rede externa).
  await page.goto("/clientes/novo");
  const pessoaFisica = page.getByRole("button", { name: "Pessoa Física" });
  await aguardarHidratacao(pessoaFisica);
  await pessoaFisica.click();
  // O seletor de Estado consulta o IBGE por server action (até 5 s) e o Next roda as actions da página uma de cada vez: um
  // "Salvar" clicado antes de a lista chegar fica na fila atrás dela. Quem usa a tela espera o "Carregando…" sumir, seja
  // pela lista, seja pelo campo de texto que aparece quando o serviço falha.
  await expect(page.locator("option", { hasText: "Carregando…" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Nome" }).first().fill(pessoas.cliente.nome);
  await page.getByRole("textbox", { name: "CPF" }).first().fill(gerarCpf());
  await page.getByRole("textbox", { name: "E-mail" }).first().fill(pessoas.cliente.email);
  await page.getByRole("button", { name: "Salvar" }).click();
  // A ficha abre depois do redirecionamento; "/clientes/novo" também casaria com um padrão de id.
  await expect(page.getByRole("heading", { name: pessoas.cliente.nome, level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/clientes\/(?!novo$)[a-z0-9]+$/);
  clienteId = page.url().split("/").pop()!;

  // Prestador de serviço, pela aba de Configurações.
  await page.goto("/configuracoes?aba=prestadores");
  const campoPrestador = page.getByRole("textbox", { name: "Nome do prestador" }).first();
  await aguardarHidratacao(campoPrestador);
  await campoPrestador.fill(nomes.prestador);
  await page.getByRole("button", { name: "Cadastrar prestador" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Prestador cadastrado." })).toBeVisible();

  // Projeto do cliente, pela ficha.
  await page.goto(`/clientes/${clienteId}`);
  await page.getByRole("link", { name: /Novo projeto/ }).first().click();
  const nomeProjeto = page.getByLabel("Nome do projeto");
  await aguardarHidratacao(nomeProjeto);
  await nomeProjeto.fill(nomes.projeto);
  await page.getByLabel("Valor contratado em reais").fill("12000");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByRole("heading", { name: nomes.projeto, level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/projetos\/(?!novo$)[a-z0-9]+$/);
  projetoId = page.url().split("/").pop()!;
});

test("2. administração: cadastra a equipe, o externo do prestador, a tarefa e o acesso do cliente", async ({ browser }) => {
  const page = await sessaoDe(browser, "admin");

  // Colaborador interno da Múltiplus, atribuído ao projeto.
  await page.goto("/usuarios/novo");
  const campoNome = page.getByRole("textbox", { name: "Nome" });
  await aguardarHidratacao(campoNome);
  await campoNome.fill(pessoas.interno.nome);
  await page.getByRole("textbox", { name: "E-mail" }).fill(pessoas.interno.email);
  await expect(page.getByRole("radio", { name: /Colaborador interno/ })).toBeChecked();
  await page.getByRole("checkbox", { name: nomes.projeto }).check();
  await page.getByRole("button", { name: "Salvar e enviar convite" }).click();
  await expect(page).toHaveURL(/\/usuarios\?convite=/);

  // Colaborador externo do prestador; a tarefa dele vem a seguir.
  await page.goto("/usuarios/novo");
  await aguardarHidratacao(page.getByRole("textbox", { name: "Nome" }));
  await page.getByRole("textbox", { name: "Nome" }).fill(pessoas.externo.nome);
  await page.getByRole("textbox", { name: "E-mail" }).fill(pessoas.externo.email);
  await page.getByRole("combobox", { name: "Empresa" }).selectOption({ label: nomes.prestador });
  await expect(page.getByRole("radio", { name: /Colaborador externo/ })).toBeChecked();
  await page.getByRole("button", { name: "Salvar e enviar convite" }).click();
  await expect(page).toHaveURL(/\/usuarios\?convite=/);

  // Tarefa com comprovante exigido e o externo como responsável (a atribuição nasce junto).
  await page.goto(`/projetos/${projetoId}/tarefas/nova`);
  await page.locator('input[name="nome"]').fill(nomes.tarefa);
  await page.locator('input[name="prazo"]').fill("2031-03-15");
  await page.locator('select[name="responsavelId"]').selectOption({ label: `${pessoas.externo.nome} · Equipe` });
  const exigir = page.getByLabel("Exigir comprovante para concluir");
  await aguardarHidratacao(exigir);
  await exigir.check();
  await page.getByLabel("Quantidade de fotos ou arquivos").fill("1");
  await page.getByLabel("O que enviar (um item por linha)").fill("Foto do medidor com o número visível");
  await page.getByRole("button", { name: "Criar tarefa" }).click();
  await expect(page.getByRole("heading", { name: nomes.tarefa, level: 1 })).toBeVisible();
  const tarefa = await db.tarefa.findFirstOrThrow({ where: { projetoId, nome: nomes.tarefa } });
  tarefaId = tarefa.id;
  expect(tarefa.comprovanteExigido).toBe(true);

  const externo = await db.usuario.findUniqueOrThrow({ where: { email: pessoas.externo.email }, include: { prestador: true, atribuicoes: true } });
  expect(externo.perfil).toBe("ADMIN_EXTERNO");
  expect(externo.prestador?.nome).toBe(nomes.prestador);
  expect(externo.atribuicoes.map((a) => a.entidadeId)).toEqual([tarefaId]);

  // Acesso do cliente ao portal, pela ficha.
  await page.goto(`/clientes/${clienteId}`);
  const criarAcesso = page.getByRole("button", { name: "Criar acesso do cliente" });
  await aguardarHidratacao(criarAcesso);
  await criarAcesso.click();
  const campoLinkCliente = page.getByLabel("Link para definir a senha do cliente");
  await expect(campoLinkCliente).toHaveValue(/\/definir-senha\?token=/);
  convites.cliente = await campoLinkCliente.inputValue();

  convites.interno = await linkDeConvite(page, pessoas.interno.email);
  convites.externo = await linkDeConvite(page, pessoas.externo.email);
  expect(await semRolagemLateral(page)).toBe(true);
});

test("3. equipe interna: vê o projeto, cria e começa uma subtarefa e comenta", async ({ browser }) => {
  const page = await sessaoDe(browser, "interno");
  await definirSenhaEEntrar(page, convites.interno!);
  await expect(page).toHaveURL(/\/painel$/);
  await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite), Igor$/, level: 1 })).toBeVisible();

  await page.goto("/meus-clientes");
  await expect(page.getByText(pessoas.cliente.nome).first()).toBeVisible();
  await page.goto("/meus-projetos");
  await expect(page.getByRole("link", { name: new RegExp(nomes.projeto) }).first()).toBeVisible();

  // Subtarefa nova, com ele mesmo como responsável, e o "Começar".
  await page.goto(`/minhas-tarefas/${tarefaId}`);
  await expect(page.getByRole("heading", { name: nomes.tarefa, level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "+ Nova subtarefa" }).click();
  await expect(page.getByRole("heading", { name: "Nova subtarefa", level: 1 })).toBeVisible();
  await page.locator('input[name="titulo"]').fill(nomes.subtarefa);
  await page.locator('select[name="responsavelId"]').selectOption({ label: pessoas.interno.nome });
  await page.getByRole("button", { name: "Criar subtarefa" }).click();
  await expect(page).toHaveURL(new RegExp(`/minhas-tarefas/${tarefaId}$`));
  const subtarefa = await db.subtarefa.findFirstOrThrow({ where: { tarefaId, titulo: nomes.subtarefa } });
  await page.goto(`/minhas-tarefas/${tarefaId}?subtarefa=${subtarefa.id}`);
  const item = page.locator(`#subtarefa-${subtarefa.id}`);
  await item.getByRole("button", { name: "Começar" }).click();
  await expect.poll(async () => (await db.subtarefa.findUniqueOrThrow({ where: { id: subtarefa.id } })).status).toBe("EM_ANDAMENTO");

  // Duas atualizações na tarefa: uma liberada ao cliente e outra só da equipe.
  for (const [texto, visivel] of [[TEXTO_CLIENTE, true], [TEXTO_INTERNO, false]] as const) {
    await page.goto(`/minhas-tarefas/${tarefaId}`);
    const campo = page.getByPlaceholder("Escreva uma atualização para este item").last();
    await aguardarHidratacao(campo);
    await campo.fill(texto);
    if (visivel) await page.getByRole("checkbox", { name: /Visível ao cliente/ }).last().check();
    await page.getByRole("button", { name: "Publicar comentário" }).last().click();
    await expect(page.getByRole("status").filter({ hasText: "Comentário publicado." })).toBeVisible();
    await expect(page.getByText(texto)).toBeVisible();
  }
  expect(await semRolagemLateral(page)).toBe(true);
});

test("4. colaborador externo: no celular, anexa o comprovante e pede a conclusão", async ({ browser }) => {
  const page = await sessaoDe(browser, "externo", CELULAR);
  await definirSenhaEEntrar(page, convites.externo!);
  await expect(page).toHaveURL(/\/minhas-tarefas$/);
  await expect(page.getByRole("heading", { name: "Olá, Elisa", level: 1 })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);

  await page.getByRole("link", { name: new RegExp(nomes.tarefa) }).first().click();
  await expect(page.getByRole("heading", { name: "Enviar comprovante", level: 2 })).toBeVisible();
  await expect(page.getByText("Foto do medidor com o número visível")).toBeVisible();
  // O externo não lê os comentários da equipe, nem os liberados ao cliente.
  await expect(page.getByText(TEXTO_INTERNO)).toHaveCount(0);
  await expect(page.getByText("0 de 1 arquivo exigido")).toBeVisible();

  const galeria = page.locator('input[type="file"]:not([capture])');
  await aguardarHidratacao(page.getByLabel("Observação (opcional)"));
  await galeria.setInputFiles({ name: "medidor.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("1 de 1 arquivo exigido")).toBeVisible();
  await expect(page.getByText("medidor.png")).toBeVisible();
  await page.getByLabel("Observação (opcional)").fill(OBSERVACAO);
  await page.getByRole("button", { name: "Enviar comprovante" }).click();
  await expect(page.getByRole("heading", { name: "Comprovantes da tarefa", level: 3 })).toBeVisible();
  await expect(page.getByText("Aguardando conferência").first()).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);

  const pedido = await db.solicitacaoConclusao.findFirstOrThrow({ where: { tarefaId }, include: { arquivos: true } });
  expect(pedido.status).toBe("PENDENTE");
  expect(pedido.arquivos).toHaveLength(1);
});

test("5. equipe interna: confere o comprovante e confirma o envio", async ({ browser }) => {
  const page = await sessaoDe(browser, "interno");
  await page.goto(`/minhas-tarefas/${tarefaId}`);
  const envios = page.getByRole("region", { name: "Comprovantes da tarefa" });
  await expect(envios.getByText(OBSERVACAO)).toBeVisible();
  await expect(envios.getByRole("link", { name: /medidor\.png/ })).toBeVisible();
  const confirmar = envios.getByRole("button", { name: "Confirmar envio" });
  await aguardarHidratacao(confirmar);
  await confirmar.click();
  await expect(envios.getByText("Confirmado", { exact: true })).toBeVisible();
  await expect.poll(async () => (await db.tarefa.findUniqueOrThrow({ where: { id: tarefaId } })).status).toBe("CONCLUIDO");
});

test("6. administração: recebe o aviso e vê o portal como o cliente", async ({ browser }) => {
  const page = await sessaoDe(browser, "admin");
  // O aviso é disparado depois da gravação; recarrega até chegar.
  await expect(async () => {
    await page.goto("/notificacoes");
    await expect(page.getByText(new RegExp(`pediu a conclusão da tarefa ${nomes.tarefa}`)).first()).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  // A lista esconde as concluídas por padrão; `todos=1` é o "Mostrar concluídas e canceladas".
  await page.goto(`/tarefas?projeto=${projetoId}&todos=1`);
  const linhaDaTarefa = page.getByRole("region", { name: "Tabela de tarefas" }).getByRole("row").filter({ hasText: nomes.tarefa });
  await expect(linhaDaTarefa.getByRole("link", { name: nomes.tarefa, exact: true })).toBeVisible();
  await expect(linhaDaTarefa.getByText("Concluída")).toBeVisible();
  await page.goto(`/tarefas/${tarefaId}`);
  await expect(page.getByText(/Concluída/).first()).toBeVisible();

  // O painel mostra a última atualização (a conclusão, registrada sozinha); o detalhe do projeto traz a liberada ao cliente.
  await page.goto(`/clientes/${clienteId}/como-cliente`);
  await expect(page.getByText(`Etapa concluída: ${nomes.tarefa}`).first()).toBeVisible();
  await page.goto(`/clientes/${clienteId}/como-cliente/${projetoId}`);
  await expect(page.getByText(TEXTO_CLIENTE).first()).toBeVisible();
  await expect(page.getByText(TEXTO_INTERNO)).toHaveCount(0);
  expect(await semRolagemLateral(page)).toBe(true);
});

test("7. cliente: no portal, vê a tarefa concluída e só a atualização liberada", async ({ browser }) => {
  const page = await sessaoDe(browser, "cliente", CELULAR);
  await definirSenhaEEntrar(page, convites.cliente!);
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole("heading", { name: /^Olá, Clara/, level: 1 })).toBeVisible();
  await expect(page.getByText(`Etapa concluída: ${nomes.tarefa}`).first()).toBeVisible();
  await expect(page.getByText(TEXTO_INTERNO)).toHaveCount(0);
  expect(await semRolagemLateral(page)).toBe(true);

  await page.goto("/portal/projetos");
  await page.getByRole("link", { name: nomes.projeto }).first().click();
  await expect(page.getByRole("heading", { name: nomes.projeto, level: 1 })).toBeVisible();
  await expect(page.getByText(nomes.tarefa).first()).toBeVisible();
  await expect(page.getByText(TEXTO_CLIENTE).first()).toBeVisible();
  await expect(page.getByText(TEXTO_INTERNO)).toHaveCount(0);
  // Nada da Múltiplus por dentro: nem a observação do comprovante nem a subtarefa interna.
  await expect(page.getByText(OBSERVACAO)).toHaveCount(0);
  expect(await semRolagemLateral(page)).toBe(true);

  await page.setViewportSize(DESKTOP);
  await page.goto("/portal/relatorios");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);

  // Projeto de outra empresa, pela URL: o RLS não devolve o projeto e a página responde 404.
  const resposta = await page.goto(`/portal/${outroProjetoId}`);
  expect(resposta?.status()).toBe(404);
  await expect(page.getByText(nomes.outroProjeto)).toHaveCount(0);
});

test("8. cada perfil é mandado de volta à própria tela inicial nas rotas de outro perfil", async ({ browser }) => {
  const negadas: Array<[keyof typeof pessoas, string[], RegExp]> = [
    ["interno", ["/usuarios", "/configuracoes", "/clientes", "/portal"], /\/painel$/],
    ["externo", ["/meus-projetos", "/meus-clientes", "/clientes", "/usuarios", "/portal", "/painel"], /\/minhas-tarefas$/],
    ["cliente", ["/painel", "/minhas-tarefas", "/usuarios", "/clientes", "/configuracoes"], /\/portal$/],
    ["admin", ["/portal", "/minhas-tarefas"], /\/painel$/],
  ];
  for (const [quem, rotas, inicial] of negadas) {
    const page = await sessaoDe(browser, quem, quem === "externo" ? CELULAR : DESKTOP);
    for (const rota of rotas) {
      await page.goto(rota);
      await expect(page, `${quem} em ${rota}`).toHaveURL(inicial);
    }
  }
});

test("9. administração desativa o externo: a sessão aberta cai e o login é recusado", async ({ browser }) => {
  const admin = await sessaoDe(browser, "admin");
  await admin.goto(`/usuarios?busca=${encodeURIComponent(pessoas.externo.email)}`);
  const linha = admin.getByRole("row").filter({ hasText: pessoas.externo.email });
  const desativar = linha.getByRole("button", { name: "Desativar", exact: true });
  await aguardarHidratacao(desativar);
  await desativar.click();
  await linha.getByRole("button", { name: "Confirmar desativação" }).click();
  await expect.poll(async () => (await db.usuario.findUniqueOrThrow({ where: { email: pessoas.externo.email } })).ativo).toBe(false);

  const externo = await sessaoDe(browser, "externo", CELULAR);
  await externo.goto("/minhas-tarefas");
  await expect(externo).toHaveURL(/\/login/);
  await entrarComSenha(externo, pessoas.externo.email);
  await expect(externo).toHaveURL(/\/login/);
  await expect(externo.getByRole("heading", { name: "Olá, Elisa" })).toHaveCount(0);
});
