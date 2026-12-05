import { NextRequest } from "next/server";
import { montarRelatorioCliente } from "@/lib/relatorio-cliente";
import { gerarRelatorioClientePdf } from "@/lib/relatorio-cliente-pdf";
import { contextoDaVisaoNaRota, respostaPdf } from "@/lib/relatorio-cliente-rota";
import { interpretarPeriodo, interpretarSecoes, nomeDoArquivo } from "@/lib/relatorio-cliente-regras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fase 5.5 — PDF do relatório no "Ver como o cliente", com os mesmos parâmetros da prévia e leitura somente leitura. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const visao = await contextoDaVisaoNaRota(id, "RELATORIO_PDF");
  if (visao instanceof Response) return visao;
  const busca = request.nextUrl.searchParams;
  const montagem = await montarRelatorioCliente(visao.leitura, {
    periodo: interpretarPeriodo(busca.get("periodo")),
    unidade: busca.get("unidade") || undefined,
    secoes: interpretarSecoes(busca.getAll("secao"), busca.get("montado") === "1"),
    geradoPor: visao.geradoPor,
  });
  if (montagem.situacao !== "ok") return Response.json({ erro: "Relatório indisponível." }, { status: 404 });
  const { pdf } = await gerarRelatorioClientePdf(montagem.relatorio);
  return respostaPdf(pdf, nomeDoArquivo("relatorio", montagem.relatorio.empresa, montagem.relatorio.periodo));
}
