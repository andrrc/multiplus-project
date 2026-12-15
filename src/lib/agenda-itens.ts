/**
 * Classificação dos itens da agenda para as cores do calendário (protótipo 09-agenda):
 * atrasado em vermelho, próximo do prazo em âmbar, no prazo em verde, visita ou reunião em
 * roxo, próxima ocorrência de tarefa recorrente tracejada e item fechado esmaecido.
 */
import { estaAtrasada } from "@/lib/regras-projetos-tarefas";

export type TipoEventoAgenda = "tarefa" | "subtarefa" | "projeto";
type TipoDoItem = { tipo?: TipoEventoAgenda; status: string; visita?: boolean };

export const ehVisitaDaAgenda = (item: TipoDoItem) => item.visita ?? item.status === "VISITA_REUNIAO_AGENDADA";

export function rotuloDoEvento(item: TipoDoItem) {
  if (ehVisitaDaAgenda(item)) return "Visita ou reunião";
  if (item.tipo === "projeto") return "Prazo do projeto";
  return item.tipo === "subtarefa" ? "Subtarefa" : "Tarefa";
}

type EventoOrdenavel = { id: string; tipo?: TipoEventoAgenda; nome: string; prazo: Date; horaVisitaMinutos?: number | null; projeto: { id: string }; codigo?: string };
const nomesDaAgenda = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
const diaDoEvento = (item: { prazo: Date }) => item.prazo.toISOString().slice(0, 10);

export function ordenarEventosDaAgenda<T extends EventoOrdenavel>(itens: readonly T[]) {
  return [...itens].sort((a, b) => diaDoEvento(a).localeCompare(diaDoEvento(b))
    || (a.horaVisitaMinutos ?? Infinity) - (b.horaVisitaMinutos ?? Infinity)
    || nomesDaAgenda.compare(a.nome, b.nome)
    || a.id.localeCompare(b.id));
}

export function distinguirEventosHomonimos<T extends EventoOrdenavel>(itens: readonly T[]) {
  const chave = (item: T) => JSON.stringify([item.projeto.id, diaDoEvento(item), item.nome]);
  const totais = new Map<string, number>();
  for (const item of itens) totais.set(chave(item), (totais.get(chave(item)) ?? 0) + 1);
  return itens.map((item) => ({ ...item, codigoVisivel: (totais.get(chave(item)) ?? 0) > 1 ? item.codigo : undefined }));
}

/** Tipo da agenda do colaborador interno (protótipo `colaborador-interno/07-agenda`), com o "Só os meus" da especificação. */
export type TipoAgendaColaborador = "todos" | "meus" | "prazos" | "visitas" | "recorrentes";
export const OPCOES_TIPO_AGENDA_COLABORADOR: ReadonlyArray<[TipoAgendaColaborador, string]> = [
  ["todos", "Todos"], ["meus", "Só os meus"], ["prazos", "Prazos"], ["visitas", "Visitas e reuniões"], ["recorrentes", "Recorrentes"],
];

/** Valor desconhecido, ausente ou repetido na URL cai em "Todos". */
export function interpretarTipoAgenda(valor: string | string[] | undefined): TipoAgendaColaborador {
  return OPCOES_TIPO_AGENDA_COLABORADOR.some(([tipo]) => tipo === valor) ? (valor as TipoAgendaColaborador) : "todos";
}

/**
 * Filtros da agenda do colaborador interno sobre os itens que a consulta já entregou a ele (a tela e o PDF usam esta mesma função).
 * Responsável: `usuario:<id>`, `pessoa:<id>` ou `sem`. "Só os meus" são os itens em que ele responde; "Prazos" tira visitas e reuniões;
 * "Recorrentes" são os itens de série, inclusive as próximas ocorrências.
 */
