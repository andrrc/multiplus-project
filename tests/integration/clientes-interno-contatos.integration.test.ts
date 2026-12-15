import { afterAll, beforeAll, expect, it } from "vitest";
import { buscarClienteContextual } from "@/lib/clientes";
import { buscarContatosDoClienteParaInterno } from "@/lib/contatos-cliente-interno";
import { appDb, comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

async function montarEmpresa() {
  const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa de teste", segmento: "Indústria", origemContato: "Indicação" } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Visível por inteiro" } });
  const alheio = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Outro projeto" } });
  const interno = async (nome: string) => ownerDb.usuario.create({ data: { nome, email: `${nome}@teste.local`, perfil: "ADMIN_INTERNO" } });
  const [integral, parcial, semVinculo] = await Promise.all([interno("integral"), interno("parcial"), interno("semvinculo")]);
  const atribuicao = await ownerDb.atribuicao.create({ data: { usuarioId: integral.id, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
  await ownerDb.pontoContato.create({ data: {
    clienteId: cliente.id, nome: "  Ana Contato  ", cargo: "Coordenação", email: "ana@teste.local",
    telefone: "telefone reservado", cpf: "cpf reservado", endereco: "endereço reservado",
  } });
  const cadastrarPessoa = (nome: string, ativo = true) => ownerDb.pessoaEnvolvida.create({
    data: { clienteId: cliente.id, nome, ativo, cargo: nome === "Bia" ? "Técnica" : null, email: "privado@teste.local", telefone: "reservado" },
  });
  const [bia, caio, dora, elis] = await Promise.all([
    cadastrarPessoa("Bia"), cadastrarPessoa("Caio"), cadastrarPessoa("Dora"), cadastrarPessoa("Elis"), cadastrarPessoa("Inativa", false),
  ]);
  const contaExterna = (pessoa: { id: string; nome: string }, ativo: boolean, senhaHash: string | null) => ownerDb.usuario.create({
    data: { nome: pessoa.nome, email: `${pessoa.nome}@teste.local`, perfil: "ADMIN_EXTERNO", pessoaEnvolvidaId: pessoa.id, ativo, senhaHash },
  });
  const [externo] = await Promise.all([contaExterna(bia, true, "hash"), contaExterna(caio, true, null), contaExterna(dora, false, "hash")]);
  const portal = await ownerDb.usuario.create({ data: { nome: "Pessoa do portal", email: "portal@teste.local", perfil: "CLIENTE", clienteId: cliente.id } });
  await ownerDb.usuario.create({ data: { nome: "Segunda conta", email: "portal2@teste.local", perfil: "CLIENTE", clienteId: cliente.id } });
  const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa da Bia", responsavelId: bia.id } });
  await ownerDb.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefa.id } });
  await ownerDb.subtarefa.createMany({ data: [
    { tarefaId: tarefa.id, titulo: "Pela conta", atribuidoAUsuarioId: externo.id },
    { tarefaId: tarefa.id, titulo: "Pela pessoa", atribuidoAId: bia.id },
    { tarefaId: tarefa.id, titulo: "Fora do cadastro ativo", atribuidoAId: bia.id, ativo: false },
  ] });
  await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Sua tarefa", responsavelUsuarioId: parcial.id } });
  const tarefaAlheia = await ownerDb.tarefa.create({ data: { projetoId: alheio.id, nome: "Tarefa invisível", responsavelId: bia.id } });
  await ownerDb.subtarefa.create({ data: { tarefaId: tarefaAlheia.id, titulo: "Subtarefa invisível", atribuidoAId: elis.id } });
  const tarefaParcial = await ownerDb.tarefa.create({ data: { projetoId: alheio.id, nome: "Tarefa vista pela subtarefa", responsavelId: elis.id } });
  await ownerDb.subtarefa.createMany({ data: [
    { tarefaId: tarefaParcial.id, titulo: "Própria", atribuidoAUsuarioId: integral.id },
    { tarefaId: tarefaParcial.id, titulo: "De outra pessoa", atribuidoAId: elis.id },
  ] });
  return { cliente, projeto, atribuicao, integral, parcial, semVinculo, externo, portal };
}

let dados: Awaited<ReturnType<typeof montarEmpresa>>;
const ctx = (usuario: { id: string; perfil: ContextoUsuario["perfil"] }) => ({ usuarioId: usuario.id, perfil: usuario.perfil });

