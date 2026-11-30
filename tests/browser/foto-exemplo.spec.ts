import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomBytes(6).toString("hex");
const senha = "SenhaForte123!";
const tokenAdmin = randomBytes(32).toString("hex");
const tokenExterno = randomBytes(32).toString("hex");
let clienteId = "";
let tarefaId = "";
const nomeTarefa = `Tarefa foto ${sufixo}`;

const semRolagemLateral = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: `Cliente foto ${sufixo}`, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await db.projeto.create({ data: { clienteId, nome: `Projeto foto ${sufixo}` } });
  const admin = await db.usuario.create({ data: { nome: "Admin Foto", email: `admin-foto-${sufixo}@teste.local`, perfil: "ADMIN" } });
  const externo = await db.usuario.create({ data: { nome: "Externo Foto", email: `externo-foto-${sufixo}@teste.local`, perfil: "ADMIN_EXTERNO" } });
  for (const [usuarioId, token] of [[admin.id, tokenAdmin], [externo.id, tokenExterno]] as const) {
    await db.tokenAcesso.create({ data: { usuarioId, tipo: "DEFINIR_SENHA", tokenHash: createHash("sha256").update(token).digest("hex"), expiraEm: new Date(Date.now() + 3_600_000) } });
  }
  const tarefa = await db.tarefa.create({ data: {
    projetoId: projeto.id,
    nome: nomeTarefa,
    prazo: new Date("2031-05-10T00:00:00.000Z"),
    comprovanteExigido: true,
    comprovanteQuantidade: 1,
    comprovanteInstrucoes: ["Fotografar a plaqueta inteira"],
  } });
  tarefaId = tarefa.id;
  await db.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefa.id } });
  await db.tarefa.update({ where: { id: tarefa.id }, data: { responsavelUsuarioId: externo.id } });
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { contains: sufixo } } });
  await db.$disconnect();
});

test("a administração anexa e remove a foto, que o externo vê no envio antes da remoção", async ({ page, browser }) => {
  await page.goto(`/definir-senha?token=${tokenAdmin}`);
  await page.getByLabel("Nova senha").fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/tarefas/${tarefaId}/editar`);
  await expect(page).toHaveURL(new RegExp(`/tarefas/${tarefaId}/editar$`));
  await expect(page.getByRole("heading", { name: "Editar tarefa" })).toBeVisible();
  await expect(page.getByLabel("Exigir comprovante para concluir")).toBeChecked();
  await page.locator('input[type="file"][name="comprovanteExemplo"]').setInputFiles({
    name: "exemplo.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bN8AAAAASUVORK5CYII=", "base64"),
  });
  await expect(page.getByAltText("Prévia da foto de exemplo")).toBeVisible();
  expect(await semRolagemLateral(page)).toBe(true);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page).toHaveURL(new RegExp(`/tarefas/${tarefaId}$`));
  const atual = await db.tarefa.findUniqueOrThrow({ where: { id: tarefaId }, select: { comprovanteExemploChave: true } });
  expect(atual.comprovanteExemploChave).toMatch(/^exemplos\/[0-9a-f-]{36}\.png$/);

  const navegadorExterno = await browser.newContext({ baseURL: "http://localhost:3105" });
  const paginaExterna = await navegadorExterno.newPage();
  await paginaExterna.setViewportSize({ width: 375, height: 812 });
  await paginaExterna.goto(`/definir-senha?token=${tokenExterno}`);
  await paginaExterna.getByLabel("Nova senha").fill(senha);
  await paginaExterna.getByLabel("Confirmar senha").fill(senha);
  await paginaExterna.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(paginaExterna.getByRole("heading", { name: /Olá, Externo/ })).toBeVisible();
  const tarefaNaLista = paginaExterna.getByRole("link", { name: new RegExp(nomeTarefa) });
  await expect(tarefaNaLista).toBeVisible();
  await tarefaNaLista.click();
  await expect(paginaExterna.getByRole("heading", { name: "Enviar comprovante" })).toBeVisible();
  await expect(paginaExterna.getByText("Fotografar a plaqueta inteira")).toBeVisible();
  const foto = paginaExterna.getByAltText("Exemplo do comprovante esperado");
  await expect(foto).toBeVisible();
  await expect.poll(() => foto.evaluate((imagem: HTMLImageElement) => imagem.naturalWidth)).toBeGreaterThan(0);
  expect(await semRolagemLateral(paginaExterna)).toBe(true);
  await paginaExterna.setViewportSize({ width: 1280, height: 800 });
  expect(await semRolagemLateral(paginaExterna)).toBe(true);
  await navegadorExterno.close();

  await test.step("Remover foto no formulário da administração", async () => {
    await page.goto(`/tarefas/${tarefaId}/editar`);
    const previa = page.getByAltText("Prévia da foto de exemplo");
    await expect(previa).toBeVisible();
    await page.getByRole("button", { name: "Remover foto" }).click();
    await expect(previa).toHaveCount(0);
    await expect(page.getByText("A foto atual será removida ao salvar.")).toBeVisible();
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page).toHaveURL(new RegExp(`/tarefas/${tarefaId}$`));
    const aposRemocao = await db.tarefa.findUniqueOrThrow({ where: { id: tarefaId }, select: { comprovanteExemploChave: true } });
    expect(aposRemocao.comprovanteExemploChave).toBeNull();
  });
});
