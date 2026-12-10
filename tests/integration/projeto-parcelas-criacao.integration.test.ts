/**
 * Detalhe do projeto (análise docs/analises/projeto-parcelas-e-criado-por.md, aprovada em 2026-12-09): parcelas do valor
 * contratado (só da administração, 1 a 120) e o registro da criação do projeto no histórico, que alimenta o "Criado por".
 */
import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { duplicarProjeto } from "@/lib/duplicar-projeto";
import { atualizarProjeto, buscarProjeto, criarProjeto } from "@/lib/projetos-tarefas";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

let clienteId: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let clienteCtx: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@parcelas-criacao.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

const valor = (texto: string) => new Prisma.Decimal(texto);

beforeAll(async () => {
  await limparFixtures();
  clienteId = (await ownerDb.cliente.create({ data: { razaoSocial: "Cliente Parcelas", tipo: "PESSOA_FISICA", segmento: "Teste", origemContato: "Teste" } })).id;
  [admin, interno, clienteCtx] = await Promise.all([
    usuario("Ana Administradora", "ADMIN"),
    usuario("Ivo Interno", "ADMIN_INTERNO"),
    usuario("Clara Cliente", "CLIENTE", { clienteId }),
  ]);
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("parcelas do valor contratado", () => {
  it("grava as parcelas com o valor, troca na edição e apaga quando o campo fica vazio", async () => {
    const projeto = await criarProjeto(admin, { clienteId, nome: "Com parcelas", valorContratado: valor("81600"), quantidadeParcelas: 12 });
    expect((await ownerDb.valorProjeto.findUnique({ where: { projetoId: projeto.id } }))?.quantidadeParcelas).toBe(12);

    await atualizarProjeto(admin, projeto.id, { nome: "Com parcelas", valorContratado: valor("81600"), quantidadeParcelas: 6 });
    expect((await ownerDb.valorProjeto.findUnique({ where: { projetoId: projeto.id } }))?.quantidadeParcelas).toBe(6);

    await atualizarProjeto(admin, projeto.id, { nome: "Com parcelas", valorContratado: valor("81600"), quantidadeParcelas: null });
    expect((await ownerDb.valorProjeto.findUnique({ where: { projetoId: projeto.id } }))?.quantidadeParcelas).toBeNull();

    const lido = await buscarProjeto(admin, projeto.id);
    expect(lido?.valorContratado).toEqual({ valorContratado: valor("81600"), quantidadeParcelas: null });
  });

  it("recusa zero, mais de 120 e número não inteiro no servidor e no banco", async () => {
    for (const quantidadeParcelas of [0, 121, 2.5]) {
      await expect(criarProjeto(admin, { clienteId, nome: `Parcelas ${quantidadeParcelas}`, valorContratado: valor("100"), quantidadeParcelas }))
        .rejects.toThrow("Informe as parcelas como um número inteiro de 1 a 120.");
    }
    const projeto = await ownerDb.projeto.create({ data: { clienteId, nome: "Direto no banco" } });
    await expect(ownerDb.valorProjeto.create({ data: { projetoId: projeto.id, valorContratado: valor("100"), quantidadeParcelas: 0 } }))
      .rejects.toThrow(/valores_projeto_quantidadeParcelas_intervalo/);
  });

  it("continua só da administração: interno e cliente não leem nem gravam a linha", async () => {
    const projeto = await criarProjeto(admin, { clienteId, nome: "Valor protegido", valorContratado: valor("1200"), quantidadeParcelas: 3 });
    for (const ctx of [interno, clienteCtx]) {
      expect(await comoUsuario(ctx, (tx) => tx.valorProjeto.findMany({ where: { projetoId: projeto.id } }))).toEqual([]);
      const alterados = await comoUsuario(ctx, (tx) => tx.valorProjeto.updateMany({ where: { projetoId: projeto.id }, data: { quantidadeParcelas: 1 } }));
      expect(alterados.count).toBe(0);
    }
    expect((await ownerDb.valorProjeto.findUnique({ where: { projetoId: projeto.id } }))?.quantidadeParcelas).toBe(3);
  });
});

describe("criação do projeto no histórico", () => {
  it("criar grava CRIADO com o autor da sessão, e o detalhe mostra quem criou", async () => {
    const projeto = await criarProjeto(admin, { clienteId, nome: "Projeto novo", valorContratado: valor("10") });
    const eventos = await ownerDb.historicoItem.findMany({ where: { projetoId: projeto.id } });
    expect(eventos.map((e) => [e.evento, e.autorId, e.autorNome, e.antes, e.depois]))
      .toEqual([["CRIADO", admin.usuarioId, "Ana Administradora", null, "Projeto novo"]]);
    expect((await buscarProjeto(admin, projeto.id))?.criadoPor).toBe("Ana Administradora");
  });

  it("duplicar grava DUPLICADO com o nome do original, sem deixar o sinal para o próximo projeto", async () => {
    const original = await criarProjeto(admin, { clienteId, nome: "Original", valorContratado: valor("10") });
    const copia = await duplicarProjeto(admin, original.id, clienteId);
    const eventos = await ownerDb.historicoItem.findMany({ where: { projetoId: copia.id } });
    expect(eventos.map((e) => [e.evento, e.autorNome, e.antes, e.depois])).toEqual([["DUPLICADO", "Ana Administradora", "Original", "Cópia de Original"]]);
    expect((await buscarProjeto(admin, copia.id))?.criadoPor).toBe("Ana Administradora");

    const seguinte = await criarProjeto(admin, { clienteId, nome: "Depois da cópia", valorContratado: valor("10") });
    expect((await ownerDb.historicoItem.findMany({ where: { projetoId: seguinte.id } })).map((e) => e.evento)).toEqual(["CRIADO"]);
  });

  it("projeto criado sem sessão fica com o autor Sistema; o interno atribuído lê o evento e o alheio não", async () => {
    const projeto = await ownerDb.projeto.create({ data: { clienteId, nome: "Sem sessão" } });
    const [evento] = await ownerDb.historicoItem.findMany({ where: { projetoId: projeto.id } });
    expect([evento.evento, evento.autorId, evento.autorNome]).toEqual(["CRIADO", null, "Sistema"]);

    expect(await comoUsuario(interno, (tx) => tx.historicoItem.count({ where: { projetoId: projeto.id } }))).toBe(0);
    await ownerDb.atribuicao.create({ data: { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
    expect(await comoUsuario(interno, (tx) => tx.historicoItem.count({ where: { projetoId: projeto.id } }))).toBe(1);
  });
});
