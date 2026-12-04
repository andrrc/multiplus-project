import { NextRequest } from "next/server";
import { montarRelatorioCliente } from "@/lib/relatorio-cliente";
import { gerarRelatorioClientePdf } from "@/lib/relatorio-cliente-pdf";
import { contextoDoClienteNaRota, respostaPdf } from "@/lib/relatorio-cliente-rota";
import { interpretarPeriodo, interpretarSecoes, nomeDoArquivo } from "@/lib/relatorio-cliente-regras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fase 5.4 — PDF do relatório, com os mesmos parâmetros da prévia em `/portal/relatorios`. */
export async function GET(request: NextRequest) {
  const contexto = await contextoDoClienteNaRota();
  if (contexto instanceof Response) return contexto;
  const busca = request.nextUrl.searchParams;
  const montagem = await montarRelatorioCliente(contexto, {
    periodo: interpretarPeriodo(busca.get("periodo")),
    unidade: busca.get("unidade") || undefined,
    secoes: interpretarSecoes(busca.getAll("secao"), busca.get("montado") === "1"),
  });
  if (montagem.situacao !== "ok") return Response.json({ erro: "Relatório indisponível." }, { status: 404 });
  const { pdf } = await gerarRelatorioClientePdf(montagem.relatorio);
  return respostaPdf(pdf, nomeDoArquivo("relatorio", montagem.relatorio.empresa, montagem.relatorio.periodo));
}
