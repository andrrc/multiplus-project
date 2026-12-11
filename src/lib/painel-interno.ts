/**
 * Painel do colaborador interno (protótipo colaborador-interno/01-painel): a lista "Fazer agora", os filtros dela, a faixa da
 * semana e as contagens dos cartões. Lógica pura, sem banco: recebe o que `listarTarefasAtribuidas` e
 * `listarSubtarefasAtribuidas` já entregaram a ele, sob o RLS.
 */
import { calcularDiasRestantes, dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { acaoDaLinha, type AcaoDaLinha } from "@/lib/minhas-tarefas-lista";
import type { SubtarefaMinha, TarefaMinha } from "@/lib/minhas-tarefas-selecao";
import { subtarefaAberta } from "@/lib/situacao-subtarefa";

export type ItemFazerAgora = {
  chave: string;
  tipo: "Tarefa" | "Subtarefa";
  id: string;
  /** Tarefa onde o item é aberto (a própria tarefa ou a de origem da subtarefa). */
  tarefaId: string;
  titulo: string;
  href: string;
  contexto: string;
  projetoId: string;
  prazo: Date | null;
  status: string;
  emConferenciaDesde: Date | null;
  acao: AcaoDaLinha;
  /** Dias até o prazo, contados em Brasília; `null` sem prazo. */
  dias: number | null;
};

export type FiltroFazerAgora = "todos" | "atrasados" | "hoje-amanha" | "proximos";
export const FILTROS_FAZER_AGORA: readonly FiltroFazerAgora[] = ["todos", "atrasados", "hoje-amanha", "proximos"];

export function interpretarFiltroFazerAgora(valor: string | string[] | undefined): FiltroFazerAgora {
  return typeof valor === "string" && (FILTROS_FAZER_AGORA as readonly string[]).includes(valor) ? (valor as FiltroFazerAgora) : "todos";
}

/** Dia escolhido na faixa da semana (`AAAA-MM-DD`), entre hoje e daqui a 6 dias; fora disso, nenhum. */
export function interpretarDiaDaSemana(valor: string | string[] | undefined, agora: Date = new Date()): number | null {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const dia = Date.parse(`${valor}T00:00:00.000Z`);
  if (Number.isNaN(dia)) return null;
  const distancia = Math.round((dia - dataDeHojeEmSaoPaulo(agora)) / 86_400_000);
  return distancia >= 0 && distancia < 7 ? distancia : null;
}

/**
 * "Fazer agora": tarefas e subtarefas dele, abertas, em ordem de prazo (sem prazo no fim). Ficam de fora a tarefa que
 * aguarda outras pessoas (vai para "Aguardando outras pessoas") e o item com pedido de conclusão pendente, que já está com a
 * administração ou com quem confere. Tarefa em que ele não é o responsável também não entra: não é dele fazer.
 */
export function itensFazerAgora(tarefas: readonly TarefaMinha[], subtarefas: readonly SubtarefaMinha[], agora: Date = new Date()): ItemFazerAgora[] {
  const dias = (prazo: Date | null) => (prazo ? calcularDiasRestantes(prazo, agora) : null);
  const itens: ItemFazerAgora[] = [];
  for (const t of tarefas) {
    const pedidoPendente = t.solicitacoesConclusao.length > 0;
    const acao = acaoDaLinha({ tipo: "tarefa", meu: t.meu, status: t.status, ativo: t.ativo, comprovanteExigido: t.comprovanteExigido, pedidoPendente });
    if (!t.meu || t.aguardandoOutras || pedidoPendente || acao === null) continue;
    itens.push({
      chave: `tarefa:${t.id}`, tipo: "Tarefa", id: t.id, tarefaId: t.id, titulo: t.nome, href: `/minhas-tarefas/${t.id}`,
      contexto: `${t.projeto.cliente.razaoSocial} · ${t.projeto.nome}`, projetoId: t.projeto.id,
      prazo: t.prazo, status: t.status, emConferenciaDesde: t.emConferenciaDesde ?? null, acao, dias: dias(t.prazo),
    });
  }
  for (const s of subtarefas) {
    const acao = acaoDaLinha({ tipo: "subtarefa", meu: true, status: s.status, ativo: s.ativo, comprovanteExigido: s.comprovanteExigido, pedidoPendente: s.pedidoPendente });
    if (s.pedidoPendente || acao === null) continue;
    itens.push({
      chave: `subtarefa:${s.id}`, tipo: "Subtarefa", id: s.id, tarefaId: s.tarefa.id, titulo: s.titulo,
      href: `/minhas-tarefas/${s.tarefa.id}?subtarefa=${s.id}#subtarefa-${s.id}`,
      contexto: `${s.tarefa.projeto.cliente.razaoSocial} · ${s.tarefa.projeto.nome}`, projetoId: s.tarefa.projeto.id,
      prazo: s.prazo, status: s.status, emConferenciaDesde: s.emConferenciaDesde ?? null, acao, dias: dias(s.prazo),
    });
  }
  // Ordenação estável: mesmo prazo mantém tarefas antes das subtarefas, cada grupo na ordem da consulta.
  return itens.sort((a, b) => (a.prazo?.getTime() ?? Infinity) - (b.prazo?.getTime() ?? Infinity));
}

/** O item entra no filtro? "Próximos" é de hoje até o amarelo do semáforo, como o filtro "Vencem em até N dias". */
export function noFiltro(item: Pick<ItemFazerAgora, "dias">, filtro: FiltroFazerAgora, diasAmareloAte: number): boolean {
  if (filtro === "todos") return true;
  if (item.dias === null) return false;
  if (filtro === "atrasados") return item.dias < 0;
  if (filtro === "hoje-amanha") return item.dias >= 0 && item.dias <= 1;
  return item.dias >= 0 && item.dias <= diasAmareloAte;
}

export function contarFiltros(itens: readonly Pick<ItemFazerAgora, "dias">[], diasAmareloAte: number): Record<FiltroFazerAgora, number> {
  return {
    todos: itens.length,
    atrasados: itens.filter((i) => noFiltro(i, "atrasados", diasAmareloAte)).length,
    "hoje-amanha": itens.filter((i) => noFiltro(i, "hoje-amanha", diasAmareloAte)).length,
    proximos: itens.filter((i) => noFiltro(i, "proximos", diasAmareloAte)).length,
  };
}

export function rotulosFiltros(diasAmareloAte: number): Record<FiltroFazerAgora, string> {
  return {
    todos: "Todos",
    atrasados: "Atrasados",
    "hoje-amanha": "Hoje e amanhã",
    proximos: diasAmareloAte === 0 ? "Hoje" : diasAmareloAte === 1 ? "Até amanhã" : `Próximos ${diasAmareloAte} dias`,
  };
}

export type CorDoPrazo = "atrasado" | "proximo" | "prazo" | "sem";

/** Cor do círculo da linha e da barrinha da semana: a mesma régua do selo de prazo. */
export function corDoPrazo(dias: number | null, diasAmareloAte: number): CorDoPrazo {
  if (dias === null) return "sem";
  if (dias < 0) return "atrasado";
  return dias <= diasAmareloAte ? "proximo" : "prazo";
}

export type DiaDaSemana = { distancia: number; iso: string; rotulo: string; numero: number; entregas: CorDoPrazo[] };

/** Faixa da semana: 7 dias a partir de hoje (Brasília), com uma entrega por item de "Fazer agora" que vence no dia. */
export function semanaDoPainel(itens: readonly Pick<ItemFazerAgora, "dias">[], diasAmareloAte: number, agora: Date = new Date()): DiaDaSemana[] {
  const hoje = dataDeHojeEmSaoPaulo(agora);
  return Array.from({ length: 7 }, (_, distancia) => {
    const dia = new Date(hoje + distancia * 86_400_000);
    const rotulo = distancia === 0 ? "Hoje" : new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" }).format(dia).replace(".", "");
    return {
      distancia,
      iso: dia.toISOString().slice(0, 10),
      rotulo,
      numero: dia.getUTCDate(),
      entregas: itens.filter((i) => i.dias === distancia).map((i) => corDoPrazo(i.dias, diasAmareloAte)),
    };
  });
}

/** Quantos itens dele (de "Fazer agora") estão abertos em cada projeto. */
export function itensAbertosPorProjeto(itens: readonly Pick<ItemFazerAgora, "projetoId">[]): Map<string, number> {
  const contagem = new Map<string, number>();
  for (const item of itens) contagem.set(item.projetoId, (contagem.get(item.projetoId) ?? 0) + 1);
  return contagem;
}

export type ItemAguardando = {
  chave: string;
  tipo: "Tarefa" | "Subtarefa";
  titulo: string;
  href: string;
  contexto: string;
  /** Com quem o item está: o nome do responsável ou "Administração" (confirmação da conclusão). */
  quem: string;
  papel: string;
  prazo: Date | null;
  /** Quando o pedido de conclusão foi enviado, se o item espera a confirmação. */
  enviadoEm: Date | null;
  /** Item que pode ser cobrado (subtarefa com outra pessoa, que tem conta); a função do banco confere de novo. */
  cobrar: { tarefaId: string; itemId: string } | null;
};

export type ResponsavelDaSubtarefa = { nome: string; externo: boolean };

/**
 * "Aguardando outras pessoas": nas tarefas dele que não andam só por ele (a mesma regra do cartão e de Minhas tarefas), o que
 * está com outra pessoa. O pedido de conclusão pendente fica com a administração; a subtarefa aberta de outra pessoa fica com
 * ela, com "Cobrar" quando ela tem conta. O pedido que ele mesmo confere não entra: já está em "Comprovantes para conferir".
 */
export function itensAguardando(
  tarefas: readonly TarefaMinha[],
  responsaveis: ReadonlyMap<string, ResponsavelDaSubtarefa>,
  pedidosQueEuConfiro: ReadonlySet<string>,
): ItemAguardando[] {
  const itens: ItemAguardando[] = [];
  for (const t of tarefas) {
    if (!t.aguardandoOutras || !t.ativo || t.status === "CONCLUIDO" || t.status === "CANCELADO") continue;
    const contexto = `${t.projeto.cliente.razaoSocial} · ${t.projeto.nome}`;
    const pedidoDaTarefa = t.solicitacoesConclusao[0];
    if (pedidoDaTarefa && !pedidosQueEuConfiro.has(pedidoDaTarefa.id)) {
      itens.push({
        chave: `tarefa:${t.id}`, tipo: "Tarefa", titulo: t.nome, href: `/minhas-tarefas/${t.id}`, contexto,
        quem: "Administração", papel: "Confirmação da conclusão", prazo: null, enviadoEm: pedidoDaTarefa.solicitadoEm, cobrar: null,
      });
    }
    for (const s of t.subtarefas) {
      if (!s.ativo) continue;
      const base = { chave: `subtarefa:${s.id}`, tipo: "Subtarefa" as const, titulo: s.titulo, href: `/minhas-tarefas/${t.id}?subtarefa=${s.id}#subtarefa-${s.id}`, contexto: `${t.projeto.cliente.razaoSocial} · ${t.nome}` };
      const pedido = s.solicitacoesConclusao[0];
      if (pedido) {
        if (pedidosQueEuConfiro.has(pedido.id)) continue;
        itens.push({ ...base, quem: "Administração", papel: "Confirmação da conclusão", prazo: null, enviadoEm: pedido.solicitadoEm, cobrar: null });
        continue;
      }
      const comOutraPessoa = !s.minha && (s.atribuidoAUsuarioId !== null || s.atribuidoAId !== null);
      if (!comOutraPessoa || !subtarefaAberta(s.status)) continue;
      const responsavel = responsaveis.get(s.id);
      itens.push({
        ...base,
        quem: responsavel?.nome ?? "Outra pessoa",
        papel: responsavel ? (responsavel.externo ? "Colaborador externo" : "Equipe Múltiplus") : "Responsável pela subtarefa",
        prazo: s.prazo, enviadoEm: null,
        cobrar: responsavel ? { tarefaId: t.id, itemId: s.id } : null,
      });
    }
  }
  // Primeiro o que tem prazo, do mais antigo; depois as confirmações, da mais antiga.
  return itens.sort((a, b) => {
    if (a.prazo && b.prazo) return a.prazo.getTime() - b.prazo.getTime();
    if (a.prazo || b.prazo) return a.prazo ? -1 : 1;
    return (a.enviadoEm?.getTime() ?? 0) - (b.enviadoEm?.getTime() ?? 0);
  });
}
