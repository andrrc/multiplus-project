import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comecarSubtarefa } from "@/lib/comecar-subtarefa";
import { criarSubtarefa, criarTarefa } from "@/lib/projetos-tarefas";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const admin: ContextoUsuario = { usuarioId: "", perfil: "ADMIN" };
const interno: ContextoUsuario = { usuarioId: "", perfil: "ADMIN_INTERNO" };
const internoDeFora: ContextoUsuario = { usuarioId: "", perfil: "ADMIN_INTERNO" };
const externo: ContextoUsuario = { usuarioId: "", perfil: "ADMIN_EXTERNO" };
const prestador: ContextoUsuario = { usuarioId: "", perfil: "ADMIN_EXTERNO" };
let tarefaDoExterno: string;
let tarefaDoPrestador: string;
let tarefaDoInternoDeFora: string;
let subtarefaLegada: string;

beforeAll(async () => {
  await limparFixtures();
  const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Cliente das subtarefas", segmento: "Industrial", origemContato: "Teste" } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Projeto das subtarefas" } });
  const laboratorio = await ownerDb.prestador.create({ data: { nome: "Laboratório das subtarefas" } });
  for (const [conta, nome] of [[admin, "Talita"], [interno, "Rui interno"], [internoDeFora, "Interno de fora"], [externo, "Externo cliente"], [prestador, "Externo prestador"]] as const) {
    const usuario = await ownerDb.usuario.create({ data: {
      nome, email: `${nome.replaceAll(" ", "-").toLowerCase()}.permissao-subtarefa@teste.local`, perfil: conta.perfil,
      ...(conta === externo && { pessoaEnvolvida: { create: { clienteId: cliente.id, nome, temAcesso: true } } }),
      ...(conta === prestador && { prestador: { connect: { id: laboratorio.id } } }),
    } });
    conta.usuarioId = usuario.id;
  }
  await ownerDb.atribuicao.create({ data: { entidadeTipo: "PROJETO", entidadeId: projeto.id, usuarioId: interno.usuarioId } });
  const criarTarefaLegada = async (nome: string, conta: ContextoUsuario) => {
    const tarefa = await criarTarefa(admin, { projetoId: projeto.id, nome, prazo: new Date("2030-12-31T00:00:00Z"), responsavelUsuarioId: conta.usuarioId });
    await ownerDb.tarefa.update({ where: { id: tarefa.id }, data: { colaboradorPodeCriarSubtarefas: true } });
    return tarefa.id;
  };
  tarefaDoExterno = await criarTarefaLegada("Tarefa do externo", externo);
  tarefaDoPrestador = await criarTarefaLegada("Tarefa do prestador", prestador);
  tarefaDoInternoDeFora = await criarTarefaLegada("Tarefa do interno sem atribuição", internoDeFora);
  subtarefaLegada = (await ownerDb.subtarefa.create({ data: {
    tarefaId: tarefaDoExterno, titulo: "Subtarefa criada antes da mudança", criadoPorId: externo.usuarioId,
    atribuidoAUsuarioId: externo.usuarioId, status: "A_INICIAR",
  } })).id;
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("permissão de criar subtarefas", () => {
  it("recusa no servidor e no banco o externo de cliente e o de prestador mesmo com a opção antiga habilitada", async () => {
    for (const [conta, tarefaId] of [[externo, tarefaDoExterno], [prestador, tarefaDoPrestador]] as const) {
      const dados = { tarefaId, titulo: "Criação recusada", atribuidoAUsuarioId: conta.usuarioId };
      await expect(criarSubtarefa(conta, dados)).rejects.toThrow("Você não tem permissão para criar subtarefas nesta tarefa.");
      await expect(comoUsuario(conta, (tx) => tx.subtarefa.create({ data: { ...dados, criadoPorId: conta.usuarioId } })))
        .rejects.toThrow(/row-level security/i);
    }
  });

  it("permite criação com autoria para administração e interno do projeto e recusa o interno de fora", async () => {
    const criacaoAdmin = await criarSubtarefa(admin, { tarefaId: tarefaDoExterno, titulo: "Criada pela administração", atribuidoAUsuarioId: externo.usuarioId });
    expect(criacaoAdmin).toMatchObject({ criadoPorId: admin.usuarioId, criadoPorNome: "Talita" });
    const criacaoInterno = await criarSubtarefa(interno, { tarefaId: tarefaDoExterno, titulo: "Criada pelo interno", status: "CANCELADO" });
    expect(criacaoInterno).toMatchObject({
      criadoPorId: interno.usuarioId, criadoPorNome: "Rui interno", atribuidoAUsuarioId: interno.usuarioId, status: "A_INICIAR",
    });
    const fora = { tarefaId: tarefaDoInternoDeFora, titulo: "Criação fora do projeto", atribuidoAUsuarioId: internoDeFora.usuarioId };
    await expect(criarSubtarefa(internoDeFora, fora)).rejects.toThrow("Você não tem permissão para criar subtarefas nesta tarefa.");
    await expect(comoUsuario(internoDeFora, (tx) => tx.subtarefa.create({ data: { ...fora, criadoPorId: internoDeFora.usuarioId } })))
      .rejects.toThrow(/row-level security/i);
  });

  it("preserva a autoria e permite começar uma subtarefa criada pelo próprio externo antes da mudança", async () => {
    await comecarSubtarefa(externo, subtarefaLegada);
    expect(await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: subtarefaLegada } })).toMatchObject({
      atribuidoAUsuarioId: externo.usuarioId, criadoPorId: externo.usuarioId, status: "EM_ANDAMENTO",
    });
  });
});
