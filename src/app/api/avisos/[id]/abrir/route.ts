/**
 * Abre um aviso da caixa: marca como lido e segue para o registro (protótipo `colaborador-interno/08-avisos`). Só o próprio
 * aviso é marcado (`abrirNotificacao` filtra pelo usuário da sessão); o destino é o endereço gravado no aviso, desde que seja
 * um caminho do sistema. Sem sessão, vai para o login.
 */
import { NextResponse } from "next/server";
import { destinoDoAviso } from "@/lib/avisos-contexto";
import { abrirNotificacao } from "@/lib/notificacoes";
import { obterContexto } from "@/server/auth/contexto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx;
  try {
    ctx = await obterContexto();
  } catch {
    return redirecionar("/login");
  }
  const { id } = await params;
  const caixa = ctx.perfil === "ADMIN" ? "/notificacoes" : "/minhas-notificacoes";
  const url = await abrirNotificacao(ctx, id).catch(() => null);
  return redirecionar(destinoDoAviso(url, caixa));
}

/** Location relativo: atrás do proxy reverso, `request.url` pode trazer o endereço interno do servidor. */
function redirecionar(caminho: string) {
  return new NextResponse(null, { status: 303, headers: { Location: caminho, "Cache-Control": "private, no-store" } });
}
