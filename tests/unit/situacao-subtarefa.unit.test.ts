/** Fase 7: a subtarefa nasce "A iniciar"; "A iniciar" e "Em andamento" contam como aberta, e só a primeira pode ser começada. */
import { describe, expect, it } from "vitest";
import { StatusSubtarefa } from "@prisma/client";
import { podeComecarSubtarefa, ROTULO_SITUACAO_SUBTAREFA, SITUACOES_ABERTAS_SUBTAREFA, subtarefaAberta } from "@/lib/situacao-subtarefa";
import { aguardaOutrasPessoas } from "@/lib/aguardando-outras-pessoas";
import { contarMinhasPendencias } from "@/lib/lista-meus-projetos";
import { STATUS_SUBTAREFA } from "@/lib/exportacao-pdf-tarefas";

describe("situação da subtarefa", () => {
  it("o enum tem A_INICIAR antes de EM_ANDAMENTO, e cada situação tem rótulo", () => {
    expect(Object.values(StatusSubtarefa)).toEqual(["A_INICIAR", "EM_ANDAMENTO", "CONCLUIDO", "CANCELADO"]);
    expect(ROTULO_SITUACAO_SUBTAREFA).toEqual({ A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluída", CANCELADO: "Cancelada" });
    expect(STATUS_SUBTAREFA.A_INICIAR).toBe("A iniciar");
  });

  it("aberta é A iniciar ou Em andamento", () => {
    expect(SITUACOES_ABERTAS_SUBTAREFA).toEqual(["A_INICIAR", "EM_ANDAMENTO"]);
    expect(subtarefaAberta("A_INICIAR")).toBe(true);
    expect(subtarefaAberta("EM_ANDAMENTO")).toBe(true);
    expect(subtarefaAberta("CONCLUIDO")).toBe(false);
    expect(subtarefaAberta("CANCELADO")).toBe(false);
    expect(subtarefaAberta(null)).toBe(false);
    expect(subtarefaAberta(undefined)).toBe(false);
  });

  it("Começar só vale para subtarefa ativa, A iniciar, com a tarefa aberta", () => {
    expect(podeComecarSubtarefa({ ativo: true, status: "A_INICIAR" }, false)).toBe(true);
    expect(podeComecarSubtarefa({ ativo: true, status: "EM_ANDAMENTO" }, false)).toBe(false);
    expect(podeComecarSubtarefa({ ativo: true, status: "CONCLUIDO" }, false)).toBe(false);
    expect(podeComecarSubtarefa({ ativo: false, status: "A_INICIAR" }, false)).toBe(false);
    expect(podeComecarSubtarefa({ ativo: true, status: "A_INICIAR" }, true)).toBe(false);
  });
});

describe("regras que contam subtarefa aberta", () => {
  it("subtarefa A iniciar de outra pessoa deixa a tarefa aguardando outras pessoas", () => {
    const tarefa = {
      ativo: true,
      status: "EM_ANDAMENTO",
      solicitacoesConclusao: [],
      subtarefas: [{ ativo: true, status: "A_INICIAR", atribuidoAId: null, atribuidoAUsuarioId: "outra", solicitacoesConclusao: [] }],
    } as unknown as Parameters<typeof aguardaOutrasPessoas>[0];
    expect(aguardaOutrasPessoas(tarefa, { usuarioId: "eu", pessoaEnvolvidaId: null })).toBe(true);
  });

  it("subtarefa A iniciar vencida conta como pendência e atraso do colaborador", () => {
    const hoje = new Date("2026-12-03T12:00:00.000Z");
    const ontem = new Date("2026-12-02T00:00:00.000Z");
    const resultado = contarMinhasPendencias([], [{ ativo: true, status: "A_INICIAR", prazo: ontem, emConferenciaDesde: null }], hoje);
    expect(resultado).toEqual({ pendencias: 1, atrasadas: 1 });
  });
});
