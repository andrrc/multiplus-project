import { describe, expect, it } from "vitest";
import { filtrarAgendaColaborador, interpretarTipoAgenda } from "@/lib/agenda-itens";

const item = (nome: string, extra: { status?: string; periodicidade?: string | null; cliente?: string; responsaveis?: Array<{ valor: string; voce: boolean }> } = {}) => ({
  nome,
  status: extra.status ?? "EM_ANDAMENTO",
  periodicidade: extra.periodicidade ?? null,
  projeto: { cliente: { id: extra.cliente ?? "c1" } },
  responsaveis: extra.responsaveis ?? [],
});

const meu = { valor: "usuario:eu", voce: true };
const colega = { valor: "usuario:colega", voce: false };
const itens = [
  item("minha tarefa", { responsaveis: [meu] }),
  item("tarefa do colega", { responsaveis: [colega], cliente: "c2" }),
  item("visita", { status: "VISITA_REUNIAO_AGENDADA", responsaveis: [colega] }),
  item("recorrente", { periodicidade: "MENSAL", responsaveis: [meu, colega] }),
  item("sem ninguém"),
];
const nomes = (lista: ReadonlyArray<{ nome: string }>) => lista.map((i) => i.nome);

describe("filtros da agenda do colaborador interno", () => {
  it("Só os meus traz os itens em que ele responde, sozinho ou com outra pessoa", () => {
    expect(nomes(filtrarAgendaColaborador(itens, { tipo: "meus" }))).toEqual(["minha tarefa", "recorrente"]);
  });

  it("Prazos tira visitas e reuniões; Visitas traz só elas; Recorrentes traz os itens de série", () => {
    expect(nomes(filtrarAgendaColaborador(itens, { tipo: "prazos" }))).not.toContain("visita");
    expect(nomes(filtrarAgendaColaborador(itens, { tipo: "visitas" }))).toEqual(["visita"]);
    expect(nomes(filtrarAgendaColaborador(itens, { tipo: "recorrentes" }))).toEqual(["recorrente"]);
  });

  it("cliente e responsável combinam com o tipo; 'sem' traz o item sem responsável", () => {
    expect(nomes(filtrarAgendaColaborador(itens, { tipo: "todos", clienteId: "c2" }))).toEqual(["tarefa do colega"]);
    expect(nomes(filtrarAgendaColaborador(itens, { tipo: "prazos", responsavel: "usuario:colega" }))).toEqual(["tarefa do colega", "recorrente"]);
    expect(nomes(filtrarAgendaColaborador(itens, { tipo: "todos", responsavel: "sem" }))).toEqual(["sem ninguém"]);
    expect(filtrarAgendaColaborador(itens, { tipo: "todos", responsavel: "usuario:desconhecido" })).toEqual([]);
  });

  it("tipo desconhecido, ausente ou repetido na URL vale Todos", () => {
    expect(interpretarTipoAgenda("meus")).toBe("meus");
    for (const valor of [undefined, "", "MEUS", "qualquer", ["meus", "meus"]]) expect(interpretarTipoAgenda(valor)).toBe("todos");
  });
});
