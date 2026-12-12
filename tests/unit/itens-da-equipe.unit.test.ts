import { describe, expect, it } from "vitest";
import { agruparContasPorItem, montarResponsaveis, podeConferirNaEquipe, type LinhaResponsavel, type ResponsavelDoItem } from "@/lib/itens-da-equipe";
import { urlFiltrosListagens } from "@/lib/filtro-responsavel";
import { interpretarAba } from "@/lib/minhas-tarefas-lista";

const conta = (usuario_id: string, nome: string, extra: Partial<LinhaResponsavel> = {}): LinhaResponsavel => ({
  tipo: "TAREFA", item_id: "t1", usuario_id, nome, externo: false, pessoa_envolvida_id: null, ...extra,
});
const valores = { cliente: "", projeto: "", tarefa: "", responsavel: "", mostrarConcluidas: false };

describe("aba de Minhas tarefas", () => {
  it("só a aba da equipe é reconhecida; o resto cai em Minhas", () => {
    expect(interpretarAba("equipe")).toBe("equipe");
    for (const entrada of [undefined, "", "minhas", "EQUIPE", ["equipe", "equipe"], "equipe "]) expect(interpretarAba(entrada)).toBe("minhas");
  });

  it("os filtros preservam a aba da equipe na URL e não acrescentam nada em Minhas", () => {
    expect(urlFiltrosListagens("/minhas-tarefas", { ...valores, aba: "equipe", busca: "licença" }, true)).toBe("/minhas-tarefas?busca=licen%C3%A7a&aba=equipe");
    expect(urlFiltrosListagens("/minhas-tarefas", { ...valores, aba: "minhas" }, true)).toBe("/minhas-tarefas");
    expect(urlFiltrosListagens("/minhas-tarefas", { ...valores, aba: "equipe" }, true)).toBe("/minhas-tarefas?aba=equipe");
  });
});

describe("responsáveis de um item da equipe", () => {
  it("marca o próprio colaborador como 'você' e o externo como externo, em ordem alfabética", () => {
    const lista = montarResponsaveis("eu", [conta("u2", "Zélia", { externo: true }), conta("eu", "André")], null);
    expect(lista).toEqual([
      { valor: "usuario:eu", nome: "André", externo: false, voce: true },
      { valor: "usuario:u2", nome: "Zélia", externo: true, voce: false },
    ]);
  });

  it("inclui a pessoa envolvida do cliente que não tem conta", () => {
    expect(montarResponsaveis("eu", [], { id: "p1", nome: "Prestador" }))
      .toEqual([{ valor: "pessoa:p1", nome: "Prestador", externo: false, voce: false }]);
  });

  it("não repete a pessoa envolvida que já aparece pela conta vinculada a ela", () => {
    const lista = montarResponsaveis("eu", [conta("u2", "Carlos", { externo: true, pessoa_envolvida_id: "p1" })], { id: "p1", nome: "Carlos" });
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ valor: "usuario:u2", externo: true });
  });

  it("item sem responsável fica com a lista vazia", () => {
    expect(montarResponsaveis("eu", [], null)).toEqual([]);
  });
});

describe("conferir na aba da equipe", () => {
  const externo: ResponsavelDoItem = { valor: "usuario:x", nome: "Externo", externo: true, voce: false };
  const interno: ResponsavelDoItem = { valor: "usuario:i", nome: "Colega", externo: false, voce: false };
  const enviado = new Date("2026-12-01T12:00:00Z");

  it("só oferece conferir quando há comprovante em conferência e o responsável é externo", () => {
    expect(podeConferirNaEquipe({ emConferenciaDesde: enviado, responsaveis: [externo] })).toBe(true);
    expect(podeConferirNaEquipe({ emConferenciaDesde: enviado, responsaveis: [interno, externo] })).toBe(true);
    expect(podeConferirNaEquipe({ emConferenciaDesde: enviado, responsaveis: [interno] })).toBe(false);
    expect(podeConferirNaEquipe({ emConferenciaDesde: null, responsaveis: [externo] })).toBe(false);
    expect(podeConferirNaEquipe({ emConferenciaDesde: enviado, responsaveis: [] })).toBe(false);
  });
});

describe("agrupamento das contas por item", () => {
  it("agrupa por tipo e id do item, mantendo a ordem original dentro de cada grupo", () => {
    const linhas = [
      conta("u1", "Bia"),
      conta("u2", "Ana", { tipo: "SUBTAREFA", item_id: "t1" }),
      conta("u3", "Caio", { item_id: "t2" }),
      conta("u4", "Duda"),
    ];
    const porItem = agruparContasPorItem(linhas);
    expect(porItem.get("TAREFA:t1")).toEqual([linhas[0], linhas[3]]);
    expect(porItem.get("SUBTAREFA:t1")).toEqual([linhas[1]]);
    expect(porItem.get("TAREFA:t2")).toEqual([linhas[2]]);
    expect(porItem.get("TAREFA:t3")).toBeUndefined();
    // Mesmo resultado da busca linear que ele substitui.
    for (const [tipo, id] of [["TAREFA", "t1"], ["SUBTAREFA", "t1"], ["TAREFA", "t2"]] as const) {
      expect(porItem.get(`${tipo}:${id}`)).toEqual(linhas.filter((c) => c.tipo === tipo && c.item_id === id));
    }
  });
});
