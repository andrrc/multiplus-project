import { expect, it } from "vitest";
import { montarCsp } from "@/lib/csp";
import { menuDoPerfil, perfilPodeAcessar } from "@/lib/navegacao";

it.each([false, true])("acrescenta apenas frame-src à política anterior (desenvolvimento: %s)", (desenvolvimento) => {
  const anterior = [
    "default-src 'self'",
    `script-src 'self' 'nonce-instrucoes' 'strict-dynamic'${desenvolvimento ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(!desenvolvimento ? ["upgrade-insecure-requests"] : []),
  ];
  const diretivas = montarCsp("instrucoes", desenvolvimento).split("; ");
  expect(diretivas.filter((diretiva) => diretiva.startsWith("frame-src "))).toEqual([
    "frame-src https://www.youtube-nocookie.com https://drive.google.com",
  ]);
  expect(diretivas.filter((diretiva) => !diretiva.startsWith("frame-src "))).toEqual(anterior);
});

it("restringe a rota e o item de menu das Instruções ao colaborador externo", () => {
  for (const perfil of ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO", "CLIENTE"] as const) {
    const permitido = perfil === "ADMIN_EXTERNO";
    expect(perfilPodeAcessar(perfil, "/instrucoes")).toBe(permitido);
    expect(menuDoPerfil(perfil).some((item) => item.href === "/instrucoes")).toBe(permitido);
  }
});
