/**
 * Seleção da lista "Minhas" de Minhas tarefas (colaborador interno): busca, cliente, projeto, tipo, "aguardando outras pessoas" e
 * situação do prazo, sobre as tarefas e subtarefas que a consulta já entregou a ele. É lógica pura, sem banco: a tela e o PDF
 * chamam esta mesma função, então a exportação traz exatamente a lista que a tela mostra.
 */
import { correspondeABusca } from "@/lib/busca-lista";
import { estaEmEspera, ordemDaEspera, type EsperasDoInterno, type MotivoDaEspera } from "@/lib/aguardando-outras-pessoas";
import { codigoSubtarefa } from "@/lib/identificadores-hierarquicos";
import { buscarEOrdenarTarefas, situacaoDoItem } from "@/lib/lista-tarefas";
import type { TipoLista } from "@/lib/minhas-tarefas-lista";
import { tipoNaLista } from "@/lib/minhas-tarefas-lista";
import type { listarSubtarefasAtribuidas, listarTarefasAtribuidas } from "@/lib/projetos-tarefas";
import { contarSituacoes, type FiltroSituacao } from "@/lib/situacao-prazo";

export type TarefaMinha = Awaited<ReturnType<typeof listarTarefasAtribuidas>>[number];
export type SubtarefaMinha = Awaited<ReturnType<typeof listarSubtarefasAtribuidas>>[number];
type Situacao = ReturnType<typeof situacaoDoItem>;

export type ItemMinha =
  | { tipo: "tarefa"; tarefa: TarefaMinha; prazo: Date | null }
  | { tipo: "subtarefa"; subtarefa: SubtarefaMinha; prazo: Date | null };

export type ParametrosMinhas = {
  busca: string;
  clienteId: string;
  projetoId: string;
  tipo: TipoLista;
  situacao: FiltroSituacao;
  soAguardando: boolean;
  /** Concluídas e canceladas só entram com "Mostrar concluídas e canceladas" (`todos=1`), como na aba "Da equipe". */
  mostrarConcluidas?: boolean;
};

export function selecionarMinhas(tarefas: readonly TarefaMinha[], subtarefas: readonly SubtarefaMinha[], parametros: ParametrosMinhas, diasAmareloAte: number, esperas: EsperasDoInterno) {
  const { busca, clienteId, projetoId, tipo, situacao, soAguardando, mostrarConcluidas = false } = parametros;
  const projetosDoColaborador = [...tarefas.map((t) => t.projeto), ...subtarefas.map((s) => s.tarefa.projeto)];
  const clientes = [...new Map(projetosDoColaborador.map((p) => [p.cliente.id, p.cliente.razaoSocial])).entries()]
    .map(([id, razaoSocial]) => ({ id, razaoSocial }))
    .sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"));
  const projetos = [...new Map(projetosDoColaborador.map((p) => [p.id, { id: p.id, nome: p.nome, cliente: { id: p.cliente.id } }])).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const naSelecao = (p: { id: string; cliente: { id: string } }) => (!clienteId || p.cliente.id === clienteId) && (!projetoId || p.id === projetoId);
  const tarefasDaSelecao = buscarEOrdenarTarefas(tarefas.filter((t) => naSelecao(t.projeto)), busca, null);
  const subtarefasDaSelecao = subtarefas.filter((s) => naSelecao(s.tarefa.projeto) && correspondeABusca(busca, [
    s.titulo, s.tarefa.nome, s.tarefa.projeto.nome, s.tarefa.projeto.cliente.razaoSocial,
    codigoSubtarefa(s.tarefa.projeto.cliente.numeroIdentificacao, s.tarefa.projeto.numeroLocal, s.tarefa.numeroLocal, s.numeroLocal),
  ]));

  const todos: ItemMinha[] = [
    ...tarefasDaSelecao.map((tarefa): ItemMinha => ({ tipo: "tarefa", tarefa, prazo: tarefa.prazo })),
    ...subtarefasDaSelecao.map((subtarefa): ItemMinha => ({ tipo: "subtarefa", subtarefa, prazo: subtarefa.prazo })),
  ];
  const linhas = todos
    .map((item) => {
      const origem = item.tipo === "tarefa" ? item.tarefa : item.subtarefa;
      const dependencia = item.tipo === "tarefa" && esperas.dependenciasEmSubtarefaAlheia.has(origem.id);
      const motivo: MotivoDaEspera | undefined = esperas.porItem.get(`${item.tipo}:${origem.id}`) ?? (dependencia ? "responsavel" : undefined);
      return { item, motivo, situacao: situacaoDoItem({ prazo: item.prazo, status: origem.status, ativo: true, emConferenciaDesde: origem.emConferenciaDesde }, diasAmareloAte) as Situacao };
    })
    .filter(({ situacao: atual }) => mostrarConcluidas || atual !== "fechado");
  const bateComPrazo = (linha: (typeof linhas)[number]) => situacao === "todos" || linha.situacao === situacao;
  const totalAguardando = linhas.filter((linha) => tipoNaLista(linha.item.tipo, tipo) && bateComPrazo(linha) && estaEmEspera(linha.motivo)).length;
  const daEspera = soAguardando ? linhas.filter((linha) => estaEmEspera(linha.motivo)) : linhas;
  const contagemTipo = { todos: daEspera.length, tarefas: daEspera.filter(({ item }) => item.tipo === "tarefa").length, subtarefas: daEspera.filter(({ item }) => item.tipo === "subtarefa").length };
  const itens = daEspera.filter(({ item }) => tipoNaLista(item.tipo, tipo));
  const contagens = contarSituacoes(itens.map((item) => item.situacao));
  const visiveis = itens.filter(bateComPrazo).sort((a, b) =>
    ordemDaEspera(a.situacao, a.motivo) - ordemDaEspera(b.situacao, b.motivo)
    || (a.item.prazo?.getTime() ?? Infinity) - (b.item.prazo?.getTime() ?? Infinity));

  return { clientes, projetos, totalAguardando, contagemTipo, contagens, visiveis };
}
