"use server";
/**
 * Actions do módulo `src/app/(painel)/notificacoes`. Recebem dados enviados pela interface, obtêm o contexto autenticado, validam as entradas no servidor e encaminham operações às funções de domínio; a interface não é a barreira de autorização.
 */

import { revalidatePath } from "next/cache";
import { obterContexto } from "@/server/auth/contexto";
import { atualizarConfiguracaoDaRegua, atualizarPreferenciasNotificacao, destinoAoAbrirAviso, marcarNotificacaoLida, marcarNotificacaoNaoLida, marcarTodasNotificacoesLidas } from "@/lib/notificacoes";
import { atualizarLimitesSemaforo } from "@/lib/semaforo";

export async function abrirAvisoAction(id: string) {
  const destino = await destinoAoAbrirAviso(await obterContexto(), id);
  revalidatePath("/notificacoes");
  revalidatePath("/minhas-notificacoes");
  return destino;
}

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

export type EstadoPreferencias = { ok?: boolean; erro?: string };

/**
 * Fase 6.3: a tabela única de Configurações, com um Salvar. Só os nomes das caixas marcadas são lidos; quais pares perfil × aviso
 * existem vem da lista única, no servidor, e a função de domínio confere o perfil de quem salva.
 */
export async function atualizarPreferenciasAction(_estado: EstadoPreferencias, formData: FormData): Promise<EstadoPreferencias> {
  const ctx = await obterContexto();
  if (ctx.perfil !== "ADMIN") return { erro: "Ação restrita ao Administrador." };

  const marcados = new Set<string>();
  for (const [nome, valor] of formData.entries()) if (valor === "on") marcados.add(nome);
  try {
    await atualizarPreferenciasNotificacao(ctx, marcados);
  } catch (erro) {
    console.error("[preferencias] falha ao salvar:", erro);
    return { erro: "Não foi possível salvar." };
  }
  revalidatePath("/configuracoes");
  revalidatePath("/meu-perfil");
  return { ok: true };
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
