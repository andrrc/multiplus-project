/**
 * Agenda do colaborador interno e restrição de dados do colaborador externo (análise de 13/11/2026,
 * docs/analises/restricao-externo-e-agenda-interno.md). Roda contra o Postgres de verdade, pela role RLS-restrita.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { atualizarStatusTarefa, atualizarTarefa, carregarAgendaColaborador, concluirTarefa, criarTarefa, listarItensAgenda, listarItensAgendaColaborador } from "@/lib/projetos-tarefas";
import { criarTarefaDoInterno, editarTarefaDoInterno } from "@/lib/escrita-do-interno";
import { comContextoDeUsuario } from "@/lib/prisma-app";
import { buscarClienteContextual, listarClientesContextuais } from "@/lib/clientes";
import { distinguirEventosHomonimos, filtrarAgendaColaborador, listarAtrasadosAnteriores } from "@/lib/agenda-itens";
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

describe("horário e histórico das visitas", () => {
  const prazo = data("2030-04-08");
  const periodo = [data("2030-04-01"), new Date("2030-04-30T23:59:59Z")] as const;

  it("permite criar, alterar e limpar o horário, mantém o histórico ao fechar e limpa o agendamento ao reabrir", async () => {
    const visita = await criarTarefaDoInterno(ctxInterno(), {
      projetoId: projetoDoInterno.id, nome: "Visita à meia-noite", prazo, status: "VISITA_REUNIAO_AGENDADA", horaVisitaMinutos: 0,
    });
    expect(visita).toMatchObject({ visitaAgendada: true, horaVisitaMinutos: 0 });
    const dados = { nome: visita.nome, prazo };
    await editarTarefaDoInterno(ctxInterno(), visita.id, { ...dados, horaVisitaMinutos: null });
    expect(await ownerDb.tarefa.findUniqueOrThrow({ where: { id: visita.id } })).toMatchObject({ visitaAgendada: true, horaVisitaMinutos: null });
    await editarTarefaDoInterno(ctxInterno(), visita.id, { ...dados, horaVisitaMinutos: 840 });
    await atualizarStatusTarefa(ctxAdmin(), visita.id, "CANCELADO");
    const encerrada = filtrarAgendaColaborador(await listarItensAgendaColaborador(ctxInterno(), ...periodo), { tipo: "visitas" }).find((i) => i.id === visita.id);
    expect(encerrada).toMatchObject({ status: "CANCELADO", visita: true, horaVisitaMinutos: 840 });
    await atualizarStatusTarefa(ctxAdmin(), visita.id, "EM_ANDAMENTO");
    expect(await ownerDb.tarefa.findUniqueOrThrow({ where: { id: visita.id } })).toMatchObject({ visitaAgendada: false, horaVisitaMinutos: null });
    const historico = await ownerDb.historicoItem.findMany({ where: { tarefaId: visita.id, evento: "EDITADO" }, orderBy: { criadoEm: "asc" } });
    expect(historico.map(({ autorId, antes, depois }) => [autorId, antes, depois])).toEqual([
      [interno.id, "Agendamento: visita ou reunião sem horário", "Horário da visita ou reunião: 00:00"],
      [interno.id, "Horário da visita ou reunião: 00:00", "Agendamento: visita ou reunião sem horário"],
      [interno.id, "Agendamento: visita ou reunião sem horário", "Horário da visita ou reunião: 14:00"],
      [admin.id, "Horário da visita ou reunião: 14:00", "Agendamento: sem visita ou reunião"],
    ]);
  });

  it("autoriza a administração, mantém a ordenação por hora e deixa as próximas ocorrências sem hora", async () => {
    const base = { projetoId: projetoDoInterno.id, prazo, status: "VISITA_REUNIAO_AGENDADA" as const };
    const visita = await criarTarefa(ctxAdmin(), { ...base, nome: "A visita recorrente", periodicidade: "MENSAL", horaVisitaMinutos: 840 });
    const meiaNoite = await criarTarefa(ctxAdmin(), { ...base, nome: "Z visita pontual" });
    await atualizarTarefa(ctxAdmin(), meiaNoite.id, { nome: meiaNoite.nome, prazo, horaVisitaMinutos: 0 });
    const semHora = await criarTarefa(ctxAdmin(), { ...base, nome: "B visita sem horário" });
    const doDia = filtrarAgendaColaborador(await listarItensAgendaColaborador(ctxInterno(), ...periodo), { tipo: "visitas" });
    expect(doDia.map(({ id }) => id)).toEqual([meiaNoite.id, visita.id, semHora.id]);
    const maio = [data("2030-05-01"), new Date("2030-05-31T23:59:59Z")] as const;
    const projeção = (await listarItensAgendaColaborador(ctxInterno(), ...maio)).find((i) => i.nome === visita.nome);
    expect(projeção).toMatchObject({ projetada: true, prazo: data("2030-05-08") });
    expect(projeção?.horaVisitaMinutos).toBeUndefined();
    const { tarefa, proxima } = await concluirTarefa(ctxAdmin(), visita.id);
    expect(tarefa).toMatchObject({ status: "CONCLUIDO", visitaAgendada: true, horaVisitaMinutos: 840 });
    expect(proxima).toMatchObject({ status: "A_INICIAR", visitaAgendada: false, horaVisitaMinutos: null });
    const semHoraConcluida = await concluirTarefa(ctxAdmin(), semHora.id);
    expect(semHoraConcluida.tarefa).toMatchObject({ status: "CONCLUIDO", visitaAgendada: true, horaVisitaMinutos: null });
  });

  it("restringe a edição no banco ao interno do projeto, em visita avulsa sem pedido pendente", async () => {
    const base = { projetoId: projetoDoInterno.id, prazo, status: "VISITA_REUNIAO_AGENDADA" as const };
    const avulsa = await criarTarefa(ctxAdmin(), { ...base, nome: "Visita protegida", horaVisitaMinutos: 840 });
    const serie = await criarTarefa(ctxAdmin(), { ...base, nome: "Visita protegida em série", periodicidade: "MENSAL" });
    await ownerDb.atribuicao.create({ data: { usuarioId: colega.id, entidadeTipo: "TAREFA", entidadeId: avulsa.id } });
    const definirHora = (ctx: Parameters<typeof comContextoDeUsuario>[0], id: string, hora: number) =>
      comContextoDeUsuario(ctx, (tx) => tx.$executeRaw`SELECT definir_hora_visita_pelo_interno(${id}, ${hora}::integer)`);
    await expect(definirHora({ usuarioId: colega.id, perfil: "ADMIN_INTERNO" }, avulsa.id, 60)).rejects.toThrow("Sem permissão");
    await expect(definirHora(ctxExterno(), avulsa.id, 60)).rejects.toThrow("Sem permissão");
    await expect(definirHora(ctxInterno(), serie.id, 60)).rejects.toThrow("O horário de tarefa recorrente");
    await expect(definirHora(ctxInterno(), avulsa.id, 1440)).rejects.toThrow("entre 00:00 e 23:59");
    await expect(ownerDb.tarefa.update({ where: { id: avulsa.id }, data: { horaVisitaMinutos: -1 } })).rejects.toThrow("tarefas_hora_visita_valida");
    await ownerDb.solicitacaoConclusao.create({
      data: { tarefaId: avulsa.id, solicitadoPorId: colega.id, solicitadoPorNome: "Colega agenda", statusAnterior: "VISITA_REUNIAO_AGENDADA" },
    });
    await expect(editarTarefaDoInterno(ctxInterno(), avulsa.id, { nome: "Nome que não deve gravar", prazo, horaVisitaMinutos: null })).rejects.toThrow("pedido de conclusão aguardando");
    expect(await ownerDb.tarefa.findUniqueOrThrow({ where: { id: avulsa.id } })).toMatchObject({ nome: avulsa.nome, horaVisitaMinutos: 840 });
  });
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

  it("mostra marcos e subtarefas visíveis, inclusive com acesso parcial, e aplica os filtros e o recorte de atrasadas", async () => {
    const parcial = await ownerDb.usuario.create({ data: { nome: "Parcial agenda", email: "parcial.agenda@teste.local", perfil: "ADMIN_INTERNO" } });
    const projeto = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Marco anterior", dataPrevistaConclusao: data("2029-11-05") } });
    const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa-mãe", status: "CONCLUIDO" } });
    const sub = await ownerDb.subtarefa.create({ data: { tarefaId: tarefa.id, titulo: "Prazo próprio", prazo: data("2030-01-07"), atribuidoAUsuarioId: parcial.id } });
    const anterior = await ownerDb.subtarefa.create({ data: { tarefaId: tarefa.id, titulo: "Subtarefa anterior", prazo: data("2029-12-05"), atribuidoAUsuarioId: parcial.id } });
    const deOutro = await ownerDb.subtarefa.create({ data: { tarefaId: tarefa.id, titulo: "Subtarefa alheia", prazo: data("2030-01-08"), atribuidoAUsuarioId: colega.id } });
    const marcoDoMes = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Marco deste mês", dataPrevistaConclusao: data("2030-01-09") } });
    await ownerDb.atribuicao.createMany({ data: [projeto, marcoDoMes].map((p) => ({ entidadeId: p.id, entidadeTipo: "PROJETO", usuarioId: interno.id })) });
    const ctxParcial = { usuarioId: parcial.id, perfil: "ADMIN_INTERNO" as const };
    const agenda = await carregarAgendaColaborador(ctxParcial, inicio, fim);
    expect(agenda.itens).toMatchObject([{ id: sub.id, tipo: "subtarefa", tarefaId: tarefa.id, tarefaNome: tarefa.nome, responsaveis: [{ nome: parcial.nome, voce: true }] }]);
    expect(agenda.responsaveis).toContainEqual({ valor: `usuario:${parcial.id}`, nome: "Parcial agenda (você)" });
    expect(agenda.itens.map((i) => i.id)).not.toContain(deOutro.id);
    const anteriores = listarAtrasadosAnteriores(agenda.anteriores, inicio, data("2030-01-15"));
    expect(anteriores.map((i) => i.id)).toEqual([projeto.id, anterior.id]);
    expect(filtrarAgendaColaborador(anteriores, { tipo: "meus" }).map((i) => i.id)).toEqual([anterior.id]);
    expect(filtrarAgendaColaborador(anteriores, { tipo: "todos", responsavel: "sem" })).toEqual([]);
    expect(listarAtrasadosAnteriores(agenda.anteriores, inicio, data("2029-12-05")).map((i) => i.id)).toEqual([projeto.id]);
    const integral = await listarItensAgendaColaborador(ctxInterno(), inicio, fim);
    expect(integral).toContainEqual(expect.objectContaining({ id: marcoDoMes.id, tipo: "projeto" }));
    expect(integral).toContainEqual(expect.objectContaining({ id: deOutro.id, tipo: "subtarefa" }));
    expect(filtrarAgendaColaborador(integral, { tipo: "prazos" }).map((i) => i.id)).toContain(marcoDoMes.id);
    expect(filtrarAgendaColaborador(integral, { tipo: "meus" }).map((i) => i.id)).not.toContain(marcoDoMes.id);
    await ownerDb.projeto.update({ where: { id: projeto.id }, data: { ativo: false } });
    expect((await carregarAgendaColaborador(ctxParcial, inicio, fim)).anteriores).toEqual([]);
  });

  it("distingue tarefas homônimas e mantém uma projeção por série e dia", async () => {
    const ano = data("2031-02-01");
    const ultimoDia = new Date("2031-02-28T23:59:59.999Z");
    const base = { projetoId: projetoDoInterno.id, nome: "Vistoria igual", responsavelUsuarioId: interno.id };
    const [raiz, outraSerie] = await Promise.all([1, 2].map(() => ownerDb.tarefa.create({ data: { ...base, periodicidade: "MENSAL", prazo: data("2031-01-05") } })));
    const [realDaSerie, outraTarefa] = await Promise.all([
      ownerDb.tarefa.create({ data: { ...base, periodicidade: "MENSAL", serieId: raiz.id, prazo: data("2031-02-05"), prazoOriginal: raiz.prazo } }),
      ownerDb.tarefa.create({ data: { ...base, prazo: data("2031-02-05") } }),
    ]);
    const itens = distinguirEventosHomonimos(await listarItensAgendaColaborador(ctxInterno(), ano, ultimoDia)).filter((i) => i.nome === base.nome);
    expect(itens).toHaveLength(3);
    expect(itens.map((i) => i.id)).toEqual(expect.arrayContaining([realDaSerie.id, outraTarefa.id, expect.stringContaining(outraSerie.id)]));
    expect(itens.filter((i) => i.projetada)).toHaveLength(1);
    expect(new Set(itens.map((i) => i.codigoVisivel)).size).toBe(3);
  });

  it("distingue atribuição de acesso de responsabilidade e preserva a existência de um responsável de nome restrito", async () => {
    const prazo = data("2032-02-08");
    const tarefa = await ownerDb.tarefa.create({
      data: { projetoId: projetoDoInterno.id, nome: "Tarefa atribuída só para leitura", prazo, responsavelUsuarioId: colega.id },
    });
    await ownerDb.atribuicao.create({ data: { entidadeId: tarefa.id, entidadeTipo: "TAREFA", usuarioId: interno.id } });
    const periodo = [data("2032-02-01"), data("2032-02-29")] as const;
    const integral = await carregarAgendaColaborador(ctxInterno(), ...periodo);
    expect(integral.itens.find((i) => i.id === tarefa.id)?.responsaveis).toEqual([
      { valor: `usuario:${colega.id}`, nome: "Colega agenda", voce: false },
    ]);
    expect(filtrarAgendaColaborador(integral.itens, { tipo: "meus" }).map((i) => i.id)).not.toContain(tarefa.id);

    const parcial = await ownerDb.usuario.create({ data: { nome: "Leitor do item", email: "leitor.agenda@teste.local", perfil: "ADMIN_INTERNO" } });
    await ownerDb.subtarefa.create({ data: { tarefaId: tarefa.id, titulo: "Subtarefa que dá acesso à tarefa", atribuidoAUsuarioId: parcial.id } });
    const restrita = await carregarAgendaColaborador({ usuarioId: parcial.id, perfil: "ADMIN_INTERNO" }, ...periodo);
    expect(restrita.itens).toMatchObject([{ id: tarefa.id, responsaveis: [], temResponsavel: true }]);
    expect(restrita.responsaveis.map((i) => i.valor)).toEqual([`usuario:${parcial.id}`]);
    expect(filtrarAgendaColaborador(restrita.itens, { tipo: "todos", responsavel: "sem" })).toEqual([]);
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
