import { NextResponse } from "next/server";
import { comContextoDeUsuario } from "@/lib/prisma-app";
import { lerFotoExemplo } from "@/lib/storage";
import { obterContexto } from "@/server/auth/contexto";

export const runtime = "nodejs";

/** Entrega a foto só quando a consulta RLS deixa o perfil ler o item; CLIENTE é recusado explicitamente. */
export async function GET(_request: Request, { params }: { params: Promise<{ tipo: string; id: string }> }) {
  try {
    const ctx = await obterContexto();
    if (ctx.perfil === "CLIENTE") return new NextResponse("Arquivo não encontrado", { status: 404 });
    const { tipo, id } = await params;
    if (tipo !== "tarefa" && tipo !== "subtarefa") return new NextResponse("Arquivo não encontrado", { status: 404 });
    const chave = await comContextoDeUsuario(ctx, async (tx) => {
      if (tipo === "tarefa") {
        const tarefa = await tx.tarefa.findFirst({ where: { id, ativo: true, projeto: { ativo: true } }, select: { comprovanteExemploChave: true } });
        return tarefa?.comprovanteExemploChave ?? null;
      }
      const subtarefa = await tx.subtarefa.findFirst({ where: { id, ativo: true, tarefa: { ativo: true, projeto: { ativo: true } } }, select: { comprovanteExemploChave: true } });
      return subtarefa?.comprovanteExemploChave ?? null;
    });
    if (!chave) return new NextResponse("Arquivo não encontrado", { status: 404 });
    const foto = await lerFotoExemplo(chave);
    if (!foto) return new NextResponse("Arquivo não encontrado", { status: 404 });
    return new NextResponse(new Uint8Array(foto.dados), {
      headers: {
        "Content-Type": foto.tipo,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
      },
    });
  } catch {
    return new NextResponse("Arquivo não encontrado", { status: 404 });
  }
}
