import { describe, expect, it } from "vitest";
import { podeCobrarNaEquipe, rotaDaCobranca, textoDoAvisoDeCobranca } from "@/lib/cobranca-regras";
import { eventoDoHistorico } from "@/lib/linha-do-tempo";

const hoje = new Date("2026-12-02T15:00:00.000Z");
const prazo = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

describe("cobrar responsável: texto do aviso", () => {
  it("leva o item, quem cobrou e o prazo, e diz há quantos dias está atrasado", () => {
    const texto = textoDoAvisoDeCobranca({ tituloDoItem: "Foto do depósito", autorNome: "Talita", prazo: prazo("2026-11-28"), hoje });
    expect(texto.titulo).toBe("Cobrança: Foto do depósito");
    expect(texto.mensagem).toBe("Talita pede uma atualização sobre “Foto do depósito”. Prazo: 28/11/2026 (atrasado há 4 dias). Abra o item para responder.");
  });

  it("atrasado há um dia usa o singular; no prazo ou sem prazo não fala de atraso", () => {
    expect(textoDoAvisoDeCobranca({ tituloDoItem: "x", autorNome: "A", prazo: prazo("2026-12-01"), hoje }).mensagem).toContain("(atrasado há 1 dia)");
    expect(textoDoAvisoDeCobranca({ tituloDoItem: "x", autorNome: "A", prazo: prazo("2026-12-02"), hoje }).mensagem).toBe("A pede uma atualização sobre “x”. Prazo: 02/12/2026. Abra o item para responder.");
    expect(textoDoAvisoDeCobranca({ tituloDoItem: "x", autorNome: "A", prazo: null, hoje }).mensagem).toBe("A pede uma atualização sobre “x”. Abra o item para responder.");
  });

  it("nunca leva cliente, projeto ou valor: só o que o responsável já vê no item", () => {
    const { titulo, mensagem } = textoDoAvisoDeCobranca({ tituloDoItem: "Laudo", autorNome: "Ana", prazo: prazo("2026-11-01"), hoje });
    expect(`${titulo} ${mensagem}`).not.toMatch(/cliente|projeto|R\$/i);
  });
});

describe("cobrar responsável: para onde o aviso leva", () => {
  it("a administração abre em /tarefas; os demais em /minhas-tarefas; a subtarefa vai na consulta", () => {
    expect(rotaDaCobranca("ADMIN", "t1", null)).toBe("/tarefas/t1");
    expect(rotaDaCobranca("ADMIN_INTERNO", "t1", null)).toBe("/minhas-tarefas/t1");
    expect(rotaDaCobranca("ADMIN_EXTERNO", "t 1", "s/2")).toBe("/minhas-tarefas/t%201?subtarefa=s%2F2");
  });
});

describe("cobrar responsável: botão da aba Da equipe", () => {
  const externo = { valor: "usuario:u1", voce: false };
  const base = { atrasado: true, emConferenciaDesde: null, responsaveis: [externo] };

  it("aparece só no item atrasado, fora de conferência, com responsável com conta que não é o próprio colaborador", () => {
    expect(podeCobrarNaEquipe(base)).toBe(true);
    expect(podeCobrarNaEquipe({ ...base, atrasado: false })).toBe(false);
    expect(podeCobrarNaEquipe({ ...base, emConferenciaDesde: new Date() })).toBe(false);
    expect(podeCobrarNaEquipe({ ...base, responsaveis: [] })).toBe(false);
    expect(podeCobrarNaEquipe({ ...base, responsaveis: [{ valor: "usuario:eu", voce: true }] })).toBe(false);
  });

  it("pessoa sem conta não é cobrada, mas outra pessoa com conta no mesmo item basta", () => {
    expect(podeCobrarNaEquipe({ ...base, responsaveis: [{ valor: "pessoa:p1", voce: false }] })).toBe(false);
    expect(podeCobrarNaEquipe({ ...base, responsaveis: [{ valor: "pessoa:p1", voce: false }, externo] })).toBe(true);
  });
});

describe("cobrar responsável: evento na linha do tempo", () => {
  it("a cobrança aparece como \"Cobrança enviada\" com \"Para <nome>\", sem antes nem depois", () => {
    const evento = eventoDoHistorico({ id: "h1", evento: "COBRANCA", autorNome: "Talita", antes: null, depois: "Carlos Souza", motivo: null, criadoEm: hoje, subtarefaTitulo: "Foto" });
    expect(evento).toMatchObject({ rotulo: "Cobrança enviada", detalhe: "Para Carlos Souza", antes: null, depois: null, autorNome: "Talita", contexto: "subtarefa Foto" });
  });
});
