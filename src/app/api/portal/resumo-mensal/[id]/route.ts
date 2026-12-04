import { buscarResumoMensalDoCliente } from "@/lib/relatorio-cliente";
import { gerarResumoMensalPdf } from "@/lib/relatorio-cliente-pdf";
import { contextoDoClienteNaRota, respostaPdf } from "@/lib/relatorio-cliente-rota";
import { nomeDoArquivo, rotuloDoMes } from "@/lib/relatorio-cliente-regras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fase 5.4 — PDF de um resumo mensal já enviado da própria empresa; de outra empresa responde 404. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const contexto = await contextoDoClienteNaRota();
  if (contexto instanceof Response) return contexto;
  const { id } = await params;
  const resumo = await buscarResumoMensalDoCliente(contexto, id);
  if (!resumo) return Response.json({ erro: "Resumo não encontrado." }, { status: 404 });
  const { pdf } = await gerarResumoMensalPdf(resumo.dados, resumo.enviadoEm);
  return respostaPdf(pdf, nomeDoArquivo("resumo-mensal", resumo.dados.empresa, rotuloDoMes(resumo.mes)));
}
