"use server";
/**
 * Actions do módulo `src/app/(painel)/usuarios/[id]/editar`. Recebem dados enviados pela interface, obtêm o contexto autenticado, validam as entradas no servidor e encaminham operações às funções de domínio; a interface não é a barreira de autorização.
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Perfil } from "@prisma/client";
import { exigirAdmin } from "@/server/auth/contexto";
import { atualizarUsuario } from "@/lib/usuarios";
import { lerEscolhaEmpresa } from "@/lib/empresa-usuario";
import { MENSAGENS_RECUSA_USUARIO } from "../../mensagens";
import type { EstadoFormularioUsuario } from "../../usuario-form";

const PERFIS_VALIDOS: Perfil[] = ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"];

export async function atualizarUsuarioAction(
  usuarioId: string,
  _estadoAnterior: EstadoFormularioUsuario,
  formData: FormData,
): Promise<EstadoFormularioUsuario> {
  const ctx = await exigirAdmin();

  const empresa = lerEscolhaEmpresa(formData.get("empresa"));
  if (!empresa) return { erro: "Escolha a empresa.", campo: "empresa" };

  const perfil = PERFIS_VALIDOS.find((p) => p === formData.get("perfil"));
  if (!perfil) return { erro: "Escolha um perfil de acesso." };

  const resultado = await atualizarUsuario(ctx, usuarioId, {
    nome: String(formData.get("nome") ?? ""),
    email: String(formData.get("email") ?? ""),
    perfil,
    empresa,
    // "+ Novo prestador" (decisão 3a): o servidor valida nome e CNPJ e grava o prestador junto com a conta.
    ...(empresa.tipo === "NOVO_PRESTADOR"
      ? { novoPrestador: { nome: String(formData.get("prestadorNome") ?? ""), cnpj: String(formData.get("prestadorCnpj") ?? "") } }
      : {}),
    cargo: String(formData.get("cargo") ?? ""),
    telefone: String(formData.get("telefone") ?? ""),
    // O formulário só envia o documento do tipo escolhido; o outro vem vazio e é
    // descartado na normalização.
    cpf: String(formData.get("cpf") ?? ""),
    cnpj: String(formData.get("cnpj") ?? ""),
    observacoes: String(formData.get("observacoes") ?? ""),
  });

  if (!resultado.sucesso) return MENSAGENS_RECUSA_USUARIO[resultado.motivo];

  revalidatePath("/usuarios");
  revalidatePath(`/usuarios/${usuarioId}`);

  // Trocar o perfil ou a empresa derruba as atribuições que não servem mais (RN-005 e Fase 4).
  // A tela de atribuições avisa em vez de a pessoa descobrir sozinha.
  redirect(
    resultado.atribuicoesRemovidas > 0
      ? `/usuarios/${usuarioId}?atribuicoesRemovidas=${resultado.atribuicoesRemovidas}`
      : `/usuarios/${usuarioId}`,
  );
}
