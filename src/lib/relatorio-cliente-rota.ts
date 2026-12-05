/**
 * Fase 5.4 — partes comuns das rotas de PDF do portal: sessão obrigatória, só o perfil CLIENTE e a resposta
 * com o arquivo, sem cache.
 */
import { obterContexto } from "@/server/auth/contexto";
import type { ContextoUsuario } from "@/lib/prisma-app";
import { abrirVisaoDoCliente, type PaginaDaVisao } from "@/lib/ver-como-cliente";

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

/**
 * Fase 5.5 — PDFs do "Ver como o cliente": só ADMIN. Outro perfil, empresa inexistente ou sem acesso ativo responde
 * 404, sem dizer se a empresa existe. Abrir a visão grava o registro e devolve o contexto somente leitura.
 */
export async function contextoDaVisaoNaRota(clienteId: string, pagina: PaginaDaVisao) {
  let contexto: ContextoUsuario;
  try {
    contexto = await obterContexto();
  } catch (erro) {
    if (erro instanceof Error && erro.message === "Sessão não encontrada.") {
      return Response.json({ erro: "Autenticação necessária." }, { status: 401 });
    }
    throw erro;
  }
  const naoEncontrado = Response.json({ erro: "Não encontrado." }, { status: 404 });
  if (contexto.perfil !== "ADMIN") return naoEncontrado;
  const visao = await abrirVisaoDoCliente(contexto, clienteId, pagina);
  return visao.situacao === "ok" ? visao : naoEncontrado;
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
