import { expect, it, vi } from "vitest";
import { loginAction } from "@/app/login/actions";
import { signIn } from "@/server/auth";

vi.mock("next-auth", () => ({ AuthError: class AuthError extends Error {} }));
vi.mock("@/server/auth", () => ({ signIn: vi.fn() }));

it.each([
  ["/minhas-tarefas/tarefa?subtarefa=sub#mensagens-sub", "/minhas-tarefas/tarefa?subtarefa=sub#mensagens-sub"],
  ["https://fora.exemplo.test/", "/"],
  ["//fora.exemplo.test/", "/"],
  ["", "/"],
])("passa ao login apenas um destino local válido (%s)", async (valor, esperado) => {
  const dados = new FormData();
  dados.set("callbackUrl", valor);
  await loginAction(undefined, dados);
  expect(signIn).toHaveBeenLastCalledWith("credentials", expect.objectContaining({ redirectTo: esperado }));
});
