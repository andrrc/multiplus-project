import type { Perfil } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listarAcessosDaTarefaParaInterno } from "@/lib/acessos-tarefa-interno";
import { buscarProjetoPortal } from "@/lib/portal-cliente";
import { appDb, comoUsuario, fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";

const interno = { usuarioId: "coordenacao", perfil: "ADMIN_INTERNO" } as const;
const atribuicaoDoInterno = { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: "projeto" } as const;
const consulta = (tarefaId = "tarefa") => listarAcessosDaTarefaParaInterno(interno, tarefaId);

beforeAll(async () => {
  await limparFixtures();
  await ownerDb.cliente.createMany({ data: [
    { id: "empresa", razaoSocial: "Empresa cliente" },
    { id: "outra", razaoSocial: "Outra empresa" },
  ].map((empresa) => ({ ...empresa, segmento: "Teste", origemContato: "Teste" })) });
  await ownerDb.projeto.createMany({ data: [
    { id: "projeto", clienteId: "empresa", nome: "Projeto" },
    { id: "outro-projeto", clienteId: "outra", nome: "Projeto alheio" },
  ] });
  await ownerDb.pessoaEnvolvida.createMany({ data: [
    { id: "pessoa-ext", clienteId: "empresa", nome: "Cadastro externo", temAcesso: true },
    { id: "pessoa-sem-conta", clienteId: "empresa", nome: "Cadastro sem conta" },
  ] });
  await ownerDb.prestador.create({ data: { id: "prestador", nome: "Prestador existente", ativo: false } });
  const usuario = (id: string, perfil: Perfil) => ({ id, nome: id, perfil, email: `${id}@teste.local` });
  await ownerDb.usuario.createMany({ data: [
    usuario("administracao", "ADMIN"),
    usuario("coordenacao", "ADMIN_INTERNO"),
    usuario("colega", "ADMIN_INTERNO"),
    usuario("direto", "ADMIN_INTERNO"),
    usuario("apenas-subtarefa", "ADMIN_INTERNO"),
    usuario("alheio", "ADMIN_INTERNO"),
    { ...usuario("inativo", "ADMIN_INTERNO"), ativo: false },
    usuario("externo", "ADMIN_EXTERNO"),
    { ...usuario("externo-vinculado", "ADMIN_EXTERNO"), pessoaEnvolvidaId: "pessoa-ext" },
    { ...usuario("externo-prestador", "ADMIN_EXTERNO"), prestadorId: "prestador" },
    { ...usuario("portal-1", "CLIENTE"), clienteId: "empresa" },
    { ...usuario("portal-2", "CLIENTE"), clienteId: "empresa" },
    { ...usuario("portal-alheio", "CLIENTE"), clienteId: "outra" },
  ] });
  await ownerDb.tarefa.createMany({ data: [
    { id: "tarefa", projetoId: "projeto", nome: "Tarefa", responsavelUsuarioId: "direto" },
    { id: "por-pessoa", projetoId: "projeto", nome: "Tarefa por pessoa", responsavelId: "pessoa-ext" },
    { id: "outra-tarefa", projetoId: "outro-projeto", nome: "Tarefa alheia" },
  ] });
  await ownerDb.atribuicao.createMany({ data: [
    atribuicaoDoInterno,
    { usuarioId: "colega", entidadeTipo: "PROJETO", entidadeId: "projeto" },
    { usuarioId: "alheio", entidadeTipo: "PROJETO", entidadeId: "outro-projeto" },
    { usuarioId: "inativo", entidadeTipo: "PROJETO", entidadeId: "projeto" },
    { usuarioId: "externo", entidadeTipo: "TAREFA", entidadeId: "tarefa" },
    { usuarioId: "externo-prestador", entidadeTipo: "TAREFA", entidadeId: "tarefa" },
  ] });
  await ownerDb.subtarefa.createMany({ data: [
    { id: "sub-vinculada", titulo: "Vínculo da empresa", atribuidoAId: "pessoa-ext" },
    { id: "sub-direta", titulo: "Vínculo pela conta", atribuidoAUsuarioId: "externo-vinculado" },
    { titulo: "Vínculo desativado", atribuidoAId: "pessoa-ext", ativo: false },
    { titulo: "Cadastro sem conta", atribuidoAId: "pessoa-sem-conta" },
    { titulo: "Vínculo menor do externo", atribuidoAUsuarioId: "externo" },
    { titulo: "Vínculo menor da coordenação", atribuidoAUsuarioId: "coordenacao" },
    { titulo: "Acesso apenas a uma subtarefa", atribuidoAUsuarioId: "apenas-subtarefa" },
  ].map((subtarefa) => ({ ...subtarefa, tarefaId: "tarefa" })) });
});

afterAll(async () => { await limparFixtures(); await fecharConexoes(); });

describe("acessos da tarefa para o colaborador interno do projeto", () => {
  it("agrega vínculos, respeita sua precedência e devolve somente os campos do cartão", async () => {
    const acessos = await consulta();
    expect(acessos.map(({ nome, perfil, voce, alcance, subtarefas }) => [nome, perfil, voce, alcance, subtarefas])).toEqual([
      ["administracao", "ADMIN", false, "ADMINISTRACAO", 0],
      ["colega", "ADMIN_INTERNO", false, "PROJETO", 0],
      ["coordenacao", "ADMIN_INTERNO", true, "PROJETO", 0],
      ["direto", "ADMIN_INTERNO", false, "TAREFA", 0],
      ["externo", "ADMIN_EXTERNO", false, "TAREFA", 0],
      ["externo-prestador", "ADMIN_EXTERNO", false, "TAREFA", 0],
      ["apenas-subtarefa", "ADMIN_INTERNO", false, "SUBTAREFAS", 1],
      ["externo-vinculado", "ADMIN_EXTERNO", false, "SUBTAREFAS", 2],
      ["Empresa cliente", "CLIENTE", false, "PORTAL", 0],
    ]);
    for (const pessoa of acessos) {
      expect(Object.keys(pessoa).sort()).toEqual(["alcance", "nome", "perfil", "subtarefas", "voce"]);
    }
    expect(await consulta("por-pessoa")).toContainEqual({
      nome: "externo-vinculado", perfil: "ADMIN_EXTERNO", voce: false, alcance: "TAREFA", subtarefas: 0,
    });
  });

  it.each<[string, Perfil]>([
    ["direto", "ADMIN_INTERNO"], ["apenas-subtarefa", "ADMIN_INTERNO"], ["alheio", "ADMIN_INTERNO"],
    ["inativo", "ADMIN_INTERNO"], ["administracao", "ADMIN"], ["externo", "ADMIN_EXTERNO"], ["portal-1", "CLIENTE"],
  ])("nega a lista a %s pelo serviço e pela consulta do banco", async (usuarioId, perfil) => {
    const ctx = { usuarioId, perfil };
    expect(await listarAcessosDaTarefaParaInterno(ctx, "tarefa")).toEqual([]);
    expect(await comoUsuario(ctx, (tx) => tx.$queryRaw`SELECT * FROM acessos_da_tarefa_para_interno('tarefa')`)).toEqual([]);
  });

  it("nega sessão ausente, tarefa de outro projeto, ID desconhecido e perfil divergente da conta", async () => {
    expect(await appDb.$queryRaw`SELECT * FROM acessos_da_tarefa_para_interno('tarefa')`).toEqual([]);
    expect(await consulta("outra-tarefa")).toEqual([]);
    expect(await consulta("inexistente")).toEqual([]);
    await ownerDb.usuario.update({ where: { id: interno.usuarioId }, data: { perfil: "ADMIN" } });
    try { expect(await consulta()).toEqual([]); } finally {
      await ownerDb.usuario.update({ where: { id: interno.usuarioId }, data: { perfil: "ADMIN_INTERNO" } });
    }
  });

  it("revê atividade e atribuição no momento da consulta", async () => {
    const alteracoes = [
      (ativo: boolean) => ownerDb.usuario.update({ where: { id: interno.usuarioId }, data: { ativo } }),
      (ativo: boolean) => ownerDb.cliente.update({ where: { id: "empresa" }, data: { ativo } }),
      (ativo: boolean) => ownerDb.projeto.update({ where: { id: "projeto" }, data: { ativo } }),
      (ativo: boolean) => ownerDb.tarefa.update({ where: { id: "tarefa" }, data: { ativo } }),
    ];
    for (const alterar of alteracoes) {
      await alterar(false);
      try { expect(await consulta()).toEqual([]); } finally { await alterar(true); }
    }
    await ownerDb.atribuicao.deleteMany({ where: atribuicaoDoInterno });
    try { expect(await consulta()).toEqual([]); } finally { await ownerDb.atribuicao.create({ data: atribuicaoDoInterno }); }

    await ownerDb.subtarefa.update({ where: { id: "sub-vinculada" }, data: { ativo: false } });
    try {
      expect((await consulta()).find((acesso) => acesso.nome === "externo-vinculado")?.subtarefas).toBe(1);
    } finally {
      await ownerDb.subtarefa.update({ where: { id: "sub-vinculada" }, data: { ativo: true } });
    }
  });

  it("exclui externo de outra empresa mesmo com vínculo antigo", async () => {
    await ownerDb.pessoaEnvolvida.update({ where: { id: "pessoa-ext" }, data: { clienteId: "outra" } });
    try {
      expect((await consulta()).some((acesso) => acesso.nome === "externo-vinculado")).toBe(false);
      expect((await consulta("por-pessoa")).some((acesso) => acesso.nome === "externo-vinculado")).toBe(false);
    } finally {
      await ownerDb.pessoaEnvolvida.update({ where: { id: "pessoa-ext" }, data: { clienteId: "empresa" } });
    }
  });

  it("mostra uma única linha de portal enquanto há conta ativa e a tarefa aparece como etapa", async () => {
    const ctxPortal = { usuarioId: "portal-1", perfil: "CLIENTE" } as const;
    expect((await buscarProjetoPortal(ctxPortal, "projeto"))?.trilha.etapas.map((e) => e.id)).toContain("tarefa");
    expect((await consulta()).filter((acesso) => acesso.alcance === "PORTAL")).toHaveLength(1);

    await ownerDb.tarefa.update({ where: { id: "tarefa" }, data: { status: "CANCELADO" } });
    try {
      expect((await buscarProjetoPortal(ctxPortal, "projeto"))?.trilha.etapas.map((e) => e.id)).not.toContain("tarefa");
      expect((await consulta()).some((acesso) => acesso.alcance === "PORTAL")).toBe(false);
    } finally {
      await ownerDb.tarefa.update({ where: { id: "tarefa" }, data: { status: "A_INICIAR" } });
    }

    const where = { perfil: "CLIENTE" as const, clienteId: "empresa" };
    await ownerDb.usuario.updateMany({ where, data: { ativo: false } });
    try {
      expect((await consulta()).some((acesso) => acesso.alcance === "PORTAL")).toBe(false);
    } finally {
      await ownerDb.usuario.updateMany({ where, data: { ativo: true } });
    }
  });
});
