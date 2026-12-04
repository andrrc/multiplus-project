"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/server/auth/contexto";
import { definirPastaDrive, ErroPastaDrive } from "@/lib/pasta-drive";

/** Fase 5.2 — cadastra, troca ou remove (texto vazio) o link da pasta do Drive do cliente. */
export async function salvarPastaDriveAction(clienteId: string, remover: boolean, _estado: string | null, formData: FormData) {
  const ctx = await exigirAdmin();
  const valor = formData.get("url");
  try {
    await definirPastaDrive(ctx, clienteId, remover ? "" : typeof valor === "string" ? valor : "");
  } catch (erro) {
    if (erro instanceof ErroPastaDrive) return erro.message;
    throw erro;
  }
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath(`/meus-clientes/${clienteId}`);
  revalidatePath("/", "layout");
  return null;
}
