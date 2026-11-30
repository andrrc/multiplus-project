import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Perfil } from "@prisma/client";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

let admin: ContextoUsuario;
let interno: ContextoUsuario;
let externo: ContextoUsuario;
let externoAlheio: ContextoUsuario;
let externoSemItens: ContextoUsuario;
let cliente: ContextoUsuario;
let tarefaId: string;
let subtarefaId: string;
let tarefaAlheiaId: string;

async function criarUsuario(nome: string, perfil: Perfil, telefone?: string): Promise<ContextoUsuario> {
  const { id } = await ownerDb.usuario.create({
    data: { nome, email: `${nome.replaceAll(" ", ".")}@instrucoes.teste`, perfil, telefone },
  });
  return { usuarioId: id, perfil };
}

beforeAll(async () => {
  await ownerDb.modeloInstrucao.deleteMany();
  await limparFixtures();
  admin = await criarUsuario("Admin", "ADMIN");
  interno = await criarUsuario("Coordenador A", "ADMIN_INTERNO", "11912345678");
  const outroInterno = await criarUsuario("Coordenador B", "ADMIN_INTERNO", "21912345678");
  const internoDoOutroProjeto = await criarUsuario("Coordenador alheio", "ADMIN_INTERNO", "31912345678");
  externo = await criarUsuario("Externo", "ADMIN_EXTERNO");
  externoAlheio = await criarUsuario("Externo alheio", "ADMIN_EXTERNO");
  externoSemItens = await criarUsuario("Externo sem itens", "ADMIN_EXTERNO");
  cliente = await criarUsuario("Cliente", "CLIENTE");

  const cadastro = await ownerDb.cliente.create({
    data: { razaoSocial: "Cliente Instruções", segmento: "Teste", origemContato: "Teste" },
  });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: cadastro.id, nome: "Projeto A" } });
  const projetoAlheio = await ownerDb.projeto.create({ data: { clienteId: cadastro.id, nome: "Projeto B" } });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    { usuarioId: outroInterno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    { usuarioId: internoDoOutroProjeto.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoAlheio.id },
  ] });
  const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa atribuída" } });
  tarefaId = tarefa.id;
  await ownerDb.atribuicao.create({ data: { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id } });
  const pai = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa só contextual" } });
  const subtarefa = await ownerDb.subtarefa.create({
    data: { tarefaId: pai.id, titulo: "Subtarefa própria", atribuidoAUsuarioId: externo.usuarioId },
  });
  subtarefaId = subtarefa.id;
  await ownerDb.subtarefa.create({
    data: { tarefaId: tarefa.id, titulo: "Subtarefa alheia", atribuidoAUsuarioId: externoAlheio.usuarioId },
  });
  await ownerDb.subtarefa.create({
    data: { tarefaId: tarefa.id, titulo: "Subtarefa desativada", atribuidoAUsuarioId: externo.usuarioId, ativo: false },
  });
  const tarefaAlheia = await ownerDb.tarefa.create({
    data: { projetoId: projetoAlheio.id, nome: "Tarefa alheia", responsavelUsuarioId: externoAlheio.usuarioId },
  });
  tarefaAlheiaId = tarefaAlheia.id;
});