export function filtrarAgendaColaborador<T extends TipoDoItem & { periodicidade: string | null; temResponsavel?: boolean; projeto: { cliente: { id: string } }; responsaveis: ReadonlyArray<{ valor: string; voce: boolean }> }>(
  itens: readonly T[],
  filtros: { clienteId?: string; responsavel?: string; tipo: TipoAgendaColaborador },
): T[] {
  return itens.filter((item) =>
    (!filtros.clienteId || item.projeto.cliente.id === filtros.clienteId)
    && (!filtros.responsavel || (item.tipo !== "projeto" && (filtros.responsavel === "sem" ? !(item.temResponsavel ?? item.responsaveis.length > 0) : item.responsaveis.some((r) => r.valor === filtros.responsavel))))
    && (filtros.tipo === "todos"
      || (filtros.tipo === "meus" && item.responsaveis.some((r) => r.voce))
      || (filtros.tipo === "prazos" && !ehVisitaDaAgenda(item))
      || (filtros.tipo === "visitas" && ehVisitaDaAgenda(item))
      || (filtros.tipo === "recorrentes" && item.periodicidade !== null)));
}

export type ClasseItemAgenda = "atrasado" | "proximo" | "prazo" | "visita" | "futura" | "concluida" | "conferencia";

export function classeDoItemAgenda(
  item: TipoDoItem & { projetada: boolean; emConferenciaDesde?: Date | null },
  diasRestantes: number,
  diasAmareloAte: number,
): ClasseItemAgenda {
  // A ocorrência futura ainda não existe como tarefa, então não tem situação de prazo.
  if (item.projetada) return "futura";
  if (item.status === "CONCLUIDO" || item.status === "CANCELADO") return "concluida";
  // Envio com comprovante aguardando conferência: o prazo não conta, então não é atraso nem "vence em breve".
  if (item.emConferenciaDesde) return "conferencia";
  // Visitas e reuniões têm cor própria, mesmo quando a data já passou.
  if (ehVisitaDaAgenda(item)) return "visita";
  if (diasRestantes < 0) return "atrasado";
  if (diasRestantes <= diasAmareloAte) return "proximo";
  return "prazo";
}

/** Classes de cor de cada situação, pelos tokens da identidade visual. */
export const COR_ITEM_AGENDA: Record<ClasseItemAgenda, string> = {
  atrasado: "bg-critico-cl text-critico",
  proximo: "bg-ambar-cl text-ambar",
  prazo: "bg-verde-cl text-verde-esc",
  visita: "bg-visita-cl text-visita",
  futura: "border border-dashed border-linha-forte bg-branco text-cinza",
  concluida: "bg-papel text-faint line-through",
  conferencia: "bg-azul-cl text-azul-esc",
};

/** Cor da barra lateral do item no painel do dia. */
export const COR_BARRA_AGENDA: Record<ClasseItemAgenda, string> = {
  atrasado: "bg-critico",
  proximo: "bg-ponto-espera",
  prazo: "bg-verde",
  visita: "bg-ponto-visita",
  futura: "bg-linha-forte",
  concluida: "bg-linha-forte",
  conferencia: "bg-azul",
};

export const ROTULO_CLASSE_AGENDA: Record<ClasseItemAgenda, string> = {
  atrasado: "Atrasado",
  proximo: "Vence em breve",
  prazo: "No prazo",
  visita: "Visita ou reunião",
  futura: "Próxima ocorrência recorrente",
  concluida: "Concluído",
  conferencia: "Em conferência",
};

/**
 * Faixa vermelha da agenda (protótipo 09-agenda): quantos itens abertos e vencidos ficaram em meses anteriores ao exibido.
 * Sem ela, o atraso do mês passado some da tela ao navegar para o mês atual. Concluído, cancelado, desativado e sem prazo
 * não entram, nem o item em conferência; o prazo conta atrasado só a partir do dia seguinte, a mesma conta do semáforo.
 */
export function listarAtrasadosAnteriores<T extends { prazo: Date | null; status: string; ativo?: boolean; emConferenciaDesde?: Date | null; projetada?: boolean }>(
  tarefas: readonly T[],
  inicioDoMes: Date,
  agora: Date = new Date(),
) {
  return tarefas.filter((tarefa) =>
    tarefa.ativo !== false
    && !tarefa.projetada
    && tarefa.status !== "CONCLUIDO"
    && tarefa.status !== "CANCELADO"
    && !tarefa.emConferenciaDesde
    && tarefa.prazo !== null
    && tarefa.prazo < inicioDoMes
    && estaAtrasada(tarefa.prazo, false, agora),
  );
}

export function contarAtrasadosAnteriores(tarefas: Parameters<typeof listarAtrasadosAnteriores>[0], inicioDoMes: Date, agora = new Date()) {
  return listarAtrasadosAnteriores(tarefas, inicioDoMes, agora).length;
}
