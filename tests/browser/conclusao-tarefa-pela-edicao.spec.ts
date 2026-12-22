import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import { randomUUID } from "node:crypto";
import { validarDestinosDeTeste } from "../integration/setup/banco-teste-seguro";
import { aguardarHidratacao } from "./hidratacao";

validarDestinosDeTeste(process.env.TEST_DATABASE_URL, process.env.TEST_APP_DATABASE_URL);
const db = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
const sufixo = randomUUID();
const email = `admin-conclusao-${sufixo}@teste.local`;
const emailExterno = `externo-conclusao-${sufixo}@teste.local`;
const senha = "SenhaForte123!";
const data = (dia: string) => new Date(`${dia}T00:00:00.000Z`);
let clienteId: string;
let projetoId: string;
let externoId: string;

test.beforeAll(async () => {
  const cliente = await db.cliente.create({ data: { razaoSocial: `Cliente da recorrência ${sufixo}`, segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  projetoId = (await db.projeto.create({ data: { clienteId, nome: "Projeto da recorrência", status: "EM_ANDAMENTO" } })).id;
  await db.usuario.create({ data: { nome: "Admin da recorrência", perfil: "ADMIN", email, senhaHash: await hash(senha, 10) } });
  externoId = (await db.usuario.create({ data: { nome: "Externo da recorrência", perfil: "ADMIN_EXTERNO", email: emailExterno } })).id;
});

test.afterAll(async () => {
  if (clienteId) await db.cliente.delete({ where: { id: clienteId } });
  await db.usuario.deleteMany({ where: { email: { in: [email, emailExterno] } } });
  await db.$disconnect();
});

for (const comPedido of [false, true]) {
  test(`a administração conclui tarefa recorrente pela edição ${comPedido ? "com" : "sem"} pedido pendente`, async ({ page }) => {
    await page.setViewportSize({ width: comPedido ? 375 : 1280, height: 812 });
    const tarefa = await db.tarefa.create({ data: {
      projetoId, nome: comPedido ? "Coleta com envio" : "Coleta administrativa", prazo: data("2027-01-10"), prazoOriginal: data("2027-01-10"),
      status: "EM_ANDAMENTO", periodicidade: "MENSAL",
    } });
    if (comPedido) {
      const pedido = await db.solicitacaoConclusao.create({ data: {
        tarefaId: tarefa.id, solicitadoPorId: externoId, solicitadoPorNome: "Externo da recorrência", statusAnterior: "EM_ANDAMENTO",
      } });
      await db.arquivoComprovante.create({ data: {
        tarefaId: tarefa.id, solicitacaoId: pedido.id, chave: `recorrencia/${sufixo}.pdf`, nomeOriginal: "coleta.pdf", tipo: "application/pdf",
        tamanhoBytes: 10, enviadoPorId: externoId, enviadoPorNome: "Externo da recorrência",
      } });
    }

    await page.goto(`/tarefas/${tarefa.id}/editar`);
    const entrar = page.getByRole("button", { name: "Entrar", exact: true });
    await aguardarHidratacao(entrar);
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await entrar.click();
    await expect(page.getByRole("heading", { name: "Editar tarefa" })).toBeVisible();

    const status = page.getByRole("combobox", { name: /^Status/ });
    await aguardarHidratacao(status);
    await status.selectOption("CONCLUIDO");
    await page.getByLabel(/^Prazo/).fill("2027-01-20");
    await expect(page.getByText("Próxima ocorrência ao salvar: 10/02/2027.", { exact: true })).toBeVisible();
    const avisoDoPedido = page.getByText("Salvar também confirma o pedido de conclusão pendente.");
    if (comPedido) await expect(avisoDoPedido).toBeVisible();
    else await expect(avisoDoPedido).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.getByRole("button", { name: "Salvar alterações", exact: true }).click();
    await expect(page).toHaveURL(new URL(`/tarefas/${tarefa.id}`, page.url()).href);
    if (comPedido) await expect(page.getByText(/Confirmado por Admin da recorrência/)).toBeVisible();
    const ocorrencias = await db.tarefa.findMany({ where: { serieId: tarefa.id } });
    expect(ocorrencias).toMatchObject([{ prazo: data("2027-02-10"), status: "A_INICIAR" }]);
  });
}
