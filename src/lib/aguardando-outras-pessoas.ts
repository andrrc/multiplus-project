/**
 * Motivo da espera e dependências entre tarefas e subtarefas do colaborador interno.
 */
import { subtarefaAberta } from "@/lib/situacao-subtarefa";
import { tarefaEmAberto } from "@/lib/lista-meus-projetos";

export type MotivoDaEspera = "conferir" | "confirmacao" | "cliente" | "orgao" | "responsavel";

export function motivoDaEspera(item: {
  tipo: "tarefa" | "subtarefa";
  status: string;
  ativo: boolean;
  pedidoId?: string;
  podeConferir?: boolean;
  comOutraPessoa?: boolean;
}): MotivoDaEspera | undefined {
  if (!item.ativo || (item.tipo === "tarefa" ? !tarefaEmAberto(item) : !subtarefaAberta(item.status))) return;
  if (item.pedidoId) return item.podeConferir ? "conferir" : "confirmacao";
  if (item.tipo === "subtarefa") return item.comOutraPessoa ? "responsavel" : undefined;
  if (item.status === "AGUARDANDO_DOCUMENTO_CLIENTE") return "cliente";
  if (item.status === "SOB_ANALISE_ORGAO_AMBIENTAL") return "orgao";
}

type ItemComPedido = { id: string; ativo: boolean; status: string; solicitacoesConclusao: readonly { id: string }[] };
type TarefaComDependencias = ItemComPedido & {
  subtarefas: readonly (ItemComPedido & { minha: boolean; atribuidoAId: string | null; atribuidoAUsuarioId: string | null })[];
};

/** As entradas já foram limitadas aos itens em que o interno participa e ao que a RLS permite ler. */
export function mapearEsperasDoInterno(tarefas: readonly TarefaComDependencias[], pedidosQueEuConfiro: ReadonlySet<string>) {
  const porItem = new Map<string, MotivoDaEspera>();
  const dependencias = new Set<string>();
  const dependenciasEmSubtarefaAlheia = new Set<string>();
  for (const tarefa of tarefas) {
    if (!tarefaEmAberto(tarefa)) continue;
    const pedido = tarefa.solicitacoesConclusao[0];
    const motivo = motivoDaEspera({ ...tarefa, tipo: "tarefa", pedidoId: pedido?.id, podeConferir: pedido && pedidosQueEuConfiro.has(pedido.id) });
    if (motivo) porItem.set(`tarefa:${tarefa.id}`, motivo);
    for (const sub of tarefa.subtarefas) {
      const pedidoDaSubtarefa = sub.solicitacoesConclusao[0];
      const comOutraPessoa = !sub.minha && (sub.atribuidoAId !== null || sub.atribuidoAUsuarioId !== null);
      const motivoDaSubtarefa = motivoDaEspera({
        ...sub, tipo: "subtarefa", comOutraPessoa, pedidoId: pedidoDaSubtarefa?.id,
        podeConferir: pedidoDaSubtarefa && pedidosQueEuConfiro.has(pedidoDaSubtarefa.id),
      });
      if (!motivoDaSubtarefa) continue;
      porItem.set(`subtarefa:${sub.id}`, motivoDaSubtarefa);
      dependencias.add(tarefa.id);
      if (!sub.minha && motivoDaSubtarefa !== "conferir") dependenciasEmSubtarefaAlheia.add(tarefa.id);
    }
  }
  return { porItem, dependencias, dependenciasEmSubtarefaAlheia, pedidosQueEuConfiro };
}

export type EsperasDoInterno = ReturnType<typeof mapearEsperasDoInterno>;

export const rotulosDaEspera: Record<MotivoDaEspera, string> = {
  conferir: "Para conferir", confirmacao: "Aguardando confirmação", cliente: "Aguardando documento do cliente",
  orgao: "Sob análise do órgão", responsavel: "Aguardando outras pessoas",
};

export function estaEmEspera(motivo: MotivoDaEspera | undefined) {
  return motivo !== undefined && motivo !== "conferir";
}

export function ordemDaEspera(situacao: string, motivo: MotivoDaEspera | undefined) {
  return situacao === "fechado" ? 2 : estaEmEspera(motivo) ? 1 : 0;
}
