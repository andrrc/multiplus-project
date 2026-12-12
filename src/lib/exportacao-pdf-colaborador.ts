/**
 * Exportação em PDF do colaborador interno (Fase 3): "Minhas tarefas" (abas "Minhas" e "Da equipe"), "Meus projetos" e o projeto
 * dele. O PDF traz exatamente o que a tela dele mostra: as listas passam pelas mesmas funções de seleção (`selecionarMinhas`,
 * `selecionarItensDaEquipe`, `prepararMeusProjetos`) e as consultas rodam com o contexto dele, sob a RLS. Nada da administração
 * entra aqui: sem valor contratado, número da proposta, laudo, e-mail ou telefone. Cada linha é montada campo a campo.
 */
import { formatarDataCadastro } from "@/lib/datas";
import { interpretarBuscaLista } from "@/lib/busca-lista";
import {
  COLUNAS_AGENDA, gerarBufferPdf, indicadorPrazo, LARGURAS_AGENDA, linhasDaAgenda, linhasDoProjeto, NOMES_MESES, STATUS_PROJETO, STATUS_SUBTAREFA, STATUS_TAREFA,
  validarIdParametro, valorUnico, type Linha,
} from "@/lib/exportacao-pdf-tarefas";
import { filtrarAgendaColaborador, interpretarTipoAgenda, OPCOES_TIPO_AGENDA_COLABORADOR } from "@/lib/agenda-itens";
import { intervaloDoMes } from "@/lib/agenda-periodo";
import { codigoProjeto, codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { codigoDoItem, listarItensDaEquipe, selecionarItensDaEquipe, type ItemDaEquipe } from "@/lib/itens-da-equipe";
import { interpretarOrdemMeusProjetos, interpretarSituacaoMeusProjetos, prepararMeusProjetos, tarefaEmAberto } from "@/lib/lista-meus-projetos";
import { interpretarAba, interpretarTipoLista } from "@/lib/minhas-tarefas-lista";
import { selecionarMinhas } from "@/lib/minhas-tarefas-selecao";
import type { ContextoUsuario } from "@/lib/prisma-app";
import { buscarProjetoAtribuido, carregarAgendaColaborador, listarProjetosAtribuidos, listarSubtarefasAtribuidas, listarTarefasAtribuidas } from "@/lib/projetos-tarefas";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { interpretarSituacao, rotulosSituacao } from "@/lib/situacao-prazo";

export type ListagemColaborador = "minhas-tarefas" | "meus-projetos" | "meu-projeto" | "minha-agenda";
export const LISTAGENS_DO_COLABORADOR: readonly string[] = ["minhas-tarefas", "meus-projetos", "meu-projeto", "minha-agenda"];

const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;
const rotuloDe = (id: string, opcoes: ReadonlyArray<{ id: string; nome: string }>, todos: string) =>
  !id ? todos : (opcoes.find((o) => o.id === id)?.nome ?? "Sem correspondência");

/** No documento, o nome real de cada responsável (não "Você": o PDF circula), com "(externo)" para colaborador externo. */
const nomesDosResponsaveis = (item: Pick<ItemDaEquipe, "responsaveis">) =>
  item.responsaveis.length === 0 ? "—" : item.responsaveis.map((r) => (r.externo ? `${r.nome} (externo)` : r.nome)).join(", ");

function textoDaBusca(busca: string) {
  return `Busca: ${busca ? `"${busca}"` : "Nenhuma"}`;
}

function lerBusca(params: URLSearchParams) {
  const bruta = valorUnico(params, "busca");
  if (bruta && bruta.length > 120) throw new Error("O filtro busca é inválido.");
  return interpretarBuscaLista(bruta);
}

const COLUNAS_MINHAS = ["Item", "ID", "Projeto", "Cliente", "Prazo", "Status"];
const LARGURAS_MINHAS = [190, 80, 150, 150, 100, 92];
const COLUNAS_EQUIPE = ["Item", "ID", "Projeto", "Cliente", "Responsável", "Prazo", "Status"];
const LARGURAS_EQUIPE = [150, 70, 120, 120, 120, 100, 82];

async function exportarMinhasTarefas(ctx: ContextoUsuario, params: URLSearchParams) {
  const aba = interpretarAba(valorUnico(params, "aba"));
  const busca = lerBusca(params);
  const clienteId = validarIdParametro(params, "cliente") ?? "";
  const projetoId = validarIdParametro(params, "projeto") ?? "";
  const tipo = interpretarTipoLista(valorUnico(params, "tipo"));
  const situacao = interpretarSituacao(valorUnico(params, "situacao"));
  const mostrarConcluidas = valorUnico(params, "todos") === "1";
  const limites = await buscarLimitesSemaforo(ctx);
  const rotuloSituacao = situacao === "todos" ? undefined : rotulosSituacao(limites.diasAmareloAte).find(([valor]) => valor === situacao)?.[1];
  const rotuloTipo = tipo === "tarefas" ? "Só tarefas" : tipo === "subtarefas" ? "Só subtarefas" : "Tarefas e subtarefas";

  if (aba === "equipe") {
    const responsavel = valorUnico(params, "responsavel");
    const todos = await listarItensDaEquipe(ctx);
    const selecao = selecionarItensDaEquipe(todos, { busca, clienteId, projetoId, tipo, responsavel, situacao, mostrarConcluidas }, limites.diasAmareloAte);
    const nomeResponsavel = !responsavel ? "Todos"
      : responsavel === "sem" ? "Sem responsável"
        : (selecao.responsaveis.find((r) => r.valor === responsavel)?.nome ?? "Sem correspondência");
    const resumo = [
      "Aba: Da equipe",
      `Cliente: ${rotuloDe(clienteId, selecao.clientes.map((c) => ({ id: c.id, nome: c.razaoSocial })), "Todos")}`,
      `Projeto: ${rotuloDe(projetoId, selecao.projetos, "Todos")}`,
      `Responsável: ${nomeResponsavel}`,
      `Itens: ${rotuloTipo}`,
      `Situação: ${mostrarConcluidas ? "Todas" : "Pendentes"}`,
      ...(rotuloSituacao ? [`Situação do prazo: ${rotuloSituacao}`] : []),
      textoDaBusca(busca),
    ].join("  ·  ");
    const linhas: Linha[] = selecao.visiveis.map(({ item }) => [
      { texto: item.titulo, negrito: true, ...(item.tarefaNome ? { detalhe: `em ${item.tarefaNome}` } : {}) },
      { texto: codigoDoItem(item), centralizada: true, algarismos: true },
      { texto: item.projeto.nome },
      { texto: item.cliente.razaoSocial },
      { texto: nomesDosResponsaveis(item) },
      indicadorPrazo(item.prazo, item.status, limites, item.emConferenciaDesde),
      { texto: (item.tipo === "tarefa" ? STATUS_TAREFA : STATUS_SUBTAREFA)[item.status] ?? item.status },
    ]);
    return gerarBufferPdf("Minhas tarefas · Da equipe", plural(linhas.length, "item", "itens"), resumo, COLUNAS_EQUIPE, LARGURAS_EQUIPE, linhas);
  }

  const [tarefas, subtarefas] = await Promise.all([listarTarefasAtribuidas(ctx), listarSubtarefasAtribuidas(ctx)]);
  const soAguardando = valorUnico(params, "aguardando") === "1";
  const selecao = selecionarMinhas(tarefas, subtarefas, { busca, clienteId, projetoId, tipo, situacao, soAguardando, mostrarConcluidas }, limites.diasAmareloAte);
  const resumo = [
    "Aba: Minhas",
    `Cliente: ${rotuloDe(clienteId, selecao.clientes.map((c) => ({ id: c.id, nome: c.razaoSocial })), "Todos")}`,
    `Projeto: ${rotuloDe(projetoId, selecao.projetos, "Todos")}`,
    `Itens: ${rotuloTipo}`,
    `Situação: ${mostrarConcluidas ? "Todas" : "Pendentes"}`,
    ...(soAguardando ? ["Só aguardando outras pessoas"] : []),
    ...(rotuloSituacao ? [`Situação do prazo: ${rotuloSituacao}`] : []),
    textoDaBusca(busca),
  ].join("  ·  ");
  const linhas: Linha[] = selecao.visiveis.map(({ item }) => item.tipo === "tarefa"
    ? [
      { texto: item.tarefa.nome, negrito: true },
      { texto: codigoTarefa(item.tarefa.projeto.cliente.numeroIdentificacao, item.tarefa.projeto.numeroLocal, item.tarefa.numeroLocal), centralizada: true, algarismos: true },
      { texto: item.tarefa.projeto.nome },
      { texto: item.tarefa.projeto.cliente.razaoSocial },
      indicadorPrazo(item.tarefa.prazo, item.tarefa.status, limites, item.tarefa.emConferenciaDesde),
      { texto: STATUS_TAREFA[item.tarefa.status] ?? item.tarefa.status },
    ]
    : [
      { texto: item.subtarefa.titulo, negrito: true, detalhe: `em ${item.subtarefa.tarefa.nome}` },
      { texto: codigoSubtarefa(item.subtarefa.tarefa.projeto.cliente.numeroIdentificacao, item.subtarefa.tarefa.projeto.numeroLocal, item.subtarefa.tarefa.numeroLocal, item.subtarefa.numeroLocal), centralizada: true, algarismos: true },
      { texto: item.subtarefa.tarefa.projeto.nome },
      { texto: item.subtarefa.tarefa.projeto.cliente.razaoSocial },
      indicadorPrazo(item.subtarefa.prazo, item.subtarefa.status, limites, item.subtarefa.emConferenciaDesde),
      { texto: STATUS_SUBTAREFA[item.subtarefa.status] ?? item.subtarefa.status },
    ]);
  return gerarBufferPdf("Minhas tarefas", plural(linhas.length, "item", "itens"), resumo, COLUNAS_MINHAS, LARGURAS_MINHAS, linhas);
}

const COLUNAS_MEUS_PROJETOS = ["Projeto", "Cliente", "ID", "Progresso", "Prazo", "Status", "Minhas pendências", "Abertas na equipe"];
const LARGURAS_MEUS_PROJETOS = [150, 120, 66, 60, 110, 90, 84, 82];

async function exportarMeusProjetos(ctx: ContextoUsuario, params: URLSearchParams) {
  const busca = lerBusca(params);
  const clienteId = validarIdParametro(params, "cliente") ?? "";
  const situacao = interpretarSituacaoMeusProjetos(valorUnico(params, "situacao"));
  const ordem = interpretarOrdemMeusProjetos(valorUnico(params, "ordem"));
  const [projetos, limites] = await Promise.all([listarProjetosAtribuidos(ctx), buscarLimitesSemaforo(ctx)]);
  const { visiveis } = prepararMeusProjetos(projetos, { busca, clienteId, situacao, ordem });
  const clientes = [...new Map(projetos.map((p) => [p.clienteId, p.cliente.razaoSocial])).entries()].map(([id, nome]) => ({ id, nome }));
  const rotuloAba = { ativos: "Ativos", pendencias: "Com pendências minhas", atraso: "Com atraso", concluidos: "Concluídos", todos: "Todos" }[situacao];
  const resumo = [`Aba: ${rotuloAba}`, `Cliente: ${rotuloDe(clienteId, clientes, "Todos")}`, textoDaBusca(busca)].join("  ·  ");
  const linhas: Linha[] = visiveis.map((p) => {
    const conclusao = calcularPercentualConclusao(p.tarefas);
    return [
      { texto: p.nome, negrito: true },
      { texto: p.cliente.razaoSocial },
      { texto: codigoProjeto(p.cliente.numeroIdentificacao, p.numeroLocal), centralizada: true, algarismos: true },
      { texto: conclusao.total === 0 ? "—" : `${conclusao.concluidas}/${conclusao.total}`, centralizada: true, algarismos: conclusao.total > 0 },
      indicadorPrazo(p.dataPrevistaConclusao, p.status, limites),
      { texto: STATUS_PROJETO[p.status] ?? p.status },
      { texto: String(p.minhasPendencias), centralizada: true, algarismos: true },
      { texto: String(p.tarefas.filter(tarefaEmAberto).length), centralizada: true, algarismos: true },
    ];
  });
  return gerarBufferPdf("Meus projetos", plural(linhas.length, "projeto", "projetos"), resumo, COLUNAS_MEUS_PROJETOS, LARGURAS_MEUS_PROJETOS, linhas);
}

const COLUNAS_MEU_PROJETO = ["Tarefa", "ID", "Responsável", "Subtarefas", "Prazo", "Status"];
const LARGURAS_MEU_PROJETO = [210, 100, 140, 66, 126, 120];

/** Um projeto do colaborador: resumo e tarefas ativas, sem o número da proposta nem valor. Id de fora do escopo dá o mesmo erro de id inexistente. */
async function exportarMeuProjeto(ctx: ContextoUsuario, params: URLSearchParams) {
  const id = validarIdParametro(params, "id");
  if (!id) throw new Error("O filtro id é obrigatório.");
  const [projeto, limites] = await Promise.all([buscarProjetoAtribuido(ctx, id), buscarLimitesSemaforo(ctx)]);
  if (!projeto) throw new Error("O filtro id não corresponde a um projeto ativo.");
  const itens = (await listarItensDaEquipe(ctx)).filter((item) => item.projeto.id === id);
  const conclusao = calcularPercentualConclusao(projeto.tarefas);
  const resumo = [
    `Cliente: ${projeto.cliente.razaoSocial}`,
    `ID: ${codigoProjeto(projeto.cliente.numeroIdentificacao, projeto.numeroLocal)}`,
    `Status: ${STATUS_PROJETO[projeto.status] ?? projeto.status}`,
    `Previsão de conclusão: ${projeto.dataPrevistaConclusao ? formatarDataCadastro(projeto.dataPrevistaConclusao) : "sem previsão"}`,
    `Tarefas concluídas: ${conclusao.total === 0 ? "—" : `${conclusao.concluidas}/${conclusao.total}`}`,
  ].join("  ·  ");
  const tarefas = itens.filter((item) => item.tipo === "tarefa").map((tarefa) => ({
    nome: tarefa.titulo,
    numeroLocal: tarefa.numeroLocal,
    prazo: tarefa.prazo,
    status: tarefa.status,
    emConferenciaDesde: tarefa.emConferenciaDesde,
    responsavel: tarefa.responsaveis.length ? { nome: nomesDosResponsaveis(tarefa) } : null,
    subtarefas: itens.filter((item) => item.tipo === "subtarefa" && item.tarefaId === tarefa.id).map((sub) => ({ status: sub.status })),
  }));
  const linhas = linhasDoProjeto({ numeroLocal: projeto.numeroLocal, cliente: { numeroIdentificacao: projeto.cliente.numeroIdentificacao }, tarefas }, limites);
  return gerarBufferPdf(projeto.nome, plural(linhas.length, "tarefa", "tarefas"), resumo, COLUNAS_MEU_PROJETO, LARGURAS_MEU_PROJETO, linhas);
}

/**
 * Agenda do colaborador interno: o mês e os filtros da tela (cliente, responsável e tipo), com a mesma consulta e a mesma
 * seleção (`carregarAgendaColaborador` e `filtrarAgendaColaborador`), então o documento é a lista que ele vê.
 */
async function exportarMinhaAgenda(ctx: ContextoUsuario, params: URLSearchParams) {
  const clienteId = validarIdParametro(params, "cliente") ?? "";
  const responsavel = valorUnico(params, "responsavel") ?? "";
  if (responsavel && !/^(sem|usuario:[\w-]{1,64}|pessoa:[\w-]{1,64})$/.test(responsavel)) throw new Error("O filtro responsavel é inválido.");
  const mes = valorUnico(params, "mes");
  if (mes && !/^\d{4}-\d{2}$/.test(mes)) throw new Error("O filtro mes é inválido.");
  const tipo = interpretarTipoAgenda(valorUnico(params, "tipo"));
  const periodo = intervaloDoMes(mes);
  const [agenda, limites] = await Promise.all([carregarAgendaColaborador(ctx, periodo.inicio, periodo.fim), buscarLimitesSemaforo(ctx)]);
  const itens = filtrarAgendaColaborador(agenda.itens, { clienteId, responsavel, tipo });
  const resumo = [
    `Mês: ${NOMES_MESES[periodo.atual.mes]} de ${periodo.atual.ano}`,
    `Cliente: ${rotuloDe(clienteId, agenda.clientes.map((c) => ({ id: c.id, nome: c.razaoSocial })), "Todos")}`,
    `Responsável: ${!responsavel ? "Todos" : responsavel === "sem" ? "Sem responsável" : rotuloDe(responsavel, agenda.responsaveis.map((r) => ({ id: r.valor, nome: r.nome.replace(/ \(você\)$/, "") })), "Todos")}`,
    `Tipo: ${OPCOES_TIPO_AGENDA_COLABORADOR.find(([valor]) => valor === tipo)?.[1] ?? "Todos"}`,
  ].join("  ·  ");
  const linhas = linhasDaAgenda(itens, limites);
  return gerarBufferPdf("Agenda", plural(linhas.length, "item", "itens"), resumo, COLUNAS_AGENDA, LARGURAS_AGENDA, linhas);
}

export async function gerarExportacaoColaboradorPdf(ctx: ContextoUsuario, params: URLSearchParams, listagem: ListagemColaborador) {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Exportação disponível somente para o colaborador interno.");
  if (listagem === "minhas-tarefas") return exportarMinhasTarefas(ctx, params);
  if (listagem === "meus-projetos") return exportarMeusProjetos(ctx, params);
  if (listagem === "minha-agenda") return exportarMinhaAgenda(ctx, params);
  return exportarMeuProjeto(ctx, params);
}
