"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { duplicarProjeto, ProjetoIndisponivelParaDuplicacao } from "@/lib/duplicar-projeto";
import { exigirAdmin } from "@/server/auth/contexto";
import { ErroUnidadeCliente } from "@/lib/unidades-cliente";

export async function duplicarProjetoAction(projetoId: string, clienteId: string, _estado: string | null, dados: FormData) {
  const ctx = await exigirAdmin();
  let novoProjeto;
  try {
    const unidadeId = dados.get("unidadeId");
    novoProjeto = await duplicarProjeto(ctx, projetoId, clienteId, typeof unidadeId === "string" && unidadeId ? unidadeId : null);
  } catch (erro) {
    if (erro instanceof ProjetoIndisponivelParaDuplicacao || erro instanceof ErroUnidadeCliente) return erro.message;
    throw erro;
  }

  revalidatePath("/projetos");
  revalidatePath("/tarefas");
  revalidatePath("/subtarefas");
  revalidatePath(`/clientes/${novoProjeto.clienteId}`);
  redirect(`/projetos/${novoProjeto.id}`);
}
