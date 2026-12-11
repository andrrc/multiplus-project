import { calcularDiasRestantes, dataDeHojeEmSaoPaulo } from "@/lib/datas";

/**
 * Itens do painel (tarefas e subtarefas em aberto) e a separação em atrasados e vencimentos dos
 * próximos dias. Fica fora da página para ser testada sem banco.
 */
export type ItemPainel = {
  id: string;
  tipo: "Tarefa" | "Subtarefa";
  titulo: string;
  href: string;
  /** Cliente e projeto, para dar contexto ao item. */
  contexto: string;
  responsavel: string | null;
  prazo: Date | null;
  /** Rótulo do status, já em português. */
  statusRotulo: string;
  visita: boolean;
  /** Envio com comprovante aguardando conferência: o item não conta atraso nem vencimento. */
  emConferenciaDesde?: Date | null;
};

export type ItemPainelComDias = ItemPainel & { dias: number };

/** Atrasados (mais antigos primeiro) e itens que vencem até `ateDias` dias (por data, do mais próximo ao mais distante). */
export function separarItensPainel(itens: ItemPainel[], ateDias: number, agora: Date = new Date()) {
  const comDias: ItemPainelComDias[] = itens
    .filter((item): item is ItemPainel & { prazo: Date } => item.prazo !== null && !item.emConferenciaDesde)
    .map((item) => ({ ...item, dias: calcularDiasRestantes(item.prazo, agora) }));
  const atrasados = comDias.filter((item) => item.dias < 0).sort((a, b) => a.dias - b.dias);
  const proximos = comDias.filter((item) => item.dias >= 0 && item.dias <= ateDias).sort((a, b) => a.dias - b.dias);
  return { atrasados, proximos, semPrazo: itens.filter((item) => item.prazo === null).length };
}

/** Itens em dia entre os abertos: os que não estão atrasados, contando os sem prazo. */
export function percentualEmDia(total: number, atrasados: number) {
  if (total === 0) return null;
  return Math.round(((total - atrasados) / total) * 100);
}

/** Agrupa itens já ordenados pelo dia do prazo, mantendo a ordem. */
export function agruparPorDia<T extends { prazo: Date }>(itens: T[]): Array<{ dia: Date; itens: T[] }> {
  const grupos: Array<{ dia: Date; itens: T[] }> = [];
  for (const item of itens) {
    const chave = item.prazo.toISOString().slice(0, 10);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia.toISOString().slice(0, 10) === chave) ultimo.itens.push(item);
    else grupos.push({ dia: item.prazo, itens: [item] });
  }
  return grupos;
}

const DIA_MS = 24 * 60 * 60 * 1000;

/** Último dia da janela de "Vencem nos próximos N dias", como meia-noite UTC (para mostrar "até dd/mm"). */
export function ultimoDiaDaJanela(dias: number, agora: Date = new Date()) {
  return new Date(dataDeHojeEmSaoPaulo(agora) + dias * DIA_MS);
}

/**
 * Textos da janela de vencimentos dos painéis. A janela é o número do amarelo do semáforo (Configurações), como pede a
 * especificação (§4.3): de hoje até daqui a N dias, inclusive, a mesma regra do filtro "Vencem em até N dias".
 */
export function textosJanelaVencimentos(dias: number) {
  if (dias === 0) return { indicador: "Vencem hoje", cartao: "Vencem hoje", vazio: "Nada vence hoje." };
  if (dias === 1) return { indicador: "Vencem em 1 dia", cartao: "Vencem até amanhã", vazio: "Nada vence até amanhã." };
  return { indicador: `Vencem em ${dias} dias`, cartao: `Vencem nos próximos ${dias} dias`, vazio: `Nada vence nos próximos ${dias} dias.` };
}

/** Título de cada dia da lista de vencimentos, como no protótipo: "Quinta, 05/11" (sem o "-feira"). */
export function rotuloDiaPainel(dia: Date) {
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(dia).replace("-feira", "");
  const data = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(dia);
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${data}`;
}

/** Quando a conclusão foi enviada, em Brasília: "hoje, 14:20", "ontem, 17:05" ou "05/11, 09:30". */
export function quandoEnviado(instante: Date, agora: Date = new Date()) {
  const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(instante);
  const diferenca = Math.round((dataDeHojeEmSaoPaulo(agora) - dataDeHojeEmSaoPaulo(instante)) / DIA_MS);
  if (diferenca === 0) return `hoje, ${hora}`;
  if (diferenca === 1) return `ontem, ${hora}`;
  const data = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(instante);
  return `${data}, ${hora}`;
}
