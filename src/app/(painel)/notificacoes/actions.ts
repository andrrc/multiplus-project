"use server";
/**
 * Actions do módulo `src/app/(painel)/notificacoes`. Recebem dados enviados pela interface, obtêm o contexto autenticado, validam as entradas no servidor e encaminham operações às funções de domínio; a interface não é a barreira de autorização.
 */

import { EventoNotificacao } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { obterContexto } from "@/server/auth/contexto";
import { atualizarConfiguracaoDaRegua, atualizarPreferenciaNotificacao, marcarNotificacaoLida, marcarNotificacaoNaoLida, marcarTodasNotificacoesLidas } from "@/lib/notificacoes";
import { atualizarLimitesSemaforo } from "@/lib/semaforo";

const perfis = ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO", "CLIENTE"] as const;

export async function marcarNotificacaoLidaAction(id: string) {
  await marcarNotificacaoLida(await obterContexto(), id);
  revalidatePath("/notificacoes");
  revalidatePath("/minhas-notificacoes");
}

export async function marcarNotificacaoNaoLidaAction(id: string) {
  await marcarNotificacaoNaoLida(await obterContexto(), id);
  revalidatePath("/notificacoes");
  revalidatePath("/minhas-notificacoes");
}

export async function marcarTodasNotificacoesLidasAction() {
  await marcarTodasNotificacoesLidas(await obterContexto());
  revalidatePath("/notificacoes");
  revalidatePath("/minhas-notificacoes");
}

export async function atualizarPreferenciaAction(formData: FormData) {
  const perfil = String(formData.get("perfil"));
  const evento = String(formData.get("evento"));
  if (!perfis.includes(perfil as typeof perfis[number]) || !Object.values(EventoNotificacao).includes(evento as EventoNotificacao)) throw new Error("Preferência inválida.");
  await atualizarPreferenciaNotificacao(await obterContexto(), perfil as typeof perfis[number], evento as EventoNotificacao, {
    email: formData.get("email") === "on",
    inApp: formData.get("inApp") === "on",
  });
  revalidatePath("/notificacoes");
  revalidatePath("/configuracoes");
}

export async function atualizarSemaforoAction(formData: FormData) {
  await atualizarLimitesSemaforo(await obterContexto(), {
    diasAmareloAte: Number(formData.get("diasAmareloAte")),
  });
  revalidatePath("/notificacoes");
  revalidatePath("/configuracoes");
}

export type EstadoRegua = { ok?: boolean; erro?: string };

/** Fase 6.1: salva a régua de avisos. Os campos são lidos um a um; a função de domínio confere o perfil e os limites. */
export async function atualizarReguaAction(_estado: EstadoRegua, formData: FormData): Promise<EstadoRegua> {
  try {
    await atualizarConfiguracaoDaRegua(await obterContexto(), {
      antecedenciaPadrao: Number(formData.get("antecedenciaPadrao")),
      lembreteVespera: formData.get("lembreteVespera") === "on",
      avisoAtrasoACadaDias: Number(formData.get("avisoAtrasoACadaDias")),
      escalarAdminAposDias: Number(formData.get("escalarAdminAposDias")),
      horarioEnvio: Number(formData.get("horarioEnvio")),
    });
  } catch (erro) {
    // Mostra só as mensagens da validação e da permissão; erro do banco (com `code`) vira mensagem genérica.
    const mensagemPropria = erro instanceof Error && !("code" in erro);
    return { erro: mensagemPropria ? erro.message : "Não foi possível salvar." };
  }
  revalidatePath("/configuracoes");
  return { ok: true };
}
