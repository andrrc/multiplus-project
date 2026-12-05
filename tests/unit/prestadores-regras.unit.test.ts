/**
 * Prestador de serviço (docs/analises/externo-prestador-de-servico.md): limpeza e validação de nome e CNPJ, e a chave que impede o
 * mesmo laboratório de virar duas empresas.
 */
import { describe, expect, it } from "vitest";
import { chaveDoNome, limparDadosPrestador, validarDadosPrestador } from "@/lib/prestadores-regras";

describe("validarDadosPrestador", () => {
  it("exige o nome e aceita CNPJ em branco", () => {
    expect(validarDadosPrestador({ nome: "   " })).toBe("nome_obrigatorio");
    expect(validarDadosPrestador({ nome: "Laboratório Alfa" })).toBeNull();
    expect(validarDadosPrestador({ nome: "Laboratório Alfa", cnpj: "  " })).toBeNull();
  });

  it("valida o CNPJ quando informado, inclusive o alfanumérico", () => {
    expect(validarDadosPrestador({ nome: "Lab", cnpj: "11.111.111/1111-11" })).toBe("cnpj_invalido");
    expect(validarDadosPrestador({ nome: "Lab", cnpj: "12.ABC.345/01DE-35" })).toBeNull();
  });

  it("limita o nome a 200 caracteres", () => {
    expect(validarDadosPrestador({ nome: "a".repeat(201) })).toBe("nome_longo");
    expect(validarDadosPrestador({ nome: "a".repeat(200) })).toBeNull();
  });
});

describe("limparDadosPrestador e chaveDoNome", () => {
  it("tira espaços sobrando e normaliza o CNPJ", () => {
    expect(limparDadosPrestador({ nome: "  Laboratório   Alfa ", cnpj: "12.abc.345/01de-35" }))
      .toEqual({ nome: "Laboratório Alfa", cnpj: "12ABC34501DE35" });
    expect(limparDadosPrestador({ nome: "Lab", cnpj: "" })).toEqual({ nome: "Lab", cnpj: null });
  });

  it("o mesmo nome com outra caixa ou outros espaços tem a mesma chave", () => {
    expect(chaveDoNome(" LABORATÓRIO  alfa ")).toBe(chaveDoNome("Laboratório Alfa"));
    expect(chaveDoNome("Laboratório Beta")).not.toBe(chaveDoNome("Laboratório Alfa"));
  });
});
