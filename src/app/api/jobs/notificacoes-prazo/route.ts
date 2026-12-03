import { NextResponse } from "next/server";
import { executarJobPrazo, lerConfiguracaoDaRegua } from "@/lib/notificacoes";
import { deveExecutarAgora } from "@/lib/regua-prazo";

export async function GET(request: Request) {
  // O segredo do cron evita que chamadas externas executem o job sem autorização.
  const segredo = process.env.CRON_SECRET;
  const autorizado = segredo && request.headers.get("authorization") === `Bearer ${segredo}`;
  if (!autorizado) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });

  try {
    // O cron chama de hora em hora (Fase 6, decisão 5a); a régua roda uma vez por dia, a partir do horário escolhido.
    const { horarioEnvio, ultimoSucessoPrazoEm } = await lerConfiguracaoDaRegua();
    if (!deveExecutarAgora({ horarioEnvio, ultimoSucessoEm: ultimoSucessoPrazoEm })) {
      return NextResponse.json({ status: "AGUARDANDO" }, { status: 200 });
    }
    // A rotina executa os avisos e devolve contagem de sucesso/falha para o monitor.
    const resultado = await executarJobPrazo();
    return NextResponse.json(resultado, { status: resultado.falhas ? 500 : 200 });
  } catch {
    // Converte exceções inesperadas em resposta genérica sem expor detalhes internos.
    return NextResponse.json({ erro: "Falha ao executar avisos de prazo" }, { status: 500 });
  }
}
