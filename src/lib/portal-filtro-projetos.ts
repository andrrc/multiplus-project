/**
 * Filtro da lista de projetos do portal do cliente (protótipo cliente/02-projetos): "Em andamento", "Concluídos" e "Todos".
 * "Em andamento" inclui o projeto que ainda vai começar; o cancelado só aparece em "Todos".
 */
export type FiltroProjetosPortal = "andamento" | "concluidos" | "todos";

export const ROTULOS_FILTRO_PROJETOS_PORTAL: Array<[FiltroProjetosPortal, string]> = [
  ["andamento", "Em andamento"],
  ["concluidos", "Concluídos"],
  ["todos", "Todos"],
];

/** Lê o parâmetro da URL; valor repetido, vazio ou desconhecido cai no padrão do protótipo, "Em andamento". */
export function interpretarFiltroProjetosPortal(valor?: string | string[]): FiltroProjetosPortal {
  return valor === "concluidos" || valor === "todos" ? valor : "andamento";
}

/**
 * Onde as páginas do portal moram. No portal do cliente, `/portal` e `/api/portal`. No "Ver como o cliente"
 * (Fase 5.5), as mesmas páginas ficam sob a ficha da empresa, e os links internos continuam dentro da visão.
 */
export type RotasPortal = { base: string; api: string };

export const ROTAS_DO_PORTAL: RotasPortal = { base: "/portal", api: "/api/portal" };

export function rotasDaVisao(clienteId: string): RotasPortal {
  const base = `/clientes/${encodeURIComponent(clienteId)}/como-cliente`;
  return { base, api: `/api${base}` };
}

/**
 * Endereço da página Projetos (`/portal/projetos`, Fase 5.3b-2) ou do detalhe de um projeto, guardando a situação e a
 * unidade para o "voltar" do detalhe.
 */
export function hrefPortalProjetos(filtro: FiltroProjetosPortal, unidadeId?: string, projetoId?: string, base = ROTAS_DO_PORTAL.base) {
  const caminho = projetoId ? `${base}/${encodeURIComponent(projetoId)}` : `${base}/projetos`;
  const parametros = new URLSearchParams();
  if (filtro !== "andamento") parametros.set("situacao", filtro);
  if (unidadeId) parametros.set("unidade", unidadeId);
  return parametros.size ? `${caminho}?${parametros}` : caminho;
}

/** O Painel só aceita a unidade; a situação mora na página Projetos. */
export function hrefPainelPortal(unidadeId?: string, base = ROTAS_DO_PORTAL.base) {
  return unidadeId ? `${base}?unidade=${encodeURIComponent(unidadeId)}` : base;
}

/**
 * O endereço antigo do Painel com filtro (`/portal?situacao=…`) leva à página Projetos com a mesma situação e unidade.
 * Devolve `null` quando não há situação na URL, e o Painel abre normalmente.
 */
export function redirecionamentoDoFiltroAntigo(situacao?: string | string[], unidade?: string | string[], base = ROTAS_DO_PORTAL.base) {
  if (situacao === undefined) return null;
  return hrefPortalProjetos(interpretarFiltroProjetosPortal(situacao), typeof unidade === "string" && unidade ? unidade : undefined, undefined, base);
}

const ABERTOS = new Set(["A_INICIAR", "EM_ANDAMENTO"]);

export function projetoNoFiltroPortal(status: string, filtro: FiltroProjetosPortal): boolean {
  if (filtro === "todos") return true;
  return filtro === "concluidos" ? status === "CONCLUIDO" : ABERTOS.has(status);
}

export function contarProjetosPorFiltro(projetos: ReadonlyArray<{ status: string }>): Record<FiltroProjetosPortal, number> {
  return {
    andamento: projetos.filter((p) => projetoNoFiltroPortal(p.status, "andamento")).length,
    concluidos: projetos.filter((p) => projetoNoFiltroPortal(p.status, "concluidos")).length,
    todos: projetos.length,
  };
}

/**
 * Nome da unidade como nos protótipos do cliente ("Unidade Itapetininga"). A unidade padrão já se chama
 * "Unidade principal" e não ganha o prefixo de novo.
 */
export function rotuloDaUnidade(nome: string) {
  return /^unidade\b/i.test(nome.trim()) ? nome : `Unidade ${nome}`;
}
