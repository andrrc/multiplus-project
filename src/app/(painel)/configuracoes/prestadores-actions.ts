"use server";
/**
 * Ações da aba "Prestadores de serviço" de Configurações (docs/analises/externo-prestador-de-servico.md, decisão 3a). A permissão é
 * conferida aqui, na função de domínio e no RLS de `prestadores`.
 */

import { revalidatePath } from "next/cache";
import { atualizarPrestador, criarPrestador, definirPrestadorAtivo, type ResultadoPrestador } from "@/lib/prestadores";
import { MENSAGENS_PRESTADOR } from "@/lib/prestadores-regras";
import { exigirAdmin } from "@/server/auth/contexto";

export type EstadoPrestador = { sucesso: boolean; mensagem: string } | null;

function lerTexto(form: FormData, campo: string): string {
  const valor = form.get(campo);
  return typeof valor === "string" ? valor : "";
}

function responder(resultado: ResultadoPrestador, mensagem: string): EstadoPrestador {
  if (!resultado.sucesso) return { sucesso: false, mensagem: MENSAGENS_PRESTADOR[resultado.motivo] };
  revalidatePath("/configuracoes");
  revalidatePath("/usuarios");
  return { sucesso: true, mensagem };
}

export async function criarPrestadorAction(_estado: EstadoPrestador, form: FormData): Promise<EstadoPrestador> {
  const ctx = await exigirAdmin();
  const resultado = await criarPrestador(ctx, { nome: lerTexto(form, "nome"), cnpj: lerTexto(form, "cnpj") });
  return responder(resultado, "Prestador cadastrado.");
}

export async function atualizarPrestadorAction(_estado: EstadoPrestador, form: FormData): Promise<EstadoPrestador> {
  const ctx = await exigirAdmin();
  const resultado = await atualizarPrestador(ctx, lerTexto(form, "id"), { nome: lerTexto(form, "nome"), cnpj: lerTexto(form, "cnpj") });
  return responder(resultado, "Prestador atualizado.");
}

export async function alternarPrestadorAction(_estado: EstadoPrestador, form: FormData): Promise<EstadoPrestador> {
  const ctx = await exigirAdmin();
  const ativo = lerTexto(form, "ativo") === "true";
  const resultado = await definirPrestadorAtivo(ctx, lerTexto(form, "id"), ativo);
  return responder(resultado, ativo ? "Prestador reativado." : "Prestador desativado.");
}
