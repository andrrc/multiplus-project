import { interpretarBuscaLista } from "@/lib/busca-lista";

export type FiltrosClientes = { busca: string; segmento: string; cidade: string; atraso: boolean };
export type ParametrosClientes = Partial<Record<"busca" | "segmento" | "cidade" | "situacao", string | string[]>>;

export function lerFiltrosClientes(parametros: ParametrosClientes): FiltrosClientes {
  return {
    busca: interpretarBuscaLista(parametros.busca),
    segmento: typeof parametros.segmento === "string" ? parametros.segmento : "",
    cidade: typeof parametros.cidade === "string" ? parametros.cidade : "",
    atraso: parametros.situacao === "atraso",
  };
}

export function caminhoMeusClientes(filtros: FiltrosClientes, clienteId?: string): string {
  const parametros = new URLSearchParams();
  if (filtros.busca.trim()) parametros.set("busca", filtros.busca.trim());
  if (filtros.segmento) parametros.set("segmento", filtros.segmento);
  if (filtros.cidade) parametros.set("cidade", filtros.cidade);
  if (filtros.atraso) parametros.set("situacao", "atraso");
  const caminho = clienteId ? `/meus-clientes/${encodeURIComponent(clienteId)}` : "/meus-clientes";
  return parametros.size > 0 ? `${caminho}?${parametros}` : caminho;
}