beforeAll(async () => {
  await limparFixtures();
  dados = await montarEmpresa();
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("entrega só os campos aprovados e deduplica vínculos e contas do portal", async () => {
  const { integral, cliente } = dados;
  expect(await buscarContatosDoClienteParaInterno(ctx(integral), cliente.id)).toEqual({
    pessoas: [
      { nome: "Bia", cargo: "Técnica", acesso: "EXTERNO", tarefas: 1, subtarefas: 2 },
      { nome: "Caio", cargo: null, acesso: "PENDENTE", tarefas: 0, subtarefas: 0 },
      { nome: "Dora", cargo: null, acesso: "BLOQUEADO", tarefas: 0, subtarefas: 0 },
      { nome: "Elis", cargo: null, acesso: "SEM_ACESSO", tarefas: 1, subtarefas: 0 },
      { nome: cliente.razaoSocial, cargo: null, acesso: "PORTAL", tarefas: 0, subtarefas: 0 },
    ],
    pontoContato: { nome: "Ana Contato", cargo: "Coordenação", email: "ana@teste.local" },
  });
});

it("restringe a chamada direta no banco a uma conta interna com atribuição integral ativa", async () => {
  const { cliente, parcial, semVinculo, externo, portal } = dados;
  expect(await buscarClienteContextual(ctx(parcial), cliente.id)).toMatchObject({ id: cliente.id });
  expect(await buscarContatosDoClienteParaInterno(ctx(parcial), cliente.id)).toBeNull();
  expect(await appDb.$queryRaw`SELECT * FROM pessoas_e_contato_do_cliente_para_interno(${cliente.id})`).toEqual([]);
  for (const sessao of [ctx(parcial), ctx(semVinculo), ctx(externo), ctx(portal), { ...ctx(externo), perfil: "ADMIN_INTERNO" as const }]) {
    expect(await comoUsuario(sessao, (tx) => tx.$queryRaw`SELECT * FROM pessoas_e_contato_do_cliente_para_interno(${cliente.id})`)).toEqual([]);
  }
});

it("aplica a revogação e a desativação na leitura seguinte", async () => {
  const { cliente, projeto, atribuicao, integral } = dados;
  const cartoes = () => buscarContatosDoClienteParaInterno(ctx(integral), cliente.id);
  await ownerDb.cliente.update({ where: { id: cliente.id }, data: { ativo: false } });
  try { expect(await cartoes()).toBeNull(); } finally {
    await ownerDb.cliente.update({ where: { id: cliente.id }, data: { ativo: true } });
  }
  await ownerDb.projeto.update({ where: { id: projeto.id }, data: { ativo: false } });
  try { expect(await cartoes()).toBeNull(); } finally {
    await ownerDb.projeto.update({ where: { id: projeto.id }, data: { ativo: true } });
  }
  await ownerDb.usuario.update({ where: { id: integral.id }, data: { ativo: false } });
  try { expect(await cartoes()).toBeNull(); } finally {
    await ownerDb.usuario.update({ where: { id: integral.id }, data: { ativo: true } });
  }
  await ownerDb.atribuicao.delete({ where: { id: atribuicao.id } });
  try {
    expect(await buscarClienteContextual(ctx(integral), cliente.id)).toMatchObject({ id: cliente.id });
    expect(await cartoes()).toBeNull();
  } finally {
    await ownerDb.atribuicao.create({ data: atribuicao });
  }
});

it("omite o contato ausente e mantém só os campos preenchidos de um registro parcial", async () => {
  const { cliente, integral } = dados;
  const original = await ownerDb.pontoContato.delete({ where: { clienteId: cliente.id } });
  const cartoes = () => buscarContatosDoClienteParaInterno(ctx(integral), cliente.id);
  try {
    expect(await cartoes()).toMatchObject({ pontoContato: null });
    await ownerDb.pontoContato.create({ data: { clienteId: cliente.id, nome: "  ", telefone: "reservado" } });
    expect(await cartoes()).toMatchObject({ pontoContato: null });
    await ownerDb.pontoContato.update({ where: { clienteId: cliente.id }, data: { cargo: " Fiscal " } });
    expect(await cartoes()).toMatchObject({ pontoContato: { nome: null, cargo: "Fiscal", email: null } });
  } finally {
    await ownerDb.pontoContato.deleteMany({ where: { clienteId: cliente.id } });
    await ownerDb.pontoContato.create({ data: original });
  }
});
