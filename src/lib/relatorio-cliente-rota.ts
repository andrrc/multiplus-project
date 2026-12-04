/**
 * Fase 5.4 — partes comuns das rotas de PDF do portal: sessão obrigatória, só o perfil CLIENTE e a resposta
 * com o arquivo, sem cache.
 */
import { obterContexto } from "@/server/auth/contexto";
import type { ContextoUsuario } from "@/lib/prisma-app";

export async function contextoDoClienteNaRota(): Promise<ContextoUsuario | Response> {
  let contexto: ContextoUsuario;
  try {
    contexto = await obterContexto();
  } catch (erro) {
    if (erro instanceof Error && erro.message === "Sessão não encontrada.") {
      return Response.json({ erro: "Autenticação necessária." }, { status: 401 });
    }
    throw erro;
  }
  if (contexto.perfil !== "CLIENTE") return Response.json({ erro: "Relatório disponível somente para o cliente." }, { status: 403 });
  return contexto;
}

export function respostaPdf(pdf: Buffer, nomeArquivo: string) {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nomeArquivo}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
