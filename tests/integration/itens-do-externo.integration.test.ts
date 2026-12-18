import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { listarItensAtribuidosDoExterno, listarItensDoExterno } from "@/lib/itens-do-externo";
import { buscarTarefaParaColaborador, decidirSolicitacaoConclusao } from "@/lib/projetos-tarefas";
import { fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const externo: ContextoUsuario = { usuarioId: "", perfil: "ADMIN_EXTERNO" };
const outro: ContextoUsuario = { usuarioId: "", perfil: "ADMIN_EXTERNO" };
const prestador: ContextoUsuario = { usuarioId: "", perfil: "ADMIN_EXTERNO" };
let projetoId: string;
let pessoaId: string;
let tarefaPropria: string;
let tarefaDeContexto: string;
let antiga: string;
let deHoje: string;
let emConferencia: string;
let devolvida: string;
let semPrazo: string;
let deFora: string;
let itemDoPrestador: string;
const prazo = (dias: number) => new Date(dataDeHojeEmSaoPaulo() + dias * 86_400_000);

beforeAll(async () => {
  await limparFixtures();
  const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Cliente da lista", segmento: "Teste", origemContato: "Teste" } });
  projetoId = (await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Projeto da lista" } })).id;
  pessoaId = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: cliente.id, nome: "Pessoa da lista", temAcesso: true } })).id;
  const empresaPrestadora = await ownerDb.prestador.create({ data: { nome: "Laboratório da lista" } });
  externo.usuarioId = (await ownerDb.usuario.create({ data: {
    nome: "Externo da lista", email: "externo.lista@teste.local", perfil: "ADMIN_EXTERNO", pessoaEnvolvidaId: pessoaId,
  } })).id;
  outro.usuarioId = (await ownerDb.usuario.create({ data: {
    nome: "Outro externo da lista", email: "outro.lista@teste.local", perfil: "ADMIN_EXTERNO",
    pessoaEnvolvida: { create: { clienteId: cliente.id, nome: "Outro externo da lista", temAcesso: true } },
  } })).id;
  prestador.usuarioId = (await ownerDb.usuario.create({ data: {
    nome: "Prestador da lista", email: "prestador.lista@teste.local", perfil: "ADMIN_EXTERNO", prestadorId: empresaPrestadora.id,
  } })).id;
  tarefaPropria = (await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa própria", prazo: prazo(9), responsavelUsuarioId: externo.usuarioId } })).id;
  tarefaDeContexto = (await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa de contexto", prazo: prazo(15) } })).id;
  await ownerDb.atribuicao.upsert({
    where: { usuarioId_entidadeTipo_entidadeId: { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaPropria } },
    update: {},
    create: { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaPropria },
  });
  const criar = async (titulo: string, extra: Partial<Prisma.SubtarefaUncheckedCreateInput>) =>
    (await ownerDb.subtarefa.create({ data: { titulo, tarefaId: tarefaDeContexto, atribuidoAUsuarioId: externo.usuarioId, ...extra } })).id;
  antiga = await criar("Antiga", { prazo: prazo(-4), atribuidoAUsuarioId: null, atribuidoAId: pessoaId });
  deHoje = await criar("De hoje", { prazo: prazo(0), tarefaId: tarefaPropria });
  semPrazo = await criar("Sem prazo", {});
  emConferencia = await criar("Em conferência", { prazo: prazo(-3), comprovanteExigido: true, comprovanteQuantidade: 1 });
  devolvida = await criar("Devolvida", { prazo: prazo(-2), comprovanteExigido: true, comprovanteQuantidade: 2 });
  deFora = await criar("De outro externo na tarefa própria", { tarefaId: tarefaPropria, atribuidoAUsuarioId: outro.usuarioId });
  itemDoPrestador = await criar("Própria do prestador", { atribuidoAUsuarioId: prestador.usuarioId });
  await criar("Desativada", { ativo: false });

  const pedido = await ownerDb.solicitacaoConclusao.create({ data: {
    subtarefaId: emConferencia, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "Externo da lista", statusAnterior: "EM_ANDAMENTO",
  } });
  await ownerDb.arquivoComprovante.create({ data: {
    subtarefaId: emConferencia, solicitacaoId: pedido.id, chave: "teste/lista-externo.pdf", nomeOriginal: "arquivo.pdf",
    tipo: "application/pdf", tamanhoBytes: 10, enviadoPorId: externo.usuarioId, enviadoPorNome: "Externo da lista",
  } });
  const pedidoDevolvido = await ownerDb.solicitacaoConclusao.create({ data: {
    subtarefaId: devolvida, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "Externo da lista", statusAnterior: "EM_ANDAMENTO",
  } });
  const admin = await ownerDb.usuario.create({ data: { nome: "Admin da lista", email: "admin.lista@teste.local", perfil: "ADMIN" } });
  await decidirSolicitacaoConclusao({ usuarioId: admin.id, perfil: "ADMIN" }, pedidoDevolvido.id, false, "Mostrar o número de série.");
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("itens próprios na lista do externo", () => {
  it("agrupa pelo próprio pedido e ordena pelo próprio prazo, incluindo a tarefa uma vez", async () => {
    const itens = await listarItensDoExterno(externo);
    expect(itens.map((item) => item.id)).toEqual([antiga, emConferencia, devolvida, deHoje, tarefaPropria, semPrazo]);
    expect(itens.find((item) => item.id === antiga)).toMatchObject({ tipo: "SUBTAREFA", tarefaId: tarefaDeContexto, prazo: prazo(-4) });
    expect(itens.find((item) => item.id === deHoje)?.prazo).toEqual(prazo(0));
    expect(itens.find((item) => item.id === emConferencia)).toMatchObject({
      situacaoEnvio: "aguardando", emConferenciaDesde: expect.any(Date), quantidadeEnviada: 1,
    });
    expect(itens.find((item) => item.id === devolvida)).toMatchObject({
      situacaoEnvio: "devolvida", emConferenciaDesde: null, motivoDevolucao: "Mostrar o número de série.", comprovanteQuantidade: 2,
    });
    expect(itens.find((item) => item.id === tarefaPropria)).toMatchObject({ tipo: "TAREFA", situacaoEnvio: "para_enviar", emConferenciaDesde: null });
    expect(itens.find((item) => item.id === semPrazo)?.prazo).toBeNull();
  });

  it("abre apenas a subtarefa própria e perde o acesso ao desativar ou trocar o responsável", async () => {
    const buscar = (tarefaId: string, subtarefaDoExterno: string) => buscarTarefaParaColaborador(externo, tarefaId, { subtarefaDoExterno });
    expect((await buscar(tarefaDeContexto, antiga))?.subtarefas.map((item) => item.id)).toEqual([antiga]);
    expect(await buscar(tarefaPropria, antiga)).toBeNull();
    expect(await buscar(tarefaPropria, deFora)).toBeNull();
    expect((await listarItensDoExterno(outro)).map((item) => item.id)).toEqual([deFora]);
    expect((await listarItensDoExterno(prestador)).map((item) => item.id)).toEqual([itemDoPrestador]);
    expect((await listarItensAtribuidosDoExterno(externo)).map((item) => item.id))
      .toEqual([antiga, emConferencia, devolvida, deHoje, tarefaPropria, semPrazo]);

    await ownerDb.subtarefa.update({ where: { id: antiga }, data: { atribuidoAId: null, atribuidoAUsuarioId: outro.usuarioId } });
    await ownerDb.subtarefa.update({ where: { id: deHoje }, data: { ativo: false } });
    expect((await listarItensDoExterno(externo)).map((item) => item.id)).toEqual([emConferencia, devolvida, tarefaPropria, semPrazo]);
    expect((await listarItensAtribuidosDoExterno(externo)).map((item) => item.id))
      .toEqual([emConferencia, devolvida, tarefaPropria, semPrazo]);
    expect(await buscar(tarefaDeContexto, antiga)).toBeNull();
    expect(await buscar(tarefaPropria, deHoje)).toBeNull();
  });
});

describe("itens atribuídos no Meu perfil do externo", () => {
  it("mostra a primeira ocorrência aberta e distingue séries homônimas, avulsas e séries encerradas", async () => {
    const novoProjeto = (await ownerDb.projeto.create({ data: {
      clienteId: (await ownerDb.projeto.findUniqueOrThrow({ where: { id: projetoId } })).clienteId,
      nome: "Outro projeto da lista",
    } })).id;
    const criar = (dados: Partial<Prisma.TarefaUncheckedCreateInput>) => ownerDb.tarefa.create({ data: {
      projetoId, nome: "Inspeção", responsavelUsuarioId: externo.usuarioId, ...dados,
    } });
    const mensal = await criar({ prazo: prazo(1), periodicidade: "MENSAL", serieId: "mensal-perfil" });
    const trimestral = await criar({ projetoId: novoProjeto, prazo: prazo(2), periodicidade: "TRIMESTRAL", serieId: "trimestral-perfil" });
    const encerrada = await criar({ nome: "Em aberto após encerrar a série", prazo: prazo(3), serieId: "encerrada-perfil", serieEncerradaEm: prazo(0) });
    const legada = await criar({ nome: "Legada sem série", prazo: prazo(4), periodicidade: "MENSAL" });
    for (const dados of [
      { prazo: prazo(-5), periodicidade: "MENSAL", serieId: mensal.serieId, status: "CONCLUIDO" },
      { prazo: prazo(30), periodicidade: "MENSAL", serieId: mensal.serieId },
      { nome: "Cancelada", status: "CANCELADO" },
      { nome: "Desativada", ativo: false },
    ] as const) await criar(dados);
    const concluida = await ownerDb.subtarefa.create({ data: {
      tarefaId: tarefaDeContexto, titulo: "Fechada", status: "CONCLUIDO", atribuidoAUsuarioId: externo.usuarioId,
    } });

    const itens = await listarItensAtribuidosDoExterno(externo);
    expect(itens.filter((item) => item.nome === "Inspeção")).toEqual([
      expect.objectContaining({ id: mensal.id, contexto: "Projeto da lista", rotulo: "Todo mês" }),
      expect.objectContaining({ id: trimestral.id, contexto: "Outro projeto da lista", rotulo: "A cada trimestre" }),
    ]);
    expect(itens).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: tarefaPropria, rotulo: "Avulsa" }),
      expect.objectContaining({ id: encerrada.id, rotulo: "Série encerrada" }),
      expect.objectContaining({ id: legada.id, rotulo: "Todo mês" }),
      expect.objectContaining({ id: emConferencia, rotulo: "Subtarefa", contexto: "Tarefa de contexto" }),
    ]));
    expect(itens.map(({ nome }) => nome)).not.toContain("Cancelada");
    expect(itens.map(({ id }) => id)).not.toContain(concluida.id);
  });

  it("isola contas do mesmo prestador mesmo quando seus itens são do mesmo cliente", async () => {
    const { prestadorId } = await ownerDb.usuario.findUniqueOrThrow({ where: { id: prestador.usuarioId } });
    const colega = await ownerDb.usuario.create({ data: { nome: "Outro prestador da lista", email: "outro.prestador.lista@teste.local", perfil: "ADMIN_EXTERNO", prestadorId } });
    const item = await ownerDb.subtarefa.create({ data: { tarefaId: tarefaDeContexto, titulo: "Item do colega", atribuidoAUsuarioId: colega.id } });
    expect((await listarItensAtribuidosDoExterno(prestador)).map(({ id }) => id)).toEqual([itemDoPrestador]);
    expect((await listarItensAtribuidosDoExterno({ usuarioId: colega.id, perfil: "ADMIN_EXTERNO" })).map(({ id }) => id)).toEqual([item.id]);
    await expect(listarItensAtribuidosDoExterno({ usuarioId: colega.id, perfil: "ADMIN_INTERNO" })).rejects.toThrow("Visão exclusiva do colaborador externo.");
  });
});
