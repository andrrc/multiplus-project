/**
 * Regras de apresentação do detalhe da tarefa da administração (protótipo `sistema-gestao-multiplus/05-tarefa`): o texto
 * da recorrência, o ícone de situação de cada subtarefa, o selo da conversa com o externo e o resumo das ocorrências
 * anteriores da série. Funções puras, sem banco, testadas em `tarefa-detalhe-regras.unit.test.ts`.
 */
import type { Periodicidade } from "@prisma/client";

const DIAS_DA_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const NOME: Record<Periodicidade, string> = { SEMANAL: "semanal", MENSAL: "mensal", TRIMESTRAL: "trimestral", SEMESTRAL: "semestral", ANUAL: "anual" };
const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;

/**
 * Quando a série volta: "todo dia 30" (mensal), "no dia 30" (trimestral e semestral), "todo 05/01" (anual) e "toda
 * segunda-feira" (semanal). A base é o dia de origem da série (`prazoOriginal`), que a prorrogação não muda.
 */
export function quandoRepete(periodicidade: Periodicidade, base: Date | null, diaSemana?: number | null): string | null {
  if (periodicidade === "SEMANAL") {
    const dia = diaSemana ?? base?.getUTCDay();
    if (dia == null || dia < 0 || dia > 6) return null;
    return dia === 0 || dia === 6 ? `todo ${DIAS_DA_SEMANA[dia]}` : `toda ${DIAS_DA_SEMANA[dia]}`;
  }
  if (!base) return null;
  const dia = base.getUTCDate();
  if (periodicidade === "MENSAL") return `todo dia ${dia}`;
  if (periodicidade === "ANUAL") return `todo ${String(dia).padStart(2, "0")}/${String(base.getUTCMonth() + 1).padStart(2, "0")}`;
  return `no dia ${dia}`;
}

/** Cabeçalho: "mensal, todo dia 30". Sem a base, só o nome da periodicidade. */
export function textoDaRecorrencia(periodicidade: Periodicidade, base: Date | null, diaSemana?: number | null): string {
  const quando = quandoRepete(periodicidade, base, diaSemana);
  return quando ? `${NOME[periodicidade]}, ${quando}` : NOME[periodicidade];
}

/** Bloco Configuração: "Mensal, dia 30" (a forma curta do protótipo). */
export function periodicidadeCurta(periodicidade: Periodicidade, base: Date | null, diaSemana?: number | null): string {
  const nome = NOME[periodicidade].charAt(0).toUpperCase() + NOME[periodicidade].slice(1);
  if (periodicidade === "SEMANAL") {
    const dia = diaSemana ?? base?.getUTCDay();
    return dia == null ? nome : `${nome}, ${DIAS_DA_SEMANA[dia]}`;
  }
  if (!base) return nome;
  if (periodicidade === "ANUAL") return `${nome}, ${String(base.getUTCDate()).padStart(2, "0")}/${String(base.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${nome}, dia ${base.getUTCDate()}`;
}

export type AnelDaSubtarefa = "a-iniciar" | "andamento" | "conferencia" | "concluida" | "cancelada";

/** Ícone à esquerda da subtarefa: o pedido de conclusão pendente vence o status, porque é o que pede ação da administração. */
export function anelDaSubtarefa(status: string, emConferencia: boolean): AnelDaSubtarefa {
  if (status === "CONCLUIDO") return "concluida";
  if (status === "CANCELADO") return "cancelada";
  if (emConferencia) return "conferencia";
  return status === "A_INICIAR" ? "a-iniciar" : "andamento";
}

/**
 * Selo da conversa com o externo na linha da subtarefa: a última mensagem da equipe espera o externo ("Aguardando
 * resposta"); a última do externo espera a equipe ("Mensagem a responder"). Só a conversa com o responsável atual conta.
 */
export function seloDaConversa(conversas: Array<{ responsavel: boolean; mensagens: Array<{ doExterno: boolean; criadoEm: Date }> }>):
  "aguardando" | "responder" | null {
  const ultima = conversas
    .filter((conversa) => conversa.responsavel)
    .flatMap((conversa) => conversa.mensagens)
    .reduce<{ doExterno: boolean; criadoEm: Date } | null>((atual, msg) => (!atual || msg.criadoEm > atual.criadoEm ? msg : atual), null);
  if (!ultima) return null;
  return ultima.doExterno ? "responder" : "aguardando";
}

/** Rodapé das subtarefas numa tarefa recorrente: "Ocorrências anteriores: 10 concluídas, com 29 comprovantes arquivados." */
export function textoDasOcorrenciasAnteriores(concluidas: number, comprovantes: number): string | null {
  if (concluidas === 0) return null;
  const base = `Ocorrências anteriores: ${plural(concluidas, "concluída", "concluídas")}`;
  return comprovantes > 0 ? `${base}, com ${plural(comprovantes, "comprovante arquivado", "comprovantes arquivados")}.` : `${base}.`;
}
