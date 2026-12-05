/**
 * Colaborador externo prestador de serviço (docs/analises/externo-prestador-de-servico.md, decisões 1a a 5a).
 *
 * O externo é de um cliente (pessoa envolvida) ou de um prestador, nunca dos dois. O de prestador recebe tarefas de qualquer
 * cliente; com o prestador desativado, mantém o que tem e não recebe item novo. Só a administração grava prestador; o interno lê,
 * o externo lê só o próprio e o cliente não lê. Testado pela aplicação e por consulta direta com a role restrita.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/email", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/email")>();
  return { ...mod, enviarEmail: vi.fn(async () => {}) };
});

import { ownerDb, comoUsuario, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";
import {
  adicionarAtribuicao,
  atualizarUsuario,
  buscarEmpresaDoUsuario,
  criarUsuarioInterno,
  listarUsuarios,
} from "@/lib/usuarios";
import { atualizarPrestador, criarPrestador, definirPrestadorAtivo, listarPrestadores, listarPrestadoresDoCadastro } from "@/lib/prestadores";
import { atualizarTarefa, criarSubtarefa, criarTarefa } from "@/lib/projetos-tarefas";
import { buscarProjetoPortal } from "@/lib/portal-cliente";
import { MENSAGEM_OUTRA_EMPRESA, MENSAGEM_PRESTADOR_INATIVO } from "@/lib/empresa-usuario";

const PRAZO = new Date("2027-03-10T00:00:00.000Z");
const dadosCliente = { tipo: "PESSOA_JURIDICA" as const, segmento: "Indústria", origemContato: "Indicação" };

async function montarFixture() {
  const admin = await ownerDb.usuario.create({ data: { nome: "Talita", email: "talita.prestador@teste.local", perfil: "ADMIN" } });
  const interno = await ownerDb.usuario.create({ data: { nome: "Ivone", email: "ivone.prestador@teste.local", perfil: "ADMIN_INTERNO" } });
  const [alfa, beta] = await Promise.all([
    ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Indústria Alfa", cnpj: "11222333000181" } }),
    ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Metalúrgica Beta", cnpj: "22333444000192" } }),
  ]);
  const cliente = await ownerDb.usuario.create({ data: { nome: "Cliente Alfa", email: "cliente.prestador@teste.local", perfil: "CLIENTE", clienteId: alfa.id } });
  const [projetoAlfa, projetoBeta] = await Promise.all([
    ownerDb.projeto.create({ data: { clienteId: alfa.id, unidadeId: `principal-${alfa.id}`, nome: "Gestão Alfa", status: "EM_ANDAMENTO" } }),
    // O CNPJ da Beta não é válido, então ela não tem unidade principal e o projeto fica sem unidade.
    ownerDb.projeto.create({ data: { clienteId: beta.id, nome: "Gestão Beta", status: "EM_ANDAMENTO" } }),
  ]);
  const [tarefaAlfa, tarefaBeta] = await Promise.all([
    ownerDb.tarefa.create({ data: { projetoId: projetoAlfa.id, nome: "Análise de efluentes Alfa", prazo: PRAZO } }),
    ownerDb.tarefa.create({ data: { projetoId: projetoBeta.id, nome: "Análise de efluentes Beta", prazo: PRAZO } }),
  ]);
  const laboratorio = await ownerDb.prestador.create({ data: { nome: "Laboratório Gama", cnpj: "13MULTI5120001" } });
  const outroPrestador = await ownerDb.prestador.create({ data: { nome: "Consultoria Delta" } });
  // Externo de cliente, ligado à pessoa envolvida da Alfa.
  const pessoaAlfa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: alfa.id, nome: "Carlos", email: "carlos.prestador@teste.local", temAcesso: true } });
  const externoAlfa = await ownerDb.usuario.create({
    data: { nome: "Carlos", email: "carlos.prestador@teste.local", perfil: "ADMIN_EXTERNO", pessoaEnvolvidaId: pessoaAlfa.id },
  });
  const externoLab = await ownerDb.usuario.create({
    data: { nome: "Lia do Laboratório", email: "lia.prestador@teste.local", perfil: "ADMIN_EXTERNO", prestadorId: laboratorio.id },
  });

  const ctx = (usuario: { id: string; perfil: ContextoUsuario["perfil"] }): ContextoUsuario => ({ usuarioId: usuario.id, perfil: usuario.perfil });
  return {
    ctxAdmin: ctx(admin), ctxInterno: ctx(interno), ctxCliente: ctx(cliente), ctxExternoAlfa: ctx(externoAlfa), ctxExternoLab: ctx(externoLab),
    alfa, beta, projetoAlfa, projetoBeta, tarefaAlfa, tarefaBeta, laboratorio, outroPrestador, pessoaAlfa, externoAlfa, externoLab,
  };
}

let f: Awaited<ReturnType<typeof montarFixture>>;

beforeEach(async () => {
  await limparFixtures();
  f = await montarFixture();
});

afterEach(async () => {
  await limparFixtures();
  vi.clearAllMocks();
});

afterAll(async () => {
  await fecharConexoes();
});

describe("cadastro de prestadores", () => {
  it("só a administração cria e altera, pela aplicação e pelo banco", async () => {
    const criado = await criarPrestador(f.ctxAdmin, { nome: "  Laboratório   Épsilon ", cnpj: "13.MUL.TI5/1203-46" });
    expect(criado.sucesso).toBe(true);
    if (!criado.sucesso) return;
    expect(await ownerDb.prestador.findUniqueOrThrow({ where: { id: criado.prestadorId } }))
      .toMatchObject({ nome: "Laboratório Épsilon", cnpj: "13MULTI5120346", ativo: true });

    for (const ctx of [f.ctxInterno, f.ctxExternoLab, f.ctxCliente]) {
      expect(await criarPrestador(ctx, { nome: "Outro" }), ctx.perfil).toEqual({ sucesso: false, motivo: "sem_permissao" });
      expect(await atualizarPrestador(ctx, f.laboratorio.id, { nome: "Trocado" }), ctx.perfil).toEqual({ sucesso: false, motivo: "sem_permissao" });
      expect(await definirPrestadorAtivo(ctx, f.laboratorio.id, false), ctx.perfil).toEqual({ sucesso: false, motivo: "sem_permissao" });
      await expect(comoUsuario(ctx, (tx) => tx.prestador.create({ data: { nome: "Direto" } })), ctx.perfil).rejects.toThrow();
      expect(await comoUsuario(ctx, (tx) => tx.prestador.updateMany({ data: { nome: "Trocado" } })), ctx.perfil).toMatchObject({ count: 0 });
    }
    expect((await ownerDb.prestador.findUniqueOrThrow({ where: { id: f.laboratorio.id } })).nome).toBe("Laboratório Gama");
    // Sem DELETE (RF-039), nem para a administração.
    await expect(comoUsuario(f.ctxAdmin, (tx) => tx.prestador.delete({ where: { id: f.outroPrestador.id } }))).rejects.toThrow();
  });

  it("recusa nome repetido (sem diferença de caixa e espaços), CNPJ repetido e CNPJ inválido", async () => {
    expect(await criarPrestador(f.ctxAdmin, { nome: "laboratório  GAMA" })).toEqual({ sucesso: false, motivo: "nome_duplicado" });
    expect(await criarPrestador(f.ctxAdmin, { nome: "Outro Lab", cnpj: "13MULTI5120001" })).toEqual({ sucesso: false, motivo: "cnpj_duplicado" });
    expect(await criarPrestador(f.ctxAdmin, { nome: "Outro Lab", cnpj: "11.111.111/1111-11" })).toEqual({ sucesso: false, motivo: "cnpj_invalido" });
    // O banco também recusa CNPJ fora da forma normalizada.
    await expect(comoUsuario(f.ctxAdmin, (tx) => tx.prestador.create({ data: { nome: "Direto", cnpj: "123" } }))).rejects.toThrow();
    // Editar mantendo o próprio nome não é duplicidade.
    expect(await atualizarPrestador(f.ctxAdmin, f.laboratorio.id, { nome: "Laboratório Gama", cnpj: "" })).toEqual({ sucesso: true, prestadorId: f.laboratorio.id });
    expect((await ownerDb.prestador.findUniqueOrThrow({ where: { id: f.laboratorio.id } })).cnpj).toBeNull();
  });

  it("a administração e o interno leem todos; o externo, só o próprio; o cliente, nenhum", async () => {
    const nomes = async (ctx: ContextoUsuario) => (await comoUsuario(ctx, (tx) => tx.prestador.findMany({ orderBy: { nome: "asc" } }))).map((p) => p.nome);
    expect(await nomes(f.ctxAdmin)).toEqual(["Consultoria Delta", "Laboratório Gama"]);
    expect(await nomes(f.ctxInterno)).toEqual(["Consultoria Delta", "Laboratório Gama"]);
    expect(await nomes(f.ctxExternoLab)).toEqual(["Laboratório Gama"]);
    expect(await nomes(f.ctxExternoAlfa)).toEqual([]);
    expect(await nomes(f.ctxCliente)).toEqual([]);
  });

  it("a lista de Configurações conta as pessoas ativas, e o cadastro oferece só os ativos (mais o atual, na edição)", async () => {
    await definirPrestadorAtivo(f.ctxAdmin, f.outroPrestador.id, false);
    expect(await listarPrestadores(f.ctxAdmin)).toEqual([
      { id: f.laboratorio.id, nome: "Laboratório Gama", cnpj: "13MULTI5120001", ativo: true, totalUsuarios: 1 },
      { id: f.outroPrestador.id, nome: "Consultoria Delta", cnpj: null, ativo: false, totalUsuarios: 0 },
    ]);
    expect((await listarPrestadoresDoCadastro(f.ctxAdmin)).map((p) => p.nome)).toEqual(["Laboratório Gama"]);
    expect((await listarPrestadoresDoCadastro(f.ctxAdmin, f.outroPrestador.id)).map((p) => p.nome)).toEqual(["Consultoria Delta", "Laboratório Gama"]);
    expect(await listarPrestadores(f.ctxInterno)).toEqual([]);
  });
});

describe("restrição do banco em usuarios", () => {
  it("recusa prestador junto de pessoa envolvida e prestador em quem não é externo", async () => {
    await expect(ownerDb.usuario.update({ where: { id: f.externoAlfa.id }, data: { prestadorId: f.laboratorio.id } })).rejects.toThrow();
    const interno = await ownerDb.usuario.findFirstOrThrow({ where: { perfil: "ADMIN_INTERNO" } });
    await expect(ownerDb.usuario.update({ where: { id: interno.id }, data: { prestadorId: f.laboratorio.id } })).rejects.toThrow();
    await expect(ownerDb.usuario.update({ where: { id: f.externoLab.id }, data: { perfil: "ADMIN_INTERNO" } })).rejects.toThrow();
  });
});

describe("cadastro do usuário com prestador", () => {
  it("cria o externo de um prestador com tarefas de dois clientes, sem pessoa envolvida", async () => {
    const resultado = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Rui", email: "rui.prestador@teste.local", perfil: "ADMIN_EXTERNO",
      empresa: { tipo: "PRESTADOR", prestadorId: f.laboratorio.id },
      atribuicoes: [{ entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id }, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id }],
    });
    expect(resultado.sucesso).toBe(true);
    if (!resultado.sucesso) return;
    const usuario = await ownerDb.usuario.findUniqueOrThrow({ where: { id: resultado.usuarioId } });
    expect(usuario).toMatchObject({ prestadorId: f.laboratorio.id, pessoaEnvolvidaId: null });
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: usuario.id } })).toBe(2);
    expect(await ownerDb.pessoaEnvolvida.count({ where: { email: "rui.prestador@teste.local" } })).toBe(0);
  });

  it("\"+ Novo prestador\" grava o prestador junto com a conta, e nada quando a conta é recusada", async () => {
    const recusado = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Duplicado", email: "carlos.prestador@teste.local", perfil: "ADMIN_EXTERNO",
      empresa: { tipo: "NOVO_PRESTADOR" }, novoPrestador: { nome: "Laboratório Novo" }, atribuicoes: [],
    });
    expect(recusado).toEqual({ sucesso: false, motivo: "email_duplicado" });
    expect(await ownerDb.prestador.count({ where: { nome: "Laboratório Novo" } })).toBe(0);

    expect(await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Sol", email: "sol.prestador@teste.local", perfil: "ADMIN_EXTERNO",
      empresa: { tipo: "NOVO_PRESTADOR" }, novoPrestador: { nome: "LABORATÓRIO GAMA" }, atribuicoes: [],
    })).toEqual({ sucesso: false, motivo: "prestador_nome_duplicado" });
    expect(await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Sol", email: "sol.prestador@teste.local", perfil: "ADMIN_EXTERNO",
      empresa: { tipo: "NOVO_PRESTADOR" }, novoPrestador: { nome: " " }, atribuicoes: [],
    })).toEqual({ sucesso: false, motivo: "prestador_nome_obrigatorio" });

    const criado = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Sol", email: "sol.prestador@teste.local", perfil: "ADMIN_EXTERNO",
      empresa: { tipo: "NOVO_PRESTADOR" }, novoPrestador: { nome: "Laboratório Novo", cnpj: "13.MULTI5.120/346" },
      atribuicoes: [{ entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id }],
    });
    expect(criado.sucesso).toBe(true);
    const prestador = await ownerDb.prestador.findFirstOrThrow({ where: { nome: "Laboratório Novo" } });
    expect(prestador.cnpj).toBe("13MULTI5120346");
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { email: "sol.prestador@teste.local" } })).prestadorId).toBe(prestador.id);
  });

  it("recusa prestador desativado, perfil fora do prestador e pessoa envolvida junto", async () => {
    await definirPrestadorAtivo(f.ctxAdmin, f.outroPrestador.id, false);
    const base = { nome: "Téo", email: "teo.prestador@teste.local", atribuicoes: [] };
    expect(await criarUsuarioInterno(f.ctxAdmin, { ...base, perfil: "ADMIN_EXTERNO", empresa: { tipo: "PRESTADOR", prestadorId: f.outroPrestador.id } }))
      .toEqual({ sucesso: false, motivo: "prestador_invalido" });
    expect(await criarUsuarioInterno(f.ctxAdmin, { ...base, perfil: "ADMIN_INTERNO", empresa: { tipo: "PRESTADOR", prestadorId: f.laboratorio.id } }))
      .toEqual({ sucesso: false, motivo: "perfil_fora_da_empresa" });
    expect(await criarUsuarioInterno(f.ctxAdmin, {
      ...base, perfil: "ADMIN_EXTERNO", empresa: { tipo: "PRESTADOR", prestadorId: f.laboratorio.id }, pessoaEnvolvidaId: f.pessoaAlfa.id,
    })).toEqual({ sucesso: false, motivo: "pessoa_invalida" });
    expect(await ownerDb.usuario.count({ where: { email: "teo.prestador@teste.local" } })).toBe(0);
  });

  it("a lista e a ficha mostram o prestador como empresa", async () => {
    const lia = (await listarUsuarios(f.ctxAdmin)).find((u) => u.id === f.externoLab.id);
    expect(lia).toMatchObject({ empresa: "Laboratório Gama", prestador: true });
    expect((await listarUsuarios(f.ctxAdmin)).find((u) => u.id === f.externoAlfa.id)).toMatchObject({ empresa: "Indústria Alfa", prestador: false });
    expect((await listarUsuarios(f.ctxAdmin, { busca: "gama" })).map((u) => u.id)).toEqual([f.externoLab.id]);
    expect(await buscarEmpresaDoUsuario(f.ctxAdmin, f.externoLab.id))
      .toEqual({ tipo: "PRESTADOR", prestadorId: f.laboratorio.id, nome: "Laboratório Gama", ativo: true });
  });
});

describe("atribuição e responsável", () => {
  it("o externo de prestador recebe tarefas de dois clientes; o de cliente continua recusado em outro", async () => {
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoLab.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id })).toEqual({ sucesso: true });
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoLab.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id })).toEqual({ sucesso: true });
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoAlfa.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id }))
      .toEqual({ sucesso: false, motivo: "outra_empresa" });

    const tarefa = await criarTarefa(f.ctxAdmin, { projetoId: f.projetoBeta.id, nome: "Laudo Beta", prazo: PRAZO, responsavelUsuarioId: f.externoLab.id });
    expect(tarefa.responsavelUsuarioId).toBe(f.externoLab.id);
    await expect(criarSubtarefa(f.ctxAdmin, { tarefaId: f.tarefaBeta.id, titulo: "Coleta", atribuidoAUsuarioId: f.externoAlfa.id }))
      .rejects.toThrow(MENSAGEM_OUTRA_EMPRESA);

    // Ele vê as tarefas dos dois clientes atribuídas a ele, e só elas.
    const vistas = await comoUsuario(f.ctxExternoLab, (tx) => tx.tarefa.findMany({ select: { nome: true }, orderBy: { nome: "asc" } }));
    expect(vistas.map((t) => t.nome)).toEqual(["Análise de efluentes Alfa", "Análise de efluentes Beta", "Laudo Beta"]);
  });

  it("prestador desativado: nada novo, e o que já tinha continua", async () => {
    await adicionarAtribuicao(f.ctxAdmin, f.externoLab.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id });
    await ownerDb.tarefa.update({ where: { id: f.tarefaAlfa.id }, data: { responsavelUsuarioId: f.externoLab.id } });
    await definirPrestadorAtivo(f.ctxAdmin, f.laboratorio.id, false);

    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoLab.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id }))
      .toEqual({ sucesso: false, motivo: "prestador_inativo" });
    await expect(criarTarefa(f.ctxAdmin, { projetoId: f.projetoBeta.id, nome: "Laudo", prazo: PRAZO, responsavelUsuarioId: f.externoLab.id }))
      .rejects.toThrow(MENSAGEM_PRESTADOR_INATIVO);
    // Manter o mesmo responsável numa edição não é item novo.
    const editada = await atualizarTarefa(f.ctxAdmin, f.tarefaAlfa.id, { nome: "Análise revisada", prazo: PRAZO, responsavelUsuarioId: f.externoLab.id });
    expect(editada.nome).toBe("Análise revisada");
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: f.externoLab.id } })).toBe(1);
    // A conta continua ativa (decisão 4a).
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { id: f.externoLab.id } })).ativo).toBe(true);

    await definirPrestadorAtivo(f.ctxAdmin, f.laboratorio.id, true);
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoLab.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id })).toEqual({ sucesso: true });
  });
});

describe("troca de empresa", () => {
  const dados = (perfil: "ADMIN_EXTERNO" | "ADMIN_INTERNO", empresa: Parameters<typeof atualizarUsuario>[2]["empresa"], extra = {}) => ({
    nome: "Carlos", email: "carlos.prestador@teste.local", perfil, empresa, ...extra,
  });

  it("de cliente para prestador: a pessoa envolvida fica sem acesso e as atribuições continuam", async () => {
    await adicionarAtribuicao(f.ctxAdmin, f.externoAlfa.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id });
    expect(await atualizarUsuario(f.ctxAdmin, f.externoAlfa.id, dados("ADMIN_EXTERNO", { tipo: "PRESTADOR", prestadorId: f.laboratorio.id })))
      .toEqual({ sucesso: true, atribuicoesRemovidas: 0 });
    expect(await ownerDb.usuario.findUniqueOrThrow({ where: { id: f.externoAlfa.id } })).toMatchObject({ prestadorId: f.laboratorio.id, pessoaEnvolvidaId: null });
    expect((await ownerDb.pessoaEnvolvida.findUniqueOrThrow({ where: { id: f.pessoaAlfa.id } })).temAcesso).toBe(false);
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: f.externoAlfa.id } })).toBe(1);
    // Agora recebe tarefa de outro cliente.
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoAlfa.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id })).toEqual({ sucesso: true });
  });

  it("de prestador para cliente: saem as atribuições de outros clientes, com recusa se ele for responsável lá", async () => {
    await adicionarAtribuicao(f.ctxAdmin, f.externoLab.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id });
    await adicionarAtribuicao(f.ctxAdmin, f.externoLab.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id });
    const paraAlfa = { nome: "Lia do Laboratório", email: "lia.prestador@teste.local", perfil: "ADMIN_EXTERNO" as const, empresa: { tipo: "CLIENTE" as const, clienteId: f.alfa.id } };

    await ownerDb.tarefa.update({ where: { id: f.tarefaBeta.id }, data: { responsavelUsuarioId: f.externoLab.id } });
    expect(await atualizarUsuario(f.ctxAdmin, f.externoLab.id, paraAlfa)).toEqual({ sucesso: false, motivo: "responsavel_em_outra_empresa" });
    await ownerDb.tarefa.update({ where: { id: f.tarefaBeta.id }, data: { responsavelUsuarioId: null } });

    expect(await atualizarUsuario(f.ctxAdmin, f.externoLab.id, paraAlfa)).toEqual({ sucesso: true, atribuicoesRemovidas: 1 });
    const usuario = await ownerDb.usuario.findUniqueOrThrow({ where: { id: f.externoLab.id }, include: { pessoaEnvolvida: true } });
    expect(usuario.prestadorId).toBeNull();
    expect(usuario.pessoaEnvolvida).toMatchObject({ clienteId: f.alfa.id, temAcesso: true });
    expect((await ownerDb.atribuicao.findMany({ where: { usuarioId: f.externoLab.id } })).map((a) => a.entidadeId)).toEqual([f.tarefaAlfa.id]);
  });

  it("de prestador para a equipe limpa o prestador; o externo antigo sem empresa pode virar prestador", async () => {
    expect(await atualizarUsuario(f.ctxAdmin, f.externoLab.id, {
      nome: "Lia", email: "lia.prestador@teste.local", perfil: "ADMIN_INTERNO", empresa: { tipo: "EQUIPE" },
    })).toMatchObject({ sucesso: true });
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { id: f.externoLab.id } })).prestadorId).toBeNull();

    const antigo = await ownerDb.usuario.create({ data: { nome: "Antigo", email: "antigo.prestador@teste.local", perfil: "ADMIN_EXTERNO" } });
    // "Sem empresa" não serve para quem tem prestador.
    expect(await atualizarUsuario(f.ctxAdmin, antigo.id, {
      nome: "Antigo", email: "antigo.prestador@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "NOVO_PRESTADOR" }, novoPrestador: { nome: "Lab Zeta" },
    })).toMatchObject({ sucesso: true });
    const prestador = await ownerDb.prestador.findFirstOrThrow({ where: { nome: "Lab Zeta" } });
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { id: antigo.id } })).prestadorId).toBe(prestador.id);
    expect(await atualizarUsuario(f.ctxAdmin, antigo.id, {
      nome: "Antigo", email: "antigo.prestador@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "SEM_EMPRESA" },
    })).toEqual({ sucesso: false, motivo: "empresa_invalida" });
  });

  it("mantém o prestador desativado na edição, mas não troca para outro desativado", async () => {
    await definirPrestadorAtivo(f.ctxAdmin, f.laboratorio.id, false);
    await definirPrestadorAtivo(f.ctxAdmin, f.outroPrestador.id, false);
    const lia = { nome: "Lia Souza", email: "lia.prestador@teste.local", perfil: "ADMIN_EXTERNO" as const };
    expect(await atualizarUsuario(f.ctxAdmin, f.externoLab.id, { ...lia, empresa: { tipo: "PRESTADOR", prestadorId: f.laboratorio.id } }))
      .toMatchObject({ sucesso: true });
    expect(await atualizarUsuario(f.ctxAdmin, f.externoLab.id, { ...lia, empresa: { tipo: "PRESTADOR", prestadorId: f.outroPrestador.id } }))
      .toEqual({ sucesso: false, motivo: "prestador_invalido" });
  });
});

describe("portal do cliente (decisão 5a)", () => {
  it("item com prestador responsável fica \"Com a Múltiplus\", como o de alguém da equipe, e não \"da sua empresa\"", async () => {
    await ownerDb.tarefa.update({ where: { id: f.tarefaAlfa.id }, data: { responsavelUsuarioId: f.externoLab.id } });
    const projeto = await buscarProjetoPortal(f.ctxCliente, f.projetoAlfa.id);
    // O nome aparece na trilha como o de qualquer responsável da equipe ("com Lia do Laboratório"); o que muda é o selo.
    expect(projeto?.trilha.etapas.find((e) => e.nome === "Análise de efluentes Alfa"))
      .toMatchObject({ responsavelExterno: false, responsavelNome: "Lia do Laboratório", selo: "MULTIPLUS" });
  });
});
