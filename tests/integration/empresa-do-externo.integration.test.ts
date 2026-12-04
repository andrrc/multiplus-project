/**
 * Fase 4 — empresa antes do perfil (docs/analises/fase4-empresa-antes-do-perfil.md).
 *
 * O externo pertence ao cliente da pessoa envolvida dele e só recebe tarefas desse cliente. A regra é conferida no servidor
 * (cadastro, edição, atribuição avulsa e escolha de responsável) e de novo no banco, pelos gatilhos, para a escrita direta.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/email", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/email")>();
  return { ...mod, enviarEmail: vi.fn(async () => {}) };
});

import { ownerDb, comoUsuario, limparFixtures, fecharConexoes } from "./setup/helpers";
import { adicionarAtribuicao, atualizarUsuario, criarUsuarioInterno, listarOpcoesDeAtribuicao } from "@/lib/usuarios";
import { atualizarTarefa, criarSubtarefa, criarTarefa } from "@/lib/projetos-tarefas";
import { MENSAGEM_OUTRA_EMPRESA, MENSAGEM_SEM_EMPRESA } from "@/lib/empresa-usuario";

const PRAZO = new Date("2027-03-10T00:00:00.000Z");

async function montarFixture() {
  const admin = await ownerDb.usuario.create({ data: { nome: "Talita", email: "talita.empresa@teste.local", perfil: "ADMIN" } });
  const interno = await ownerDb.usuario.create({ data: { nome: "Ivone", email: "ivone.empresa@teste.local", perfil: "ADMIN_INTERNO" } });
  const [alfa, beta] = await Promise.all([
    ownerDb.cliente.create({ data: { tipo: "PESSOA_JURIDICA", razaoSocial: "Indústria Alfa", cnpj: "11222333000181", segmento: "Indústria", origemContato: "Indicação" } }),
    ownerDb.cliente.create({ data: { tipo: "PESSOA_JURIDICA", razaoSocial: "Metalúrgica Beta", cnpj: "22333444000192", segmento: "Indústria", origemContato: "Indicação" } }),
  ]);
  const [projetoAlfa, projetoBeta] = await Promise.all([
    ownerDb.projeto.create({ data: { clienteId: alfa.id, unidadeId: `principal-${alfa.id}`, nome: "Gestão Alfa" } }),
    ownerDb.projeto.create({ data: { clienteId: beta.id, nome: "Gestão Beta" } }),
  ]);
  const [tarefaAlfa, tarefaBeta] = await Promise.all([
    ownerDb.tarefa.create({ data: { projetoId: projetoAlfa.id, nome: "Inventário Alfa", prazo: PRAZO } }),
    ownerDb.tarefa.create({ data: { projetoId: projetoBeta.id, nome: "Inventário Beta", prazo: PRAZO } }),
  ]);
  // Externo da Alfa, ligado à pessoa envolvida dela (como nasce a partir desta entrega).
  const pessoaAlfa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: alfa.id, nome: "Carlos", email: "carlos.empresa@teste.local", temAcesso: true } });
  const externoAlfa = await ownerDb.usuario.create({
    data: { nome: "Carlos", email: "carlos.empresa@teste.local", perfil: "ADMIN_EXTERNO", pessoaEnvolvidaId: pessoaAlfa.id },
  });
  // Externo antigo, sem pessoa envolvida: sem empresa.
  const externoSemEmpresa = await ownerDb.usuario.create({ data: { nome: "Antigo", email: "antigo.empresa@teste.local", perfil: "ADMIN_EXTERNO" } });

  return {
    ctxAdmin: { usuarioId: admin.id, perfil: "ADMIN" as const },
    ctxInterno: { usuarioId: interno.id, perfil: "ADMIN_INTERNO" as const },
    alfa, beta, projetoAlfa, projetoBeta, tarefaAlfa, tarefaBeta, pessoaAlfa, externoAlfa, externoSemEmpresa,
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

describe("cadastro com empresa", () => {
  it("o externo nasce ligado a uma pessoa envolvida nova do cliente, com as tarefas dele", async () => {
    const resultado = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Dora", email: "Dora.Empresa@teste.local", perfil: "ADMIN_EXTERNO", telefone: "(19) 99999-0000",
      empresa: { tipo: "CLIENTE", clienteId: f.alfa.id },
      atribuicoes: [{ entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id }],
    });
    expect(resultado.sucesso).toBe(true);
    if (!resultado.sucesso) return;

    const usuario = await ownerDb.usuario.findUniqueOrThrow({ where: { id: resultado.usuarioId }, include: { pessoaEnvolvida: true } });
    expect(usuario.pessoaEnvolvida).toMatchObject({ clienteId: f.alfa.id, nome: "Dora", email: "dora.empresa@teste.local", temAcesso: true, tipo: "PESSOA", telefone: "(19) 99999-0000" });
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: usuario.id, entidadeId: f.tarefaAlfa.id } })).toBe(1);
  });

  it("reaproveita a pessoa envolvida do cliente com o mesmo e-mail e sem acesso, sem duplicar", async () => {
    const existente = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: f.alfa.id, nome: "Edu", email: "edu.empresa@teste.local" } });
    const resultado = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Eduardo", email: "EDU.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "CLIENTE", clienteId: f.alfa.id }, atribuicoes: [],
    });
    expect(resultado.sucesso).toBe(true);
    if (!resultado.sucesso) return;

    const usuario = await ownerDb.usuario.findUniqueOrThrow({ where: { id: resultado.usuarioId } });
    expect(usuario.pessoaEnvolvidaId).toBe(existente.id);
    expect(await ownerDb.pessoaEnvolvida.count({ where: { clienteId: f.alfa.id, email: { equals: "edu.empresa@teste.local", mode: "insensitive" } } })).toBe(1);
    expect((await ownerDb.pessoaEnvolvida.findUniqueOrThrow({ where: { id: existente.id } })).temAcesso).toBe(true);
  });

  it("o \"Dar acesso\" da ficha usa a pessoa escolhida, e a de outro cliente é recusada", async () => {
    const pessoa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: f.alfa.id, nome: "Fábio", email: "fabio.empresa@teste.local" } });
    const deOutroCliente = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Fábio", email: "fabio.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "CLIENTE", clienteId: f.beta.id },
      pessoaEnvolvidaId: pessoa.id, atribuicoes: [],
    });
    expect(deOutroCliente).toEqual({ sucesso: false, motivo: "pessoa_invalida" });

    const certo = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Fábio", email: "fabio.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "CLIENTE", clienteId: f.alfa.id },
      pessoaEnvolvidaId: pessoa.id, atribuicoes: [],
    });
    expect(certo.sucesso).toBe(true);
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { email: "fabio.empresa@teste.local" } })).pessoaEnvolvidaId).toBe(pessoa.id);
  });

  it("recusa tarefa de outro cliente sem criar nada", async () => {
    const resultado = await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Gil", email: "gil.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "CLIENTE", clienteId: f.alfa.id },
      atribuicoes: [{ entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id }],
    });
    expect(resultado).toEqual({ sucesso: false, motivo: "atribuicao_de_outra_empresa" });
    expect(await ownerDb.usuario.count({ where: { email: "gil.empresa@teste.local" } })).toBe(0);
    expect(await ownerDb.pessoaEnvolvida.count({ where: { email: "gil.empresa@teste.local" } })).toBe(0);
  });

  it("recusa perfil fora da empresa e cliente desativado", async () => {
    expect(await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Hugo", email: "hugo.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "EQUIPE" }, atribuicoes: [],
    })).toEqual({ sucesso: false, motivo: "perfil_fora_da_empresa" });
    expect(await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Hugo", email: "hugo.empresa@teste.local", perfil: "ADMIN_INTERNO", empresa: { tipo: "CLIENTE", clienteId: f.alfa.id }, atribuicoes: [],
    })).toEqual({ sucesso: false, motivo: "perfil_fora_da_empresa" });

    await ownerDb.cliente.update({ where: { id: f.beta.id }, data: { ativo: false } });
    expect(await criarUsuarioInterno(f.ctxAdmin, {
      nome: "Hugo", email: "hugo.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "CLIENTE", clienteId: f.beta.id }, atribuicoes: [],
    })).toEqual({ sucesso: false, motivo: "empresa_invalida" });
    expect(await ownerDb.usuario.count({ where: { email: "hugo.empresa@teste.local" } })).toBe(0);
  });

  it("o interno não cria usuário com empresa", async () => {
    expect(await criarUsuarioInterno(f.ctxInterno, {
      nome: "Intruso", email: "intruso.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "CLIENTE", clienteId: f.alfa.id }, atribuicoes: [],
    })).toEqual({ sucesso: false, motivo: "sem_permissao" });
  });

  it("as opções de atribuição do externo ficam só nas tarefas da empresa", async () => {
    const opcoes = await listarOpcoesDeAtribuicao(f.ctxAdmin, "ADMIN_EXTERNO", f.alfa.id);
    expect(opcoes.map((o) => o.entidadeId)).toEqual([f.tarefaAlfa.id]);
  });
});

describe("atribuição avulsa", () => {
  it("aceita tarefa da própria empresa e recusa a de outra", async () => {
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoAlfa.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id })).toEqual({ sucesso: true });
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoAlfa.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id }))
      .toEqual({ sucesso: false, motivo: "outra_empresa" });
  });

  it("externo sem empresa não recebe atribuição nova", async () => {
    expect(await adicionarAtribuicao(f.ctxAdmin, f.externoSemEmpresa.id, { entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id }))
      .toEqual({ sucesso: false, motivo: "sem_empresa" });
  });
});

describe("gatilhos do banco (escrita direta pela role da aplicação)", () => {
  it("recusa atribuição de tarefa de outra empresa", async () => {
    await expect(comoUsuario(f.ctxAdmin, (tx) =>
      tx.atribuicao.create({ data: { usuarioId: f.externoAlfa.id, entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id } }),
    )).rejects.toThrow(MENSAGEM_OUTRA_EMPRESA);
  });

  it("recusa o externo de outra empresa como responsável de tarefa e de subtarefa", async () => {
    await expect(comoUsuario(f.ctxAdmin, (tx) =>
      tx.tarefa.update({ where: { id: f.tarefaBeta.id }, data: { responsavelUsuarioId: f.externoAlfa.id } }),
    )).rejects.toThrow(MENSAGEM_OUTRA_EMPRESA);
    await expect(comoUsuario(f.ctxAdmin, (tx) =>
      tx.subtarefa.create({ data: { tarefaId: f.tarefaBeta.id, titulo: "Coleta", atribuidoAUsuarioId: f.externoAlfa.id } }),
    )).rejects.toThrow(MENSAGEM_OUTRA_EMPRESA);
  });

  it("aceita o externo na própria empresa", async () => {
    await comoUsuario(f.ctxAdmin, async (tx) => {
      await tx.tarefa.update({ where: { id: f.tarefaAlfa.id }, data: { responsavelUsuarioId: f.externoAlfa.id } });
      await tx.subtarefa.create({ data: { tarefaId: f.tarefaAlfa.id, titulo: "Coleta", atribuidoAUsuarioId: f.externoAlfa.id } });
      await tx.atribuicao.create({ data: { usuarioId: f.externoAlfa.id, entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id } });
    });
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: f.externoAlfa.id } })).toBe(1);
  });

  it("não barra no banco o externo antigo sem empresa (decisão 3a)", async () => {
    await comoUsuario(f.ctxAdmin, (tx) =>
      tx.atribuicao.create({ data: { usuarioId: f.externoSemEmpresa.id, entidadeTipo: "TAREFA", entidadeId: f.tarefaBeta.id } }),
    );
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: f.externoSemEmpresa.id } })).toBe(1);
  });
});

describe("responsável escolhido pela administração", () => {
  it("recusa o externo de outra empresa ao criar tarefa e subtarefa", async () => {
    await expect(criarTarefa(f.ctxAdmin, { projetoId: f.projetoBeta.id, nome: "Relatório", prazo: PRAZO, responsavelUsuarioId: f.externoAlfa.id }))
      .rejects.toThrow(MENSAGEM_OUTRA_EMPRESA);
    await expect(criarSubtarefa(f.ctxAdmin, { tarefaId: f.tarefaBeta.id, titulo: "Coleta", atribuidoAUsuarioId: f.externoAlfa.id }))
      .rejects.toThrow(MENSAGEM_OUTRA_EMPRESA);
  });

  it("recusa o externo sem empresa como responsável novo, mas mantém o que ele já tinha", async () => {
    await expect(criarTarefa(f.ctxAdmin, { projetoId: f.projetoAlfa.id, nome: "Relatório", prazo: PRAZO, responsavelUsuarioId: f.externoSemEmpresa.id }))
      .rejects.toThrow(MENSAGEM_SEM_EMPRESA);

    await ownerDb.tarefa.update({ where: { id: f.tarefaAlfa.id }, data: { responsavelUsuarioId: f.externoSemEmpresa.id } });
    const editada = await atualizarTarefa(f.ctxAdmin, f.tarefaAlfa.id, { nome: "Inventário Alfa revisado", prazo: PRAZO, responsavelUsuarioId: f.externoSemEmpresa.id });
    expect(editada.nome).toBe("Inventário Alfa revisado");
  });

  it("aceita o externo na própria empresa", async () => {
    const tarefa = await criarTarefa(f.ctxAdmin, { projetoId: f.projetoAlfa.id, nome: "Relatório", prazo: PRAZO, responsavelUsuarioId: f.externoAlfa.id });
    expect(tarefa.responsavelUsuarioId).toBe(f.externoAlfa.id);
  });
});

describe("edição: troca de empresa e de perfil", () => {
  const dados = (perfil: "ADMIN_EXTERNO" | "ADMIN_INTERNO", empresa: Parameters<typeof atualizarUsuario>[2]["empresa"]) => ({
    nome: "Carlos", email: "carlos.empresa@teste.local", perfil, empresa,
  });

  it("trocar a empresa liga a outra pessoa envolvida e remove as atribuições de fora", async () => {
    await ownerDb.atribuicao.create({ data: { usuarioId: f.externoAlfa.id, entidadeTipo: "TAREFA", entidadeId: f.tarefaAlfa.id } });
    const resultado = await atualizarUsuario(f.ctxAdmin, f.externoAlfa.id, dados("ADMIN_EXTERNO", { tipo: "CLIENTE", clienteId: f.beta.id }));
    expect(resultado).toEqual({ sucesso: true, atribuicoesRemovidas: 1 });

    const usuario = await ownerDb.usuario.findUniqueOrThrow({ where: { id: f.externoAlfa.id }, include: { pessoaEnvolvida: true } });
    expect(usuario.pessoaEnvolvida?.clienteId).toBe(f.beta.id);
    expect((await ownerDb.pessoaEnvolvida.findUniqueOrThrow({ where: { id: f.pessoaAlfa.id } })).temAcesso).toBe(false);
  });

  it("recusa a troca enquanto a pessoa for responsável direta por item de outra empresa", async () => {
    await ownerDb.tarefa.update({ where: { id: f.tarefaAlfa.id }, data: { responsavelUsuarioId: f.externoAlfa.id } });
    expect(await atualizarUsuario(f.ctxAdmin, f.externoAlfa.id, dados("ADMIN_EXTERNO", { tipo: "CLIENTE", clienteId: f.beta.id })))
      .toEqual({ sucesso: false, motivo: "responsavel_em_outra_empresa" });
  });

  it("virar equipe desfaz o vínculo com a pessoa envolvida, sem apagá-la", async () => {
    const resultado = await atualizarUsuario(f.ctxAdmin, f.externoAlfa.id, dados("ADMIN_INTERNO", { tipo: "EQUIPE" }));
    expect(resultado.sucesso).toBe(true);
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { id: f.externoAlfa.id } })).pessoaEnvolvidaId).toBeNull();
    expect(await ownerDb.pessoaEnvolvida.findUniqueOrThrow({ where: { id: f.pessoaAlfa.id } })).toMatchObject({ ativo: true, temAcesso: false });
  });

  it("o externo antigo pode ficar sem empresa ou escolher uma; quem já tem empresa não volta a ficar sem", async () => {
    const semMudar = await atualizarUsuario(f.ctxAdmin, f.externoSemEmpresa.id, { nome: "Antigo", email: "antigo.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "SEM_EMPRESA" } });
    expect(semMudar.sucesso).toBe(true);

    const escolhendo = await atualizarUsuario(f.ctxAdmin, f.externoSemEmpresa.id, { nome: "Antigo", email: "antigo.empresa@teste.local", perfil: "ADMIN_EXTERNO", empresa: { tipo: "CLIENTE", clienteId: f.alfa.id } });
    expect(escolhendo.sucesso).toBe(true);
    const usuario = await ownerDb.usuario.findUniqueOrThrow({ where: { id: f.externoSemEmpresa.id }, include: { pessoaEnvolvida: true } });
    expect(usuario.pessoaEnvolvida?.clienteId).toBe(f.alfa.id);

    expect(await atualizarUsuario(f.ctxAdmin, f.externoAlfa.id, dados("ADMIN_EXTERNO", { tipo: "SEM_EMPRESA" })))
      .toEqual({ sucesso: false, motivo: "empresa_invalida" });
  });

  it("o interno não edita usuário", async () => {
    expect(await atualizarUsuario(f.ctxInterno, f.externoAlfa.id, dados("ADMIN_EXTERNO", { tipo: "CLIENTE", clienteId: f.beta.id })))
      .toEqual({ sucesso: false, motivo: "sem_permissao" });
  });
});
