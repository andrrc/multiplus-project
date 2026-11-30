"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { obterContexto } from "@/server/auth/contexto";
import { enviarMensagemItem, type AlvoMensagem } from "@/lib/mensagens-item";
import { avisarMensagem } from "@/lib/mensagens-item-avisos";

export type EstadoMensagem = { erro?: string; enviada?: number };

function texto(form: FormData, campo: string) {
  const valor = form.get(campo);
  return typeof valor === "string" ? valor : "";
}

function mensagemErro(erro: unknown) {
  if (erro instanceof Prisma.PrismaClientKnownRequestError) {
    // As mensagens das regras do banco (RAISE EXCEPTION) chegam como P0001 e já estão em português.
    if (erro.code === "P2010" && erro.meta?.code === "P0001" && typeof erro.meta.message === "string") {
      return erro.meta.message.replace(/^ERROR:\s*/, "");
    }
    console.error("[mensagens-item] falha na operação", erro.code);
    return "Não foi possível enviar. Tente novamente.";
  }
  return erro instanceof Error ? erro.message : "Não foi possível enviar. Tente novamente.";
}

/**
 * Envia uma mensagem no item. Os ids que chegam do navegador só dizem onde escrever; quem pode, em qual item e para
 * qual externo, a função `enviar_mensagem_item` decide no banco, com o perfil e o usuário da sessão.
 */
export async function enviarMensagemFormAction(
  tarefaId: string, alvo: AlvoMensagem, _estado: EstadoMensagem, form: FormData,
): Promise<EstadoMensagem> {
  if ((alvo.tipo !== "TAREFA" && alvo.tipo !== "SUBTAREFA") || typeof alvo.id !== "string" || !alvo.id) {
    return { erro: "Informe um item válido." };
  }
  const ctx = await obterContexto();
  try {
    const mensagem = await enviarMensagemItem(ctx, alvo, texto(form, "externoId") || null, texto(form, "texto"));
    // O aviso sai depois da transação e uma falha dele não desfaz a mensagem já enviada.
    after(() => avisarMensagem(ctx.usuarioId, mensagem).catch((erro) => console.error("[mensagens-item] falha no aviso", erro)));
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
  return { enviada: Date.now() };
}
