/**
 * Fase 7 (docs/analises/fase7-subtarefa-a-iniciar.md): a subtarefa nasce "A iniciar" e passa a "Em andamento" quando começa.
 * As duas situações contam como aberta: entram nas pendências, no atraso e no cancelamento em cascata.
 * Use estas funções em vez de comparar com EM_ANDAMENTO, para nenhuma regra esquecer a situação nova.
 */
import type { StatusSubtarefa } from "@prisma/client";

export const SITUACOES_ABERTAS_SUBTAREFA = ["A_INICIAR", "EM_ANDAMENTO"] as const satisfies readonly StatusSubtarefa[];

/** Rótulo de cada situação, como as telas, o PDF e o histórico mostram. */
export const ROTULO_SITUACAO_SUBTAREFA: Record<StatusSubtarefa, string> = {
  A_INICIAR: "A iniciar",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDO: "Concluída",
  CANCELADO: "Cancelada",
};

/** Aberta é "A iniciar" ou "Em andamento": ainda há trabalho, prazo e responsável a cobrar. */
export function subtarefaAberta(status: string | null | undefined): boolean {
  return status === "A_INICIAR" || status === "EM_ANDAMENTO";
}

/** O botão "Começar" só aparece para subtarefa ativa, "A iniciar", em tarefa que não está fechada. */
export function podeComecarSubtarefa(subtarefa: { ativo: boolean; status: string }, tarefaFechada: boolean): boolean {
  return subtarefa.ativo && subtarefa.status === "A_INICIAR" && !tarefaFechada;
}
