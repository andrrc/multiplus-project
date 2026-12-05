import { buscarResumoMensalDoCliente } from "@/lib/relatorio-cliente";
import { gerarResumoMensalPdf } from "@/lib/relatorio-cliente-pdf";
import { contextoDaVisaoNaRota, respostaPdf } from "@/lib/relatorio-cliente-rota";
import { nomeDoArquivo, rotuloDoMes } from "@/lib/relatorio-cliente-regras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fase 5.5 — PDF de um resumo mensal enviado à empresa, no "Ver como o cliente". Resumo de outra empresa: 404. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; resumoId: string }> }) {
  const { id, resumoId } = await params;
  const visao = await contextoDaVisaoNaRota(id, "RESUMO_PDF");
  if (visao instanceof Response) return visao;
  const resumo = await buscarResumoMensalDoCliente(visao.leitura, resumoId);
  if (!resumo) return Response.json({ erro: "Resumo não encontrado." }, { status: 404 });
  const { pdf } = await gerarResumoMensalPdf(resumo.dados, resumo.enviadoEm);
  return respostaPdf(pdf, nomeDoArquivo("resumo-mensal", resumo.dados.empresa, rotuloDoMes(resumo.mes)));
}
