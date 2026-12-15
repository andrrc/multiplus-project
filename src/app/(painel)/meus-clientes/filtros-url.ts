import { interpretarBuscaLista } from "@/lib/busca-lista";

export const SITUACOES_CLIENTES = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "pendencias", rotulo: "Com pendências minhas" },
  { valor: "atraso", rotulo: "Com atraso" },
] as const;
type SituacaoCliente = typeof SITUACOES_CLIENTES[number]["valor"];
export type FiltrosClientes = { busca: string; segmento: string; cidade: string; situacao: SituacaoCliente };
export type ParametrosClientes = Partial<Record<"busca" | "segmento" | "cidade" | "situacao", string | string[]>>;

export function lerFiltrosClientes(parametros: ParametrosClientes): FiltrosClientes {
  return {
    busca: interpretarBuscaLista(parametros.busca),
    segmento: typeof parametros.segmento === "string" ? parametros.segmento : "",
    cidade: typeof parametros.cidade === "string" ? parametros.cidade : "",
    situacao: parametros.situacao === "atraso" || parametros.situacao === "pendencias" ? parametros.situacao : "todos",
  };
}

export function caminhoMeusClientes(filtros: FiltrosClientes, clienteId?: string): string {
  const parametros = new URLSearchParams();
  if (filtros.busca.trim()) parametros.set("busca", filtros.busca.trim());
  if (filtros.segmento) parametros.set("segmento", filtros.segmento);
  if (filtros.cidade) parametros.set("cidade", filtros.cidade);
  if (filtros.situacao !== "todos") parametros.set("situacao", filtros.situacao);
  const caminho = clienteId ? `/meus-clientes/${encodeURIComponent(clienteId)}` : "/meus-clientes";
  return parametros.size > 0 ? `${caminho}?${parametros}` : caminho;
}
