/**
 * Agenda do colaborador interno e restrição de dados do colaborador externo (análise de 13/11/2026,
 * docs/analises/restricao-externo-e-agenda-interno.md). Roda contra o Postgres de verdade, pela role RLS-restrita.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { carregarAgendaColaborador, listarItensAgenda, listarItensAgendaColaborador } from "@/lib/projetos-tarefas";
import { buscarClienteContextual, listarClientesContextuais } from "@/lib/clientes";
import { ownerDb, limparFixtures, fecharConexoes } from "./setup/helpers";

const data = (valor: string) => new Date(`${valor}T00:00:00.000Z`);
const inicio = data("2030-01-01");
const fim = new Date("2030-01-31T23:59:59.000Z");

let admin: { id: string };
let interno: { id: string };
let externo: { id: string };
let colega: { id: string };
let cliente: { id: string };
let projetoDoInterno: { id: string };
let projetoDeOutro: { id: string };

const ctxAdmin = () => ({ usuarioId: admin.id, perfil: "ADMIN" as const });
const ctxInterno = () => ({ usuarioId: interno.id, perfil: "ADMIN_INTERNO" as const });
const ctxExterno = () => ({ usuarioId: externo.id, perfil: "ADMIN_EXTERNO" as const });

beforeAll(async () => {
  await limparFixtures();
  admin = await ownerDb.usuario.create({ data: { nome: "Talita agenda", email: "talita.agenda@teste.local", perfil: "ADMIN" } });
  interno = await ownerDb.usuario.create({ data: { nome: "Interno agenda", email: "interno.agenda@teste.local", perfil: "ADMIN_INTERNO" } });
  externo = await ownerDb.usuario.create({ data: { nome: "Externo agenda", email: "externo.agenda@teste.local", perfil: "ADMIN_EXTERNO" } });
  colega = await ownerDb.usuario.create({ data: { nome: "Colega agenda", email: "colega.agenda@teste.local", perfil: "ADMIN_INTERNO" } });
  cliente = await ownerDb.cliente.create({
    data: {
      razaoSocial: "Cliente agenda Ltda",
      cnpj: "55666777000108",
      segmento: "Industrial",
      origemContato: "Indicação",
      endereco: "Rua Reservada, 100",
      cep: "18000000",
      rg: "12.345.678-9",
    },
  });
  projetoDoInterno = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Projeto do interno" } });
  projetoDeOutro = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Projeto de outra equipe" } });
  await ownerDb.atribuicao.create({ data: { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projetoDoInterno.id } });
  await ownerDb.tarefa.create({ data: { projetoId: projetoDoInterno.id, nome: "Prazo do interno", prazo: data("2030-01-10"), responsavelUsuarioId: interno.id } });
  await ownerDb.tarefa.create({ data: { projetoId: projetoDoInterno.id, nome: "Prazo do colega", prazo: data("2030-01-11"), responsavelUsuarioId: colega.id, periodicidade: "MENSAL" } });
  await ownerDb.tarefa.create({ data: { projetoId: projetoDoInterno.id, nome: "Atrasada de dezembro", prazo: data("2029-12-15"), responsavelUsuarioId: colega.id } });
  await ownerDb.tarefa.create({ data: { projetoId: projetoDeOutro.id, nome: "Prazo de outra equipe", prazo: data("2030-01-12") } });
  await ownerDb.tarefa.create({ data: { projetoId: projetoDoInterno.id, nome: "Prazo fora do mês", prazo: data("2030-03-05") } });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("agenda do colaborador interno", () => {
  it("lista só os prazos do mês das tarefas do escopo dele", async () => {
    const itens = await listarItensAgendaColaborador(ctxInterno(), inicio, fim);
    expect(itens.map((item) => item.nome)).toEqual(["Prazo do interno", "Prazo do colega"]);
    expect(itens[0]).toMatchObject({ projeto: { nome: "Projeto do interno", cliente: { razaoSocial: "Cliente agenda Ltda" } } });
  });

  it("traz o nome do colega responsável (ele não lê usuarios) e marca o próprio como 'você'", async () => {
    const { itens, anteriores, clientes, responsaveis } = await carregarAgendaColaborador(ctxInterno(), inicio, fim);
    expect(itens.find((item) => item.nome === "Prazo do interno")?.responsaveis).toEqual([{ valor: `usuario:${interno.id}`, nome: "Interno agenda", voce: true }]);
    expect(itens.find((item) => item.nome === "Prazo do colega")).toMatchObject({ periodicidade: "MENSAL", responsaveis: [{ valor: `usuario:${colega.id}`, nome: "Colega agenda", voce: false }] });
    // A faixa de atrasados e os filtros enxergam o mesmo escopo, sem o projeto de outra equipe.
    expect(anteriores.map((item) => item.nome)).toEqual(["Atrasada de dezembro"]);
    expect(clientes).toEqual([{ id: cliente.id, razaoSocial: "Cliente agenda Ltda" }]);
    expect(responsaveis.map((r) => r.nome)).toEqual(["Colega agenda", "Interno agenda (você)"]);
    // Sem dado cadastral do usuário além do nome.
    expect(JSON.stringify(itens)).not.toMatch(/@teste\.local/);
  });

  it("lê do banco só o mês, as séries e as abertas anteriores, mas os filtros seguem todo o histórico do escopo", async () => {
    const antigo = await ownerDb.usuario.create({ data: { nome: "Antigo agenda", email: "antigo.agenda@teste.local", perfil: "ADMIN_INTERNO" } });
    const pessoa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: cliente.id, nome: "Pessoa agenda" } });
    await ownerDb.tarefa.create({ data: { projetoId: projetoDoInterno.id, nome: "Concluída de 2028", prazo: data("2028-05-10"), status: "CONCLUIDO", responsavelUsuarioId: antigo.id } });
    await ownerDb.tarefa.create({ data: { projetoId: projetoDoInterno.id, nome: "Cancelada de 2028", prazo: data("2028-06-10"), status: "CANCELADO", responsavelId: pessoa.id } });
    const { itens, anteriores, responsaveis } = await carregarAgendaColaborador(ctxInterno(), inicio, fim);
    expect(itens.map((item) => item.nome)).toEqual(["Prazo do interno", "Prazo do colega"]);
    expect(anteriores.map((item) => item.nome)).toEqual(["Atrasada de dezembro"]);
    expect(responsaveis).toEqual([
      { valor: `usuario:${antigo.id}`, nome: "Antigo agenda" },
      { valor: `usuario:${colega.id}`, nome: "Colega agenda" },
      { valor: `usuario:${interno.id}`, nome: "Interno agenda (você)" },
      { valor: `pessoa:${pessoa.id}`, nome: "Pessoa agenda" },
    ]);
  });

  it("a administração continua vendo todos os prazos na própria agenda", async () => {
    const itens = await listarItensAgenda(ctxAdmin(), inicio, fim);
    expect(itens.map((item) => item.nome)).toEqual(["Prazo do interno", "Prazo do colega", "Prazo de outra equipe"]);
  });

  it("recusa o colaborador externo e a administração na consulta do colaborador", async () => {
    await expect(listarItensAgendaColaborador(ctxExterno(), inicio, fim)).rejects.toThrow("Agenda disponível somente para o colaborador interno.");
    await expect(listarItensAgendaColaborador(ctxAdmin(), inicio, fim)).rejects.toThrow("Agenda disponível somente para o colaborador interno.");
    await expect(carregarAgendaColaborador(ctxExterno(), inicio, fim)).rejects.toThrow("Agenda disponível somente para o colaborador interno.");
  });

  it("o colaborador não usa a consulta da administração", async () => {
    await expect(listarItensAgenda(ctxInterno(), inicio, fim)).rejects.toThrow(/Ação restrita ao Administrador/);
  });
});

describe("cadastro contextual do cliente para colaboradores", () => {
  it("não entrega RG, endereço nem CEP ao colaborador interno", async () => {
    const detalhe = await buscarClienteContextual(ctxInterno(), cliente.id);
    expect(detalhe).toMatchObject({ id: cliente.id, razaoSocial: "Cliente agenda Ltda" });
    for (const campo of ["rg", "endereco", "cep"]) expect(detalhe).not.toHaveProperty(campo);
    const lista = await listarClientesContextuais(ctxInterno());
    for (const campo of ["rg", "endereco", "cep"]) expect(lista[0]).not.toHaveProperty(campo);
  });
});
