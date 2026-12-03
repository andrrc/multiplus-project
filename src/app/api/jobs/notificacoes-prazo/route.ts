import { NextResponse } from "next/server";
import { executarJobPrazo, lerConfiguracaoDaRegua } from "@/lib/notificacoes";
import { deveExecutarAgora } from "@/lib/regua-prazo";
import { janelaDoResumoMensal } from "@/lib/resumo-mensal-regras";
import { executarResumosMensais } from "@/lib/resumos-mensais";

export async function GET(request: Request) {
  // O segredo do cron evita que chamadas externas executem o job sem autorização.
  const segredo = process.env.CRON_SECRET;
  const autorizado = segredo && request.headers.get("authorization") === `Bearer ${segredo}`;
  if (!autorizado) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });

  try {
    const agora = new Date();
    const { horarioEnvio, ultimoSucessoPrazoEm, ultimoSucessoResumoMensalEm } = await lerConfiguracaoDaRegua();
    const rodaPrazo = deveExecutarAgora({ horarioEnvio, ultimoSucessoEm: ultimoSucessoPrazoEm }, agora);
    const janela = deveExecutarAgora({ horarioEnvio, ultimoSucessoEm: ultimoSucessoResumoMensalEm }, agora)
      ? janelaDoResumoMensal(agora)
      : null;
    if (!rodaPrazo && !janela) return NextResponse.json({ status: "AGUARDANDO" });

    // Cada rotina marca o próprio sucesso. Uma falha no resumo não repete a régua já concluída.
    const [prazo, resumo] = await Promise.allSettled([
      rodaPrazo ? executarJobPrazo(agora) : null,
      janela ? executarResumosMensais(janela, agora) : null,
    ]);
    if (prazo.status === "rejected" || resumo.status === "rejected") {
      return NextResponse.json({ erro: "Falha ao executar avisos agendados" }, { status: 500 });
    }
    const resultado = prazo.value;
    const resumoMensal = resumo.value;
    const falhas = (resultado?.falhas ?? 0) + (resumoMensal?.falhas ?? 0);
    const status = falhas > 0 ? "FALHA" : "SUCESSO";
    return NextResponse.json({
      ...resultado,
      ...(resumoMensal ? { resumoMensal } : {}),
      falhas,
      status,
    }, { status: falhas > 0 ? 500 : 200 });
  } catch {
    // Converte exceções inesperadas em resposta genérica sem expor detalhes internos.
    return NextResponse.json({ erro: "Falha ao executar avisos de prazo" }, { status: 500 });
  }
}
