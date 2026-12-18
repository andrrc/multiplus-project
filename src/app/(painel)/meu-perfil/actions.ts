"use server";
/**
 * Actions do módulo `src/app/(painel)/meu-perfil`. Recebem dados enviados pela interface, obtêm o contexto autenticado, validam as entradas no servidor e encaminham operações às funções de domínio; a interface não é a barreira de autorização.
 */

import { revalidatePath } from "next/cache";
import { obterContexto } from "@/server/auth/contexto";
import { alterarMinhaSenha, atualizarMeusDados } from "@/lib/usuarios";
import { validarPoliticaSenha } from "@/lib/politica-senha";
import { signOut } from "@/server/auth";

export type EstadoPerfil = { erro?: string; mensagem?: string };

export async function atualizarDadosAction(
  _estadoAnterior: EstadoPerfil,
  formData: FormData,
): Promise<EstadoPerfil> {
  const ctx = await obterContexto();
  const nome = formData.get("nome");
  const telefone = formData.get("telefone");
  if ((nome !== null && typeof nome !== "string") || (telefone !== null && typeof telefone !== "string")) {
    return { erro: "Dados inválidos." };
  }

  const resultado = await atualizarMeusDados(ctx, { nome: nome ?? undefined, telefone: telefone ?? undefined });
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      nome_obrigatorio: "Informe o nome.",
      telefone_invalido: "O celular deve ter DDD e 9 dígitos.",
      nao_atualizado: "Não foi possível atualizar seus dados.",
    };
    return { erro: mensagens[resultado.motivo] };
  }

  revalidatePath("/meu-perfil");
  if (ctx.perfil === "ADMIN_INTERNO") revalidatePath("/instrucoes");
  return { mensagem: "Dados atualizados." };
}

/**
 * RF-042 — trocar a senha exige a senha atual. A conferência é feita no servidor a cada
 * tentativa; a sessão estar aberta não substitui a senha atual, porque é justamente uma
 * sessão esquecida aberta que a exigência protege.
 */
export async function alterarSenhaAction(
  _estadoAnterior: EstadoPerfil,
  formData: FormData,
): Promise<EstadoPerfil> {
  const ctx = await obterContexto();

  const senhaAtual = String(formData.get("senhaAtual") ?? "");
  const senhaNova = String(formData.get("senhaNova") ?? "");
  const confirmar = String(formData.get("confirmarSenha") ?? "");

  if (senhaNova !== confirmar) return { erro: "As senhas não coincidem." };

  const fraca = validarPoliticaSenha(senhaNova);
  if (fraca) return { erro: fraca };

  const resultado = await alterarMinhaSenha(ctx, senhaAtual, senhaNova);
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      senha_atual_incorreta: "Senha atual incorreta.",
      senha_fraca: "A nova senha não atende aos requisitos.",
      sem_senha: "Sua conta ainda não tem senha definida. Use o link do convite.",
    };
    return { erro: mensagens[resultado.motivo] };
  }

  const motivo = ctx.perfil === "ADMIN_EXTERNO" ? "senha-alterada" : "sessao-invalidada";
  await signOut({ redirectTo: `/login?motivo=${motivo}` });
  return { mensagem: "Senha alterada." };
}
