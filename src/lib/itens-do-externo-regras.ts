import { calcularDiasRestantes } from "@/lib/datas";
import type { ItemDoExterno } from "@/lib/itens-do-externo";

/** A lista do perfil usa a ocorrência com o primeiro vencimento de cada série entre os itens abertos. */
export function selecionarOcorrenciasAtribuidas<T extends { id: string; prazo: Date | null; serieId: string | null }>(itens: readonly T[]): T[] {
  const prazoOrdenavel = (prazo: Date | null) => prazo?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const ordenados = [...itens].sort((a, b) => prazoOrdenavel(a.prazo) - prazoOrdenavel(b.prazo) || a.id.localeCompare(b.id));
  const series = new Set<string>();
  return ordenados.filter(({ serieId }) => {
    if (!serieId) return true;
    if (series.has(serieId)) return false;
    series.add(serieId);
    return true;
  });
}

export function organizarItensDoExterno(itens: ItemDoExterno[], diasAmareloAte: number, hoje = new Date()) {
  const paraFazer = itens.filter((item) => item.situacaoEnvio === "para_enviar");
  const devolvidas = itens.filter((item) => item.situacaoEnvio === "devolvida");
  const aguardando = itens.filter((item) => item.situacaoEnvio === "aguardando");
  const concluidas = itens.filter((item) => item.situacaoEnvio === "concluida");
  let atrasadas = 0;
  let proximas = 0;
  for (const item of itens) {
    if (item.situacaoEnvio === "concluida" || !item.prazo || item.emConferenciaDesde) continue;
    const dias = calcularDiasRestantes(item.prazo, hoje);
    if (dias < 0) atrasadas += 1;
    else if (dias <= diasAmareloAte) proximas += 1;
  }
  return { paraFazer, devolvidas, aguardando, concluidas, atrasadas, proximas };
}
