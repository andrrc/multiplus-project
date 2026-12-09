/**
 * Filtro da lista de projetos do portal do cliente: Em andamento, Concluídos e Todos, na página Projetos (Fase 5.3b-2).
 */
import { describe, expect, it } from "vitest";
import {
  contarProjetosPorFiltro, hrefPainelPortal, hrefPortalProjetos, interpretarFiltroProjetosPortal, projetoNoFiltroPortal,
  redirecionamentoDoFiltroAntigo, ROTAS_DO_PORTAL, rotasDaVisao, rotuloDaUnidade,
} from "@/lib/portal-filtro-projetos";

describe("interpretarFiltroProjetosPortal", () => {
  it("aceita os três valores e cai em Em andamento nos demais casos", () => {
    expect(interpretarFiltroProjetosPortal("concluidos")).toBe("concluidos");
    expect(interpretarFiltroProjetosPortal("todos")).toBe("todos");
    expect(interpretarFiltroProjetosPortal("andamento")).toBe("andamento");
    expect(interpretarFiltroProjetosPortal(undefined)).toBe("andamento");
    expect(interpretarFiltroProjetosPortal("qualquer")).toBe("andamento");
    expect(interpretarFiltroProjetosPortal(["todos", "concluidos"])).toBe("andamento");
  });
});

it("leva a lista à página Projetos, mantém a unidade e permite voltar para Todas as unidades", () => {
  expect(hrefPortalProjetos("concluidos", "filial&id")).toBe("/portal/projetos?situacao=concluidos&unidade=filial%26id");
  expect(hrefPortalProjetos("andamento", "filial")).toBe("/portal/projetos?unidade=filial");
  expect(hrefPortalProjetos("todos")).toBe("/portal/projetos?situacao=todos");
  expect(hrefPortalProjetos("andamento")).toBe("/portal/projetos");
  expect(hrefPortalProjetos("todos", "filial", "projeto")).toBe("/portal/projeto?situacao=todos&unidade=filial");
});

it("o Painel guarda só a unidade", () => {
  expect(hrefPainelPortal()).toBe("/portal");
  expect(hrefPainelPortal("filial&id")).toBe("/portal?unidade=filial%26id");
});

describe("redirecionamentoDoFiltroAntigo", () => {
  it("sem situação na URL, o Painel abre normalmente", () => {
    expect(redirecionamentoDoFiltroAntigo(undefined, "filial")).toBeNull();
  });

  it("o endereço antigo com situação leva à página Projetos com a mesma situação e unidade", () => {
    expect(redirecionamentoDoFiltroAntigo("concluidos")).toBe("/portal/projetos?situacao=concluidos");
    expect(redirecionamentoDoFiltroAntigo("todos", "filial")).toBe("/portal/projetos?situacao=todos&unidade=filial");
    expect(redirecionamentoDoFiltroAntigo("andamento", "filial")).toBe("/portal/projetos?unidade=filial");
  });

  it("situação desconhecida ou repetida cai em Em andamento, e unidade repetida ou vazia é descartada", () => {
    expect(redirecionamentoDoFiltroAntigo("qualquer")).toBe("/portal/projetos");
    expect(redirecionamentoDoFiltroAntigo(["todos", "concluidos"], ["a", "b"])).toBe("/portal/projetos");
    expect(redirecionamentoDoFiltroAntigo("todos", "")).toBe("/portal/projetos?situacao=todos");
  });
});

describe("projetoNoFiltroPortal", () => {
  it("Em andamento traz o projeto a iniciar e o em andamento", () => {
    expect(projetoNoFiltroPortal("A_INICIAR", "andamento")).toBe(true);
    expect(projetoNoFiltroPortal("EM_ANDAMENTO", "andamento")).toBe(true);
    expect(projetoNoFiltroPortal("CONCLUIDO", "andamento")).toBe(false);
    expect(projetoNoFiltroPortal("CANCELADO", "andamento")).toBe(false);
  });

  it("Concluídos traz só os concluídos e Todos traz tudo, inclusive o cancelado", () => {
    expect(projetoNoFiltroPortal("CONCLUIDO", "concluidos")).toBe(true);
    expect(projetoNoFiltroPortal("EM_ANDAMENTO", "concluidos")).toBe(false);
    expect(projetoNoFiltroPortal("CANCELADO", "todos")).toBe(true);
  });
});

describe("contarProjetosPorFiltro", () => {
  it("conta cada botão sobre a lista inteira", () => {
    const projetos = [{ status: "A_INICIAR" }, { status: "EM_ANDAMENTO" }, { status: "CONCLUIDO" }, { status: "CANCELADO" }];
    expect(contarProjetosPorFiltro(projetos)).toEqual({ andamento: 2, concluidos: 1, todos: 4 });
  });
});

describe("rotas do Ver como o cliente (Fase 5.5)", () => {
  it("as páginas e os PDFs ficam sob a ficha da empresa, e os links internos continuam dentro da visão", () => {
    expect(ROTAS_DO_PORTAL).toEqual({ base: "/portal", api: "/api/portal" });
    const rotas = rotasDaVisao("cli&1");
    expect(rotas).toEqual({ base: "/clientes/cli%261/como-cliente", api: "/api/clientes/cli%261/como-cliente" });
    expect(hrefPortalProjetos("todos", "filial", undefined, rotas.base)).toBe("/clientes/cli%261/como-cliente/projetos?situacao=todos&unidade=filial");
    expect(hrefPortalProjetos("andamento", undefined, "p1", rotas.base)).toBe("/clientes/cli%261/como-cliente/p1");
    expect(hrefPainelPortal("filial", rotas.base)).toBe("/clientes/cli%261/como-cliente?unidade=filial");
  });
});

describe("rotuloDaUnidade", () => {
  it("põe \"Unidade\" na frente do nome, como no protótipo, sem repetir na unidade padrão", () => {
    expect(rotuloDaUnidade("Itapetininga")).toBe("Unidade Itapetininga");
    expect(rotuloDaUnidade("Unidade principal")).toBe("Unidade principal");
    expect(rotuloDaUnidade("unidade Tatuí")).toBe("unidade Tatuí");
    expect(rotuloDaUnidade("Unidades Reunidas")).toBe("Unidade Unidades Reunidas");
  });
});
