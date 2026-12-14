import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Perfil } from "@prisma/client";
import { descreverAcessoAoProjeto, listarAcessosDoProjetoParaInterno } from "@/lib/acessos-projeto-interno";
import { fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";

const consultar = (usuarioId = "coordenador", perfil: Perfil = "ADMIN_INTERNO", projetoId = "projeto") =>
  listarAcessosDoProjetoParaInterno({ usuarioId, perfil }, projetoId);

beforeAll(async () => {
  await limparFixtures();
  await ownerDb.cliente.create({ data: { id: "empresa", razaoSocial: "Empresa cliente", segmento: "Teste", origemContato: "Teste" } });
  await ownerDb.pessoaEnvolvida.create({ data: { id: "pessoa", clienteId: "empresa", nome: "Pessoa vinculada", temAcesso: true } });
  const usuario = (id: string, perfil: Perfil) => ({ id, nome: id, email: `${id}@teste.local`, perfil });
  await ownerDb.usuario.createMany({ data: [
    usuario("administradora", "ADMIN"), usuario("coordenador", "ADMIN_INTERNO"), usuario("subtarefa", "ADMIN_INTERNO"),
    usuario("alheio", "ADMIN_INTERNO"), usuario("inativo", "ADMIN_INTERNO"),
    { ...usuario("responsavel", "ADMIN_EXTERNO"), pessoaEnvolvidaId: "pessoa" },
    { ...usuario("portal1", "CLIENTE"), clienteId: "empresa" }, { ...usuario("portal2", "CLIENTE"), clienteId: "empresa" },
  ] });
  await ownerDb.projeto.create({ data: { id: "projeto", clienteId: "empresa", nome: "Projeto" } });
  await ownerDb.tarefa.createMany({ data: [
    { id: "pessoal", projetoId: "projeto", nome: "Por pessoa", responsavelId: "pessoa" },
    { id: "direta", projetoId: "projeto", nome: "Direta", responsavelUsuarioId: "responsavel" },
    { id: "encerrada", projetoId: "projeto", nome: "Desativada", responsavelUsuarioId: "responsavel", ativo: false },
    { id: "coordenacao", projetoId: "projeto", nome: "Coordenação", responsavelUsuarioId: "coordenador" },
  ] });
  await ownerDb.subtarefa.createMany({ data: [
    { tarefaId: "direta", titulo: "Subtarefa por pessoa", atribuidoAId: "pessoa" },
    { tarefaId: "pessoal", titulo: "Subtarefa por usuário", atribuidoAUsuarioId: "subtarefa" },
    { tarefaId: "direta", titulo: "Sub desativada", atribuidoAId: "pessoa", ativo: false },
    { tarefaId: "encerrada", titulo: "Tarefa desativada", atribuidoAId: "pessoa" },
  ] });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: "coordenador", entidadeTipo: "PROJETO", entidadeId: "projeto" },
    { usuarioId: "responsavel", entidadeTipo: "TAREFA", entidadeId: "direta" },
    { usuarioId: "inativo", entidadeTipo: "PROJETO", entidadeId: "projeto" },
  ] });
  await ownerDb.usuario.update({ where: { id: "inativo" }, data: { ativo: false } });
});

afterAll(async () => { await limparFixtures(); await fecharConexoes(); });

describe("lista de acesso reduzida do interno", () => {
  it("unifica contas e itens, privilegia projeto inteiro e agrega usuários de portal pela empresa", async () => {
    const pessoas = await consultar();
    expect(pessoas.map(p => [p.nome, p.voce, descreverAcessoAoProjeto(p)])).toEqual([
      ["administradora", false, "Administração · projeto inteiro"],
      ["coordenador", true, "Colaborador interno · projeto inteiro"],
      ["subtarefa", false, "Colaborador interno · 1 subtarefa"],
      ["responsavel", false, "Colaborador externo · 2 tarefas · 1 subtarefa"],
      ["Empresa cliente", false, "Portal do cliente · visão resumida"],
    ]);
    for (const pessoa of pessoas) {
      expect(Object.keys(pessoa).sort()).toEqual(["nome", "perfil", "projetoInteiro", "subtarefas", "tarefas", "voce"]);
    }
  });

  it.each<[string, Perfil]>([
    ["administradora", "ADMIN"], ["responsavel", "ADMIN_EXTERNO"], ["portal1", "CLIENTE"],
    ["subtarefa", "ADMIN_INTERNO"], ["alheio", "ADMIN_INTERNO"], ["inativo", "ADMIN_INTERNO"],
  ])("a consulta restrita devolve vazio para %s", async (id, perfil) => {
    expect(await consultar(id, perfil)).toEqual([]);
  });

  it("oculta o portal quando nenhuma conta da empresa está ativa", async () => {
    const where = { perfil: "CLIENTE" as const, clienteId: "empresa" };
    await ownerDb.usuario.updateMany({ where, data: { ativo: false } });
    try {
      expect((await consultar()).map(p => p.perfil)).not.toContain("CLIENTE");
    } finally {
      await ownerDb.usuario.updateMany({ where, data: { ativo: true } });
    }
  });

  it("reavalia a atividade da conta, do projeto e do cliente e a atribuição explícita", async () => {
    expect(await consultar("coordenador", "ADMIN_INTERNO", "inexistente")).toEqual([]);
    const mudancas = [
      (ativo: boolean) => ownerDb.usuario.update({ where: { id: "coordenador" }, data: { ativo } }),
      (ativo: boolean) => ownerDb.cliente.update({ where: { id: "empresa" }, data: { ativo } }),
      (ativo: boolean) => ownerDb.projeto.update({ where: { id: "projeto" }, data: { ativo } }),
    ];
    for (const mudar of mudancas) {
      await mudar(false);
      try { expect(await consultar()).toEqual([]); } finally { await mudar(true); }
    }
    const atribuicao = { usuarioId: "coordenador", entidadeTipo: "PROJETO" as const, entidadeId: "projeto" };
    await ownerDb.atribuicao.deleteMany({ where: atribuicao });
    try { expect(await consultar()).toEqual([]); } finally { await ownerDb.atribuicao.create({ data: atribuicao }); }
  });
});
