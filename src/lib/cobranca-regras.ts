/**
 * "Cobrar responsável" (Fase 4b-1), regras puras: o texto do aviso, para onde ele leva e quando a tela oferece o botão.
 * Quem pode cobrar e o limite de uma cobrança por item a cada 24 horas são da função `cobrar_responsavel`, no banco.
 * Análise: docs/analises/fase4-cobrar-responsavel.md.
 */
import type { Perfil } from "@prisma/client";
import { calcularDiasRestantes } from "@/lib/datas";

export type TipoItemCobravel = "TAREFA" | "SUBTAREFA";

const dataCivil = (prazo: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(prazo);

/**
 * Texto fixo do aviso (sem campo livre, decisão 3 da análise). Leva só o item, o prazo e quem cobrou: o responsável vê o que já
 * vê no próprio item, nunca cliente nem projeto.
 */
export function textoDoAvisoDeCobranca(dados: { tituloDoItem: string; autorNome: string; prazo: Date | null; hoje?: Date }) {
  let prazo = "";
  if (dados.prazo) {
    const dias = calcularDiasRestantes(dados.prazo, dados.hoje);
    const atraso = dias < 0 ? ` (atrasado há ${-dias} ${dias === -1 ? "dia" : "dias"})` : "";
    prazo = ` Prazo: ${dataCivil(dados.prazo)}${atraso}.`;
  }
  return {
    titulo: `Cobrança: ${dados.tituloDoItem}`,
    mensagem: `${dados.autorNome} pede uma atualização sobre “${dados.tituloDoItem}”.${prazo} Abra o item para responder.`,
  };
}

/** Onde o aviso abre: a administração na tela de tarefa, os demais na do colaborador. */
export function rotaDaCobranca(perfil: Perfil, tarefaId: string, subtarefaId: string | null): string {
  const rota = perfil === "ADMIN" ? "/tarefas" : "/minhas-tarefas";
  const consulta = subtarefaId ? `?subtarefa=${encodeURIComponent(subtarefaId)}` : "";
  return `${rota}/${encodeURIComponent(tarefaId)}${consulta}`;
}

export function temResponsavelCobravel(responsaveis: readonly { valor: string; voce: boolean }[]): boolean {
  return responsaveis.some((responsavel) => responsavel.valor.startsWith("usuario:") && !responsavel.voce);
}

/**
 * Aba "Da equipe" (decisão 5 da análise): o botão só aparece no item **atrasado**, fora de conferência e com ao menos um
 * responsável que tenha conta e não seja o próprio colaborador. Pessoa envolvida sem conta (`pessoa:`) não é cobrada.
 * O banco confere tudo de novo ao cobrar; isto só decide se a tela mostra o botão.
 */
export function podeCobrarNaEquipe(item: {
  atrasado: boolean;
  emConferenciaDesde: Date | null;
  responsaveis: readonly { valor: string; voce: boolean }[];
}): boolean {
  return item.atrasado && item.emConferenciaDesde === null
    && temResponsavelCobravel(item.responsaveis);
}
