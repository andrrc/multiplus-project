/** Situação do portal na lista de Clientes: derivada dos usuários CLIENTE ligados ao cadastro. */
import { describe, expect, it } from "vitest";
import { statusPortalDoCliente } from "@/lib/status-portal-cliente";

describe("situação do portal do cliente", () => {
  it("sem usuário, é sem acesso", () => {
    expect(statusPortalDoCliente([])).toBe("SEM_ACESSO");
  });

  it("convite sem senha definida é pendente", () => {
    expect(statusPortalDoCliente([{ ativo: true, senhaHash: null }])).toBe("PENDENTE");
  });

  it("basta um usuário ativo com senha para o acesso estar ativo", () => {
    expect(statusPortalDoCliente([{ ativo: true, senhaHash: null }, { ativo: true, senhaHash: "x" }])).toBe("ATIVO");
  });

  it("acesso existente e todo inativo é bloqueado (decisão 4 da análise desativar-cliente-bloquear-acessos)", () => {
    expect(statusPortalDoCliente([{ ativo: false, senhaHash: "x" }])).toBe("BLOQUEADO");
    expect(statusPortalDoCliente([{ ativo: false, senhaHash: null }, { ativo: false, senhaHash: "x" }])).toBe("BLOQUEADO");
  });

  it("usuário inativo não conta quando há outro ativo", () => {
    expect(statusPortalDoCliente([{ ativo: false, senhaHash: "x" }, { ativo: true, senhaHash: null }])).toBe("PENDENTE");
  });
});