afterEach(async () => {
  await ownerDb.modeloInstrucao.deleteMany();
  await ownerDb.configuracaoInstrucao.update({ where: { id: 1 }, data: { contatoGeralNome: null } });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

function cadastrar(ctx: ContextoUsuario, identificador: string, criadoPorId = ctx.usuarioId) {
  return comoUsuario(ctx, (tx) => tx.modeloInstrucao.create({ data: {
    titulo: "Modelo de teste", chave: `modelos/${identificador}.pdf`, nomeOriginal: "teste.pdf",
    tipo: "application/pdf", tamanhoBytes: 50, criadoPorId,
  } }));
}

function contatos(ctx: ContextoUsuario) {
  return comoUsuario(ctx, (tx) => tx.$queryRaw`SELECT * FROM contatos_do_externo()`);
}

describe("Instruções com a role restrita", () => {
  it("permite ler a configuração a ADMIN e externo, mas só ADMIN a altera", async () => {
    const ler = (ctx: ContextoUsuario) => comoUsuario(ctx, (tx) => tx.configuracaoInstrucao.findUnique({ where: { id: 1 } }));
    const atualizar = (ctx: ContextoUsuario) => comoUsuario(ctx, (tx) => tx.configuracaoInstrucao.updateMany({
      where: { id: 1 }, data: { contatoGeralNome: "Múltiplus" },
    }));
    await expect(atualizar(admin)).resolves.toEqual({ count: 1 });
    await expect(ler(externo)).resolves.toMatchObject({ contatoGeralNome: "Múltiplus" });
    for (const ctx of [externo, interno, cliente]) {
      await expect(atualizar(ctx)).resolves.toEqual({ count: 0 });
    }
    for (const ctx of [interno, cliente]) await expect(ler(ctx)).resolves.toBeNull();
  });

  it("só ADMIN cadastra e desativa modelos, com autoria da própria sessão", async () => {
    for (const ctx of [externo, interno, cliente]) await expect(cadastrar(ctx, ctx.perfil)).rejects.toThrow(/row.level security/i);
    await expect(cadastrar(admin, "autoria-alheia", interno.usuarioId)).rejects.toThrow(/row.level security/i);
    const { id } = await cadastrar(admin, "permitido");
    const alterar = (ctx: ContextoUsuario, ativo: boolean) => comoUsuario(ctx, (tx) => tx.modeloInstrucao.updateMany({
      where: { id }, data: { ativo },
    }));
    await expect(alterar(externo, false)).resolves.toEqual({ count: 0 });
    await expect(alterar(interno, false)).resolves.toEqual({ count: 0 });
    await expect(alterar(cliente, false)).resolves.toEqual({ count: 0 });
    await expect(alterar(admin, false)).resolves.toEqual({ count: 1 });
    await expect(alterar(admin, true)).resolves.toEqual({ count: 0 });
    await expect(comoUsuario(admin, (tx) => tx.modeloInstrucao.deleteMany({ where: { id } }))).rejects.toThrow(/permission denied/i);
  });

  it("aplica o limite de 10 ativos mesmo quando dois cadastros disputam a última vaga", async () => {
    for (let numero = 0; numero < 9; numero += 1) await cadastrar(admin, `modelo-${numero}`);
    const cadastros = await Promise.allSettled([cadastrar(admin, "concorrente-a"), cadastrar(admin, "concorrente-b")]);
    expect(cadastros.filter((resultado) => resultado.status === "fulfilled")).toHaveLength(1);
    expect(cadastros.find((resultado) => resultado.status === "rejected")).toMatchObject({
      reason: { message: expect.stringContaining("no máximo 10 modelos ativos") },
    });
    await expect(comoUsuario(admin, (tx) => tx.modeloInstrucao.count({ where: { ativo: true } }))).resolves.toBe(10);
  });

  it("retorna os coordenadores e somente os itens próprios de cada externo", async () => {
    const itens = [{ id: subtarefaId, nome: "Subtarefa própria" }, { id: tarefaId, nome: "Tarefa atribuída" }];
    await expect(contatos(externo)).resolves.toEqual([
      { nome: "Coordenador A", telefone: "11912345678", itens },
      { nome: "Coordenador B", telefone: "21912345678", itens },
    ]);
    await expect(contatos(externoAlheio)).resolves.toContainEqual({
      nome: "Coordenador alheio", telefone: "31912345678", itens: [{ id: tarefaAlheiaId, nome: "Tarefa alheia" }],
    });
    for (const ctx of [externoSemItens, admin, interno, cliente]) await expect(contatos(ctx)).resolves.toEqual([]);
  });
});
