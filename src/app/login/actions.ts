"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/server/auth";

function destinoAposLogin(valor: FormDataEntryValue | null): string {
  if (typeof valor !== "string" || !valor.startsWith("/") || valor.startsWith("//")) return "/";
  const origem = "https://multiplus.invalid";
  try {
    const destino = new URL(valor, origem);
    if (destino.origin !== origem || destino.pathname.startsWith("//")) return "/";
    return `${destino.pathname}${destino.search}${destino.hash}`;
  } catch {
    return "/";
  }
}

export async function loginAction(
  _estadoAnterior: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  try {
    // Auth.js autentica pelo provider de credenciais e redireciona ao destino informado.
    await signIn("credentials", {
      email: formData.get("email"),
      senha: formData.get("senha"),
      redirectTo: destinoAposLogin(formData.get("callbackUrl")),
    });
  } catch (error) {
    // Falhas de autenticação têm mensagem genérica; erros de infraestrutura continuam visíveis no servidor.
    if (error instanceof AuthError) {
      return "E-mail ou senha inválidos.";
    }
    throw error;
  }
}
