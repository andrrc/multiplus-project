/**
 * Regras da lista "Meus projetos" do colaborador interno (protótipo interno/03): busca, filtro de cliente, abas de
 * situação com contagem e ordenação. Trabalha sobre os projetos que a consulta já entregou ao colaborador pela RLS;
 * não amplia nenhum acesso.
 */
import { calcularDiasRestantes, dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { correspondeABusca } from "@/lib/busca-lista";
import { codigoProjeto } from "@/lib/identificadores-hierarquicos";
import { ordenarLista, type OrdemLista } from "@/lib/ordenacao-lista";
import { subtarefaAberta } from "@/lib/situacao-subtarefa";

export type SituacaoMeusProjetos = "ativos" | "pendencias" | "atraso" | "concluidos" | "todos";
export type OrdemMeusProjetos = "prazo" | "nome" | "abertas" | "minhas";

const SITUACOES: SituacaoMeusProjetos[] = ["ativos", "pendencias", "atraso", "concluidos", "todos"];
const ORDENS: OrdemMeusProjetos[] = ["prazo", "nome", "abertas", "minhas"];

type TarefaDoProjeto = { ativo: boolean; status: string; prazo: Date | null; emConferenciaDesde?: Date | null };
type ProjetoDaLista = {
  id: string;
  nome: string;
  status: string;
  clienteId: string;
  numeroLocal: number;
  dataPrevistaConclusao: Date | null;
  cliente: { razaoSocial: string; numeroIdentificacao: number };
  tarefas: TarefaDoProjeto[];
  /** Itens abertos do próprio colaborador no projeto (tarefas e subtarefas em que ele é o responsável). */
  minhasPendencias: number;
  minhasAtrasadas: number;
};

type ItemDoResponsavel = { ativo: boolean; status: string; prazo: Date | null; emConferenciaDesde?: Date | null };

/**
 * "Minhas pendências" e "minhas atrasadas" de um projeto (protótipo interno/03): os itens abertos em que o colaborador é o
 * responsável, tarefas e subtarefas juntas. A tarefa conta só se o responsável dela é ele; a subtarefa, só se for dele.
 * Quem já concluiu, cancelou ou desativou o item não conta; o dia do prazo ainda não é atraso.
 */
export function contarMinhasPendencias(
  tarefasDele: ReadonlyArray<ItemDoResponsavel>,
  subtarefasDele: ReadonlyArray<ItemDoResponsavel>,
  hoje: Date = new Date(),
): { pendencias: number; atrasadas: number } {
  const abertas = [
    ...tarefasDele.filter((t) => t.ativo && t.status !== "CONCLUIDO" && t.status !== "CANCELADO"),
    ...subtarefasDele.filter((s) => s.ativo && subtarefaAberta(s.status)),
  ];
  return {
    pendencias: abertas.length,
    // Item em conferência segue pendente, mas o prazo dele não conta: não é atrasado.
    atrasadas: abertas.filter((item) => !item.emConferenciaDesde && item.prazo !== null && calcularDiasRestantes(item.prazo, hoje) < 0).length,
  };
}

/** Sem parâmetro (ou com valor desconhecido), a lista abre em "Ativos", como no protótipo. */
export function interpretarSituacaoMeusProjetos(valor: string | string[] | undefined): SituacaoMeusProjetos {
  return typeof valor === "string" && (SITUACOES as string[]).includes(valor) ? (valor as SituacaoMeusProjetos) : "ativos";
}

export function interpretarOrdemMeusProjetos(valor: string | string[] | undefined): OrdemMeusProjetos {
  return typeof valor === "string" && (ORDENS as string[]).includes(valor) ? (valor as OrdemMeusProjetos) : "prazo";
}

export const tarefaEmAberto = (tarefa: Pick<TarefaDoProjeto, "ativo" | "status">) => tarefa.ativo && tarefa.status !== "CONCLUIDO" && tarefa.status !== "CANCELADO";

/**
 * Próxima entrega do projeto: a tarefa em aberto com o prazo mais próximo que ainda conta. A tarefa que aguarda conferência
 * (etapa 2 dos comprovantes) não entra: o prazo dela está parado, então não é "a próxima".
 */
export function proximaEntrega<T extends TarefaDoProjeto>(tarefas: readonly T[]): T | undefined {
  return tarefas
    .filter((tarefa) => tarefaEmAberto(tarefa) && !tarefa.emConferenciaDesde && tarefa.prazo)
    .sort((a, b) => a.prazo!.getTime() - b.prazo!.getTime())[0];
}

/** Texto do cartão quando nenhuma tarefa aberta tem prazo em contagem. */
export function descricaoSemProximaEntrega(abertas: readonly TarefaDoProjeto[]): string {
  if (abertas.length === 0) return "Nenhuma tarefa em aberto";
  if (abertas.every((t) => t.emConferenciaDesde)) return "Aguardando conferência";
  if (abertas.some((t) => t.emConferenciaDesde)) return "Há tarefas sem prazo e em conferência";
  return "Há tarefas abertas sem prazo";
}

const projetoAtivo = (projeto: { status: string }) => projeto.status !== "CONCLUIDO" && projeto.status !== "CANCELADO";

const compararNome = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

function compararMinhasPendencias(a: ProjetoDaLista, b: ProjetoDaLista): number {
  return b.minhasAtrasadas - a.minhasAtrasadas ||
    b.minhasPendencias - a.minhasPendencias ||
    compararNome.compare(a.nome, b.nome) ||
    a.id.localeCompare(b.id, "en");
}

export function prepararMeusProjetos<P extends ProjetoDaLista>(
  projetos: readonly P[],
  { busca, clienteId, situacao, ordem }: { busca: string; clienteId: string; situacao: SituacaoMeusProjetos; ordem: OrdemMeusProjetos },
  agora = new Date(),
): { contagens: Record<SituacaoMeusProjetos, number>; visiveis: P[] } {
  // As contagens das abas valem para a busca e o cliente escolhidos, antes de a aba filtrar.
  const base = projetos.filter((p) =>
    (!clienteId || p.clienteId === clienteId) &&
    correspondeABusca(busca, [p.nome, p.cliente.razaoSocial, codigoProjeto(p.cliente.numeroIdentificacao, p.numeroLocal)]));
  const hoje = dataDeHojeEmSaoPaulo(agora);
  const ativos = base.filter(projetoAtivo);
  const abas = {
    ativos,
    pendencias: ativos.filter((p) => p.minhasPendencias > 0),
    atraso: ativos.filter((p) => p.minhasAtrasadas > 0 ||
      (p.dataPrevistaConclusao !== null && p.dataPrevistaConclusao.getTime() < hoje)),
    concluidos: base.filter((p) => p.status === "CONCLUIDO"),
    todos: base,
  };
  const contagens = { ativos: ativos.length, pendencias: abas.pendencias.length, atraso: abas.atraso.length, concluidos: abas.concluidos.length, todos: base.length };
  const daAba = abas[situacao];
  if (ordem === "minhas") return { contagens, visiveis: [...daAba].sort(compararMinhasPendencias) };
  const ordemLista: OrdemLista = { chave: ordem, direcao: ordem === "abertas" ? "desc" : "asc" };
  const visiveis = ordenarLista(daAba, ordemLista, {
    prazo: (p) => p.dataPrevistaConclusao,
    nome: (p) => p.nome,
    abertas: (p) => p.tarefas.filter(tarefaEmAberto).length,
  });
  return { contagens, visiveis };
}
