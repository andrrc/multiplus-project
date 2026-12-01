import { NextRequest } from "next/server";
import { gerarExportacaoColaboradorPdf, LISTAGENS_DO_COLABORADOR, type ListagemColaborador } from "@/lib/exportacao-pdf-colaborador";
import { gerarExportacaoTarefasPdf } from "@/lib/exportacao-pdf-tarefas";
import { obterContexto } from "@/server/auth/contexto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ listagem: string }> },
) {
  const { listagem } = await params;
  const daAdministracao = listagem === "tarefas" || listagem === "subtarefas" || listagem === "projetos" || listagem === "agenda" || listagem === "projeto";
  const doColaborador = LISTAGENS_DO_COLABORADOR.includes(listagem);
  if (!daAdministracao && !doColaborador) {
    return Response.json({ erro: "Listagem inválida." }, { status: 404 });
  }

  let contexto;
  try {
    contexto = await obterContexto();
  } catch (erro) {
    if (erro instanceof Error && erro.message === "Sessão não encontrada.") {
      return Response.json({ erro: "Autenticação necessária." }, { status: 401 });
    }
    throw erro;
  }
  // Cada listagem tem o seu perfil: a administração exporta as listas dela; o colaborador interno, só as próprias (com o escopo dele).
  if (daAdministracao ? contexto.perfil !== "ADMIN" : contexto.perfil !== "ADMIN_INTERNO") {
    return Response.json({ erro: daAdministracao ? "Exportação disponível somente para a administração." : "Exportação disponível somente para o colaborador interno." }, { status: 403 });
  }

  try {
    const pdf = daAdministracao
      ? await gerarExportacaoTarefasPdf(contexto, request.nextUrl.searchParams, listagem as "tarefas" | "subtarefas" | "projetos" | "agenda" | "projeto")
      : await gerarExportacaoColaboradorPdf(contexto, request.nextUrl.searchParams, listagem as ListagemColaborador);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="exportacao-${listagem}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (erro) {
    if (erro instanceof Error && erro.message.startsWith("O filtro ")) {
      return Response.json({ erro: erro.message }, { status: 400 });
    }
    throw erro;
  }
}
