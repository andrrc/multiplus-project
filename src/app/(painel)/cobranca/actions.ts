"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { avisarCobranca, cobrarResponsavel, cobrarResponsavelPorAviso } from "@/lib/cobranca";
import type { TipoItemCobravel } from "@/lib/cobranca-regras";
import { obterContexto } from "@/server/auth/contexto";

export type EstadoCobranca = { erro?: string; cobrados?: string[] };

function mensagemErro(erro: unknown) {
  if (erro instanceof Prisma.PrismaClientKnownRequestError) {
    // As regras do banco (RAISE EXCEPTION) chegam como P0001 e já estão em português.
    if (erro.code === "P2010" && erro.meta?.code === "P0001" && typeof erro.meta.message === "string") {
      return erro.meta.message.replace(/^ERROR:\s*/, "");
    }
    console.error("[cobranca] falha na operação", erro.code);
    return "Não foi possível cobrar. Tente novamente.";
  }
  return erro instanceof Error ? erro.message : "Não foi possível cobrar. Tente novamente.";
}

export async function cobrarPeloAvisoAction(avisoId: string): Promise<EstadoCobranca> {
  const ctx = await obterContexto();
  try {
    const cobrados = await cobrarResponsavelPorAviso(ctx, avisoId);
    const primeiro = cobrados[0];
    if (primeiro) {
      after(() => avisarCobranca(cobrados, primeiro.subtarefa_id ?? primeiro.tarefa_id).catch((erro) => console.error("[cobranca] falha no aviso", erro)));
      revalidatePath(`/minhas-tarefas/${primeiro.tarefa_id}`);
      revalidatePath(`/tarefas/${primeiro.tarefa_id}`);
      revalidatePath("/minhas-notificacoes");
    }
    return { cobrados: cobrados.map((c) => c.destinatario_nome) };
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }
}

/**
 * Cobra os responsáveis de uma tarefa ou subtarefa. O que chega do navegador só diz qual item cobrar: quem pode, em qual item,
 * quem é cobrado e o limite de 24 horas são decididos pela função `cobrar_responsavel`, no banco, com a sessão.
 */
export async function cobrarResponsavelAction(tarefaId: string, tipo: TipoItemCobravel, itemId: string): Promise<EstadoCobranca> {
  const ctx = await obterContexto();
  try {
    const cobrados = await cobrarResponsavel(ctx, tipo, itemId);
    // O aviso sai depois da resposta e uma falha dele não desfaz a cobrança já registrada.
    after(() => avisarCobranca(cobrados, itemId).catch((erro) => console.error("[cobranca] falha no aviso", erro)));
    revalidatePath(`/tarefas/${tarefaId}`);
    revalidatePath(`/minhas-tarefas/${tarefaId}`);
    revalidatePath("/minhas-tarefas");
    return { cobrados: cobrados.map((c) => c.destinatario_nome) };
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }
}
