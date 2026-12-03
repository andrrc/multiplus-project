"use server";
/**
 * Actions do módulo `src/app/(painel)/usuarios/[id]`. Recebem dados enviados pela interface, obtêm o contexto autenticado, validam as entradas no servidor e encaminham operações às funções de domínio; a interface não é a barreira de autorização.
 */

import { revalidatePath } from "next/cache";
import type { EntidadeTipo } from "@prisma/client";
import { exigirAdmin } from "@/server/auth/contexto";
import { adicionarAtribuicao } from "@/lib/usuarios";
import { MENSAGENS_EMPRESA_DO_EXTERNO } from "../mensagens";

export type EstadoAtribuicao = { erro?: string; sucessoEm?: number };

export async function adicionarAtribuicaoAction(
  usuarioId: string,
  _estadoAnterior: EstadoAtribuicao,
  formData: FormData,
): Promise<EstadoAtribuicao> {
  const ctx = await exigirAdmin();

  const [tipo, entidadeId] = String(formData.get("atribuicao") ?? "").split(":");
  if ((tipo !== "PROJETO" && tipo !== "TAREFA") || !entidadeId) {
    return { erro: "Selecione o que atribuir." };
  }

  const resultado = await adicionarAtribuicao(ctx, usuarioId, {
    entidadeTipo: tipo as EntidadeTipo,
    entidadeId,
  });

  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      sem_permissao: "Ação restrita ao Administrador.",
      nao_encontrado: "Usuário não encontrado.",
      incompativel_com_perfil:
        "Colaborador Interno é atribuído por projeto e Externo por tarefa (RN-005).",
      automatica: "Esta atribuição é automática.",
      ...MENSAGENS_EMPRESA_DO_EXTERNO,
    };
    return { erro: mensagens[resultado.motivo] };
  }

  revalidatePath(`/usuarios/${usuarioId}`);
  return { sucessoEm: Date.now() };
}
