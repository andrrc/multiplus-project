/**
 * Abre um aviso sem navegação no cliente. Marca como lido e segue para o registro. Só o próprio
 * aviso é marcado (`abrirNotificacao` filtra pelo usuário da sessão). O destino resolvido precisa ser um caminho do sistema.
 * Sem sessão, vai para o login.
 */
import { NextResponse } from "next/server";
import { destinoAoAbrirAviso } from "@/lib/notificacoes";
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
  return redirecionar(await destinoAoAbrirAviso(ctx, id));
}

/** Location relativo: atrás do proxy reverso, `request.url` pode trazer o endereço interno do servidor. */
function redirecionar(caminho: string) {
  return new NextResponse(null, { status: 303, headers: { Location: caminho, "Cache-Control": "private, no-store" } });
}
