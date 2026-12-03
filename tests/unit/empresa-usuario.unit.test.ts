/**
 * Fase 4 — empresa antes do perfil (docs/analises/fase4-empresa-antes-do-perfil.md): regras puras do campo Empresa, dos perfis que
 * cada empresa permite, da situação do externo diante de um projeto e do resumo do rodapé.
 */
import { describe, expect, it } from "vitest";
import {
  EMPRESA_EQUIPE,
  SEM_EMPRESA,
  lerEscolhaEmpresa,
  perfilPermitidoNaEmpresa,
  perfisDaEmpresa,
  resumoDoCadastro,
  situacaoDoExterno,
} from "@/lib/empresa-usuario";

describe("lerEscolhaEmpresa", () => {
  it("lê a equipe, o cliente e o externo sem empresa", () => {
    expect(lerEscolhaEmpresa(EMPRESA_EQUIPE)).toEqual({ tipo: "EQUIPE" });
    expect(lerEscolhaEmpresa(SEM_EMPRESA)).toEqual({ tipo: "SEM_EMPRESA" });
    expect(lerEscolhaEmpresa(" cliente-1 ")).toEqual({ tipo: "CLIENTE", clienteId: "cliente-1" });
  });

  it("vazio ou ausente não é escolha", () => {
    expect(lerEscolhaEmpresa("")).toBeNull();
    expect(lerEscolhaEmpresa("   ")).toBeNull();
    expect(lerEscolhaEmpresa(null)).toBeNull();
  });
});

describe("perfis por empresa", () => {
  it("a Múltiplus permite Administração e Colaborador interno", () => {
    expect(perfisDaEmpresa("EQUIPE")).toEqual(["ADMIN", "ADMIN_INTERNO"]);
  });

  it("a empresa cliente permite Colaborador externo e Cliente", () => {
    expect(perfisDaEmpresa("CLIENTE")).toEqual(["ADMIN_EXTERNO", "CLIENTE"]);
  });

  it("recusa as combinações cruzadas", () => {
    expect(perfilPermitidoNaEmpresa("ADMIN_EXTERNO", { tipo: "EQUIPE" })).toBe(false);
    expect(perfilPermitidoNaEmpresa("ADMIN_INTERNO", { tipo: "CLIENTE", clienteId: "c" })).toBe(false);
    expect(perfilPermitidoNaEmpresa("ADMIN", { tipo: "CLIENTE", clienteId: "c" })).toBe(false);
    expect(perfilPermitidoNaEmpresa("ADMIN_INTERNO", { tipo: "SEM_EMPRESA" })).toBe(false);
  });

  it("aceita as combinações certas", () => {
    expect(perfilPermitidoNaEmpresa("ADMIN", { tipo: "EQUIPE" })).toBe(true);
    expect(perfilPermitidoNaEmpresa("ADMIN_EXTERNO", { tipo: "CLIENTE", clienteId: "c" })).toBe(true);
    expect(perfilPermitidoNaEmpresa("ADMIN_EXTERNO", { tipo: "SEM_EMPRESA" })).toBe(true);
  });
});

describe("situacaoDoExterno", () => {
  it("ok na própria empresa, outra_empresa fora dela e sem_empresa sem vínculo", () => {
    expect(situacaoDoExterno("c1", "c1")).toBe("ok");
    expect(situacaoDoExterno("c1", "c2")).toBe("outra_empresa");
    expect(situacaoDoExterno(null, "c1")).toBe("sem_empresa");
    expect(situacaoDoExterno(undefined, "c1")).toBe("sem_empresa");
  });
});

describe("resumoDoCadastro", () => {
  it("conta tarefas do externo com o nome da empresa", () => {
    expect(resumoDoCadastro({ nome: "Carlos Souza", perfil: "ADMIN_EXTERNO", empresa: "Indústria Alfa Ltda", quantidade: 1 }))
      .toBe("Carlos Souza verá 1 tarefa de Indústria Alfa Ltda.");
    expect(resumoDoCadastro({ nome: "Carlos", perfil: "ADMIN_EXTERNO", empresa: "Alfa", quantidade: 3 }))
      .toBe("Carlos verá 3 tarefas de Alfa.");
  });

  it("conta projetos do interno e usa um sujeito neutro sem nome", () => {
    expect(resumoDoCadastro({ nome: "  ", perfil: "ADMIN_INTERNO", empresa: null, quantidade: 0 }))
      .toBe("Esta pessoa verá 0 projetos por completo.");
    expect(resumoDoCadastro({ nome: "Ana", perfil: "ADMIN_INTERNO", empresa: null, quantidade: 1 }))
      .toBe("Ana verá 1 projeto por completo.");
  });

  it("descreve a administração e o cliente", () => {
    expect(resumoDoCadastro({ nome: "Talita", perfil: "ADMIN", empresa: null, quantidade: 0 })).toBe("Talita terá acesso total ao sistema.");
    expect(resumoDoCadastro({ nome: "Diretoria", perfil: "CLIENTE", empresa: "Alfa", quantidade: 0 }))
      .toBe("Diretoria verá o painel resumido de Alfa.");
  });
});
