"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/server/auth/contexto";
import { definirAtivo } from "@/lib/desativacao";
import { gerarLinkConvite, reenviarConvite, removerAtribuicao } from "@/lib/usuarios";
import { MENSAGENS_EMPRESA_DO_EXTERNO } from "./mensagens";

export type EstadoAcaoUsuario = { erro?: string; mensagem?: string };
export type EstadoLinkConvite = { erro?: string; link?: string };

/**
 * RF-039 — desativar/reativar usuário. `exigirAdmin` barra aqui (RN-007), `definirAtivo`
 * confere de novo, e a política `usuarios_write` é a palavra final no banco.
 */
export async function definirUsuarioAtivoAction(
  usuarioId: string,
  ativo: boolean,
): Promise<EstadoAcaoUsuario> {
  const ctx = await exigirAdmin();

  const resultado = await definirAtivo(ctx, "usuario", usuarioId, ativo);
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      sem_permissao: "Ação restrita ao Administrador.",
      auto_desativacao: "Você não pode desativar o próprio acesso.",
      nao_encontrado: "Usuário não encontrado.",
      cliente_desativado: "O cliente da empresa deste usuário está desativado. Reative o cliente antes de reativar o acesso.",
    };
    return { erro: mensagens[resultado.motivo] };
  }

  revalidatePath("/usuarios");
  return { mensagem: ativo ? "Usuário reativado." : "Usuário desativado." };
}

/** RF-040 — "Reenviar convite" da Tela A1, disponível enquanto a pessoa não definiu senha. */
export async function reenviarConviteAction(usuarioId: string): Promise<EstadoAcaoUsuario> {
  const ctx = await exigirAdmin();

  const resultado = await reenviarConvite(ctx, usuarioId);
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      sem_permissao: "Ação restrita ao Administrador.",
      nao_encontrado: "Usuário não encontrado.",
      ja_ativou: "Esta pessoa já definiu a senha — não há convite pendente.",
      desativado: "Reative a pessoa antes de enviar um convite.",
    };
    return { erro: mensagens[resultado.motivo] };
  }

  revalidatePath("/usuarios");
  if (resultado.convite === "enviado") return { mensagem: "Convite reenviado." };
  if (resultado.convite === "nao_configurado") {
    return { erro: "O e-mail não está configurado. Gere um link de acesso para compartilhar." };
  }
  return { erro: "Não foi possível enviar o e-mail agora. Tente reenviar em instantes." };
}

/** Link manual só é devolvido uma vez, imediatamente após a Talita solicitá-lo. */
export async function gerarLinkConviteAction(usuarioId: string): Promise<EstadoLinkConvite> {
  const ctx = await exigirAdmin();
  const resultado = await gerarLinkConvite(ctx, usuarioId);

  if (resultado.sucesso) return { link: resultado.link };

  const mensagens: Record<typeof resultado.motivo, string> = {
    sem_permissao: "Ação restrita ao Administrador.",
    nao_encontrado: "Usuário não encontrado.",
    ja_ativou: "Esta pessoa já definiu a senha — não há convite pendente.",
    desativado: "Reative a pessoa antes de gerar um convite.",
  };
  return { erro: mensagens[resultado.motivo] };
}

/** RF-041 / RN-006 — remoção de atribuição manual; a automática é recusada no serviço. */
export async function removerAtribuicaoAction(
  usuarioId: string,
  atribuicaoId: string,
): Promise<EstadoAcaoUsuario> {
  const ctx = await exigirAdmin();

  const resultado = await removerAtribuicao(ctx, atribuicaoId);
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      sem_permissao: "Ação restrita ao Administrador.",
      nao_encontrado: "Atribuição não encontrada.",
      incompativel_com_perfil: "Esta atribuição não corresponde ao perfil do usuário.",
      automatica:
        "Esta atribuição vem de a pessoa ser responsável pela tarefa. Troque o responsável da tarefa para removê-la.",
      ...MENSAGENS_EMPRESA_DO_EXTERNO,
    };
    return { erro: mensagens[resultado.motivo] };
  }

  revalidatePath(`/usuarios/${usuarioId}`);
  return { mensagem: "Atribuição removida." };
}
