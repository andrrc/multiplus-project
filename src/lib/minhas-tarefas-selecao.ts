/**
 * Seleção da lista "Minhas" de Minhas tarefas (colaborador interno): busca, cliente, projeto, tipo, "aguardando outras pessoas" e
 * situação do prazo, sobre as tarefas e subtarefas que a consulta já entregou a ele. É lógica pura, sem banco: a tela e o PDF
 * chamam esta mesma função, então a exportação traz exatamente a lista que a tela mostra.
 */
import { correspondeABusca } from "@/lib/busca-lista";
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

/** Item com pedido de conclusão pendente: já está com quem confirma, então vai para o fim dos abertos. */
export function aguardaConfirmacao(item: ItemMinha): boolean {
  return item.tipo === "tarefa" ? item.tarefa.solicitacoesConclusao.length > 0 : item.subtarefa.pedidoPendente;
}

export function selecionarMinhas(tarefas: readonly TarefaMinha[], subtarefas: readonly SubtarefaMinha[], parametros: ParametrosMinhas, diasAmareloAte: number) {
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

  // "Aguardando outras pessoas" é um filtro à parte da situação do prazo e vale só para tarefas: o botão conta as da seleção atual.
  const totalAguardando = tarefasDaSelecao.filter((tarefa) => tarefa.aguardandoOutras).length;
  const tarefasDaLista = soAguardando ? tarefasDaSelecao.filter((tarefa) => tarefa.aguardandoOutras) : tarefasDaSelecao;
  const subtarefasDaLista = soAguardando ? [] : subtarefasDaSelecao;
  const contagemTipo = { todos: tarefasDaLista.length + subtarefasDaLista.length, tarefas: tarefasDaLista.length, subtarefas: subtarefasDaLista.length };

  // Cada item recebe sua situação de prazo; as contagens dos botões usam a lista antes desse filtro, já no tipo escolhido.
  const todos: ItemMinha[] = [
    ...tarefasDaLista.map((tarefa): ItemMinha => ({ tipo: "tarefa", tarefa, prazo: tarefa.prazo })),
    ...subtarefasDaLista.map((subtarefa): ItemMinha => ({ tipo: "subtarefa", subtarefa, prazo: subtarefa.prazo })),
  ];
  const itens = todos
    .filter((item) => tipoNaLista(item.tipo, tipo))
    .map((item) => {
      const origem = item.tipo === "tarefa" ? item.tarefa : item.subtarefa;
      return { item, situacao: situacaoDoItem({ prazo: item.prazo, status: origem.status, ativo: true, emConferenciaDesde: origem.emConferenciaDesde }, diasAmareloAte) as Situacao };
    })
    .filter(({ situacao: situacaoAtual }) => mostrarConcluidas || situacaoAtual !== "fechado")
    // Prazo mais próximo primeiro, sem prazo no fim; a ordenação é estável, então tarefa e subtarefa de mesmo prazo mantêm a ordem.
    .sort((a, b) => (a.item.prazo?.getTime() ?? Infinity) - (b.item.prazo?.getTime() ?? Infinity));
  const contagens = contarSituacoes(itens.map((item) => item.situacao));
  // Como no protótipo: primeiro o que depende dele, depois o que espera confirmação e, no fim, concluídos e cancelados;
  // dentro de cada grupo, a ordem de prazo.
  const grupo = ({ item, situacao: s }: (typeof itens)[number]) => (s === "fechado" ? 2 : aguardaConfirmacao(item) ? 1 : 0);
  const visiveis = (situacao === "todos" ? itens : itens.filter((item) => item.situacao === situacao))
    .sort((a, b) => grupo(a) - grupo(b));

  return { clientes, projetos, totalAguardando, contagemTipo, contagens, visiveis };
}
