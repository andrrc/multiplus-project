/**
 * Regra da lista de Projetos, compartilhada pela tela e pela exportação em PDF (protótipo 03-listas-projetos-tarefas):
 * concluídos e cancelados podem ficar de fora ("Mostrar concluídos e cancelados"), cada projeto recebe a situação do
 * prazo, as contagens dos botões usam a lista antes desse filtro, a ordem pedida pelo cabeçalho (projeto ou prazo) é
 * aplicada e os projetos fechados (concluídos, cancelados ou desativados) vão para o fim.
 */
import { calcularDiasRestantes } from "@/lib/datas";
import { ordenarLista, type OrdemLista } from "@/lib/ordenacao-lista";
import { contarSituacoes, interpretarSituacao, situacaoDoPrazo, type ContagemSituacoes, type FiltroSituacao, type SituacaoPrazo } from "@/lib/situacao-prazo";

type ProjetoDaLista = { nome: string; dataPrevistaConclusao: Date | null; status: string; ativo: boolean };

export const CHAVES_ORDEM_PROJETOS = ["projeto", "prazo"] as const;

/** Sem ordem pedida, a lista segue o protótipo: prazo mais próximo primeiro, sem prazo no fim. */
export const ORDEM_PADRAO_PROJETOS: NonNullable<OrdemLista> = { chave: "prazo", direcao: "asc" };

const encerrado = (projeto: { status: string }) => projeto.status === "CONCLUIDO" || projeto.status === "CANCELADO";

export function prepararListaProjetos<P extends ProjetoDaLista>(
  projetos: P[],
  limites: { diasAmareloAte: number },
  situacaoParametro?: string | string[],
  opcoes: { mostrarFechados?: boolean; ordem?: OrdemLista } = {},
): { situacaoFiltro: FiltroSituacao; contagens: ContagemSituacoes; visiveis: Array<{ projeto: P; situacao: SituacaoPrazo }> } {
  const { mostrarFechados = true, ordem = null } = opcoes;
  const situacaoFiltro = interpretarSituacao(situacaoParametro);
  // Concluídos e cancelados saem antes das contagens, como no protótipo; desativados seguem a caixa própria.
  const base = mostrarFechados ? projetos : projetos.filter((projeto) => !encerrado(projeto));
  const ordenados = ordenarLista(base, ordem, { projeto: (p) => p.nome, prazo: (p) => p.dataPrevistaConclusao });
  const itens = ordenados.map((projeto) => ({
    projeto,
    situacao: situacaoDoPrazo(
      { diasRestantes: projeto.dataPrevistaConclusao ? calcularDiasRestantes(projeto.dataPrevistaConclusao) : null, fechado: encerrado(projeto) || !projeto.ativo },
      limites.diasAmareloAte,
    ),
  }));
  const contagens = contarSituacoes(itens.map((item) => item.situacao));
  const visiveis = (situacaoFiltro === "todos" ? itens : itens.filter((item) => item.situacao === situacaoFiltro))
    .sort((a, b) => Number(a.situacao === "fechado") - Number(b.situacao === "fechado"));
  return { situacaoFiltro, contagens, visiveis };
}
