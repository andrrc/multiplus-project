import { NextResponse } from "next/server";
import { obterContexto } from "@/server/auth/contexto";
import { abrirModeloInstrucao } from "@/lib/instrucoes";
import { modeloPodeAbrirNoNavegador } from "@/lib/instrucoes-regras";

export const runtime = "nodejs";

const protecoes = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function naoEncontrado() {
  return new NextResponse("Arquivo não encontrado", { status: 404, headers: protecoes });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await obterContexto();
    if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_EXTERNO") return naoEncontrado();
    const { id } = await params;
    const arquivo = await abrirModeloInstrucao(ctx, id);
    if (!arquivo) return naoEncontrado();
    const baixar = !modeloPodeAbrirNoNavegador(arquivo.tipo)
      || new URL(request.url).searchParams.get("download") === "1";
    const headers: Record<string, string> = {
      ...protecoes,
      "Content-Type": arquivo.tipo,
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    };
    if (baixar) {
      const nomeCodificado = encodeURIComponent(arquivo.nomeOriginal.toWellFormed())
        .replace(/['()*]/g, (caractere) => `%${caractere.charCodeAt(0).toString(16).toUpperCase()}`);
      headers["Content-Disposition"] = `attachment; filename*=UTF-8''${nomeCodificado}`;
    }
    return new NextResponse(new Uint8Array(arquivo.dados), { headers });
  } catch {
    return naoEncontrado();
  }
}
