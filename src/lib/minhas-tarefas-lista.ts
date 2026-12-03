/**
 * Regras da lista "Minhas tarefas" do colaborador interno (protótipo colaborador-interno/02-minhas-tarefas): tarefas e
 * subtarefas juntas, o filtro de tipo e a ação direta na linha. É lógica de tela, sem acesso a banco.
 */
import { subtarefaAberta } from "@/lib/situacao-subtarefa";
export type TipoLista = "todos" | "tarefas" | "subtarefas";

export const ROTULOS_TIPO_LISTA: Array<[TipoLista, string]> = [
  ["todos", "Tarefas e subtarefas"],
  ["tarefas", "Só tarefas"],
  ["subtarefas", "Só subtarefas"],
];

/** Rótulos de status nas listas de Minhas tarefas (aba "Minhas" e aba "Da equipe"). */
export const ROTULOS_STATUS_LISTA: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento", VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada", PROTOCOLADO: "Protocolado", SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão", COM_EXIGENCIA_A_CUMPRIR: "Com exigência", CONCLUIDO: "Concluída", CANCELADO: "Cancelada" };

/** Abas de Minhas tarefas: o que é dele ("minhas") e o que está aberto nos projetos dele, de todos ("equipe"). */
export type AbaMinhasTarefas = "minhas" | "equipe";

/** Lê o parâmetro `aba` da URL; valor repetido, vazio ou desconhecido equivale a "minhas". */
export function interpretarAba(valor?: string | string[]): AbaMinhasTarefas {
  return valor === "equipe" ? "equipe" : "minhas";
}

/** Lê o parâmetro `tipo` da URL; valor repetido, vazio ou desconhecido equivale a "todos". */
export function interpretarTipoLista(valor?: string | string[]): TipoLista {
  return valor === "tarefas" || valor === "subtarefas" ? valor : "todos";
}

export function tipoNaLista(tipo: "tarefa" | "subtarefa", filtro: TipoLista): boolean {
  return filtro === "todos" || (filtro === "tarefas" ? tipo === "tarefa" : tipo === "subtarefa");
}

/**
 * O que a linha oferece ao colaborador, só para itens dele que estão abertos e sem pedido de conclusão pendente:
 * "concluir" envia o pedido para a administração confirmar (ele não conclui direto); se o item exige comprovante, o
 * caminho é a página do item, onde os arquivos são enviados ("comprovante"). Itens de outras pessoas não têm ação.
 */
export type AcaoDaLinha = "concluir" | "comprovante" | null;

export function acaoDaLinha(item: { tipo: "tarefa" | "subtarefa"; meu: boolean; status: string; ativo: boolean; comprovanteExigido: boolean; pedidoPendente: boolean }): AcaoDaLinha {
  if (!item.meu || !item.ativo || item.pedidoPendente) return null;
  const aberto = item.tipo === "tarefa" ? item.status !== "CONCLUIDO" && item.status !== "CANCELADO" : subtarefaAberta(item.status);
  if (!aberto) return null;
  return item.comprovanteExigido ? "comprovante" : "concluir";
}
