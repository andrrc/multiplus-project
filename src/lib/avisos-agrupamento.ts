import { dataDeHojeEmSaoPaulo } from "@/lib/datas";

/**
 * Agrupa os avisos por período, como a caixa de avisos dos protótipos: Hoje, Ontem, Esta
 * semana (de 2 a 6 dias atrás) e Anteriores. O dia é o dia civil em Brasília, o mesmo
 * critério das regras de prazo, então um aviso das 23h de ontem não vira "Hoje" por causa do UTC.
 */
export type PeriodoAviso = "Hoje" | "Ontem" | "Esta semana" | "Anteriores";

const DIA_MS = 24 * 60 * 60 * 1000;

export function periodoDoAviso(criadaEm: Date, agora: Date = new Date()): PeriodoAviso {
  const dias = Math.round((dataDeHojeEmSaoPaulo(agora) - dataDeHojeEmSaoPaulo(criadaEm)) / DIA_MS);
  // Aviso com data futura (relógios diferentes) não deve cair em "Anteriores".
  if (dias <= 0) return "Hoje";
  if (dias === 1) return "Ontem";
  if (dias <= 6) return "Esta semana";
  return "Anteriores";
}

const ORDEM: PeriodoAviso[] = ["Hoje", "Ontem", "Esta semana", "Anteriores"];

const DIAS_DA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const partesEmBrasilia = (instante: Date) => Object.fromEntries(new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
}).formatToParts(instante).map((parte) => [parte.type, parte.value]));

/**
 * Quando, na linha do aviso, curto como no protótipo e conforme o grupo: hoje e ontem, a hora ("14:20"); nesta semana, o dia
 * ("qua, 04/11"); antes, a data ("29/10"), com o ano quando não é o deste ano. Sempre no horário de Brasília.
 */
export function quandoDoAviso(criadaEm: Date, agora: Date = new Date()): string {
  const p = partesEmBrasilia(criadaEm);
  const periodo = periodoDoAviso(criadaEm, agora);
  if (periodo === "Hoje" || periodo === "Ontem") return `${p.hour}:${p.minute}`;
  const diaMes = `${p.day}/${p.month}`;
  if (periodo === "Esta semana") return `${DIAS_DA_SEMANA[new Date(dataDeHojeEmSaoPaulo(criadaEm)).getUTCDay()]}, ${diaMes}`;
  return p.year === partesEmBrasilia(agora).year ? diaMes : `${diaMes}/${p.year}`;
}

/** Separa os avisos nos períodos, mantendo a ordem recebida dentro de cada um e omitindo os vazios. */
export function agruparAvisos<T extends { criadaEm: Date }>(itens: T[], agora: Date = new Date()): Array<{ periodo: PeriodoAviso; itens: T[] }> {
  const grupos = new Map<PeriodoAviso, T[]>();
  for (const item of itens) {
    const periodo = periodoDoAviso(item.criadaEm, agora);
    grupos.set(periodo, [...(grupos.get(periodo) ?? []), item]);
  }
  return ORDEM.filter((periodo) => grupos.has(periodo)).map((periodo) => ({ periodo, itens: grupos.get(periodo)! }));
}
