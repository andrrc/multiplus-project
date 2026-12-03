"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/server/auth/contexto";
import { atualizarUnidadeCliente, cadastrarUnidadeCliente, ErroUnidadeCliente } from "@/lib/unidades-cliente";

function texto(formData: FormData, nome: string) {
  const valor = formData.get(nome);
  return typeof valor === "string" ? valor : "";
}

export async function salvarUnidadeAction(
  clienteId: string,
  unidadeId: string | null,
  _estado: string | null,
  formData: FormData,
) {
  const ctx = await exigirAdmin();
  try {
    const nome = texto(formData, "nome");
    if (unidadeId) await atualizarUnidadeCliente(ctx, clienteId, unidadeId, { nome });
    else await cadastrarUnidadeCliente(ctx, clienteId, { nome, cnpj: texto(formData, "cnpj") });
  } catch (erro) {
    if (erro instanceof ErroUnidadeCliente) return erro.message;
    throw erro;
  }
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/portal");
  return null;
}

export async function definirUnidadeAtivaAction(clienteId: string, unidadeId: string, ativo: boolean) {
  const ctx = await exigirAdmin();
  try {
    await atualizarUnidadeCliente(ctx, clienteId, unidadeId, { ativo });
  } catch (erro) {
    if (erro instanceof ErroUnidadeCliente) return erro.message;
    throw erro;
  }
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/portal");
  return null;
}
