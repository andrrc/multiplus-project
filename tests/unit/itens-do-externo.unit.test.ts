import { describe, expect, it } from "vitest";
import { organizarItensDoExterno, selecionarOcorrenciasAtribuidas } from "@/lib/itens-do-externo-regras";
import type { ItemDoExterno } from "@/lib/itens-do-externo";

const hoje = new Date("2026-12-17T15:00:00Z");
const ontem = new Date("2026-12-16T00:00:00Z");
const item = (id: string, campos: Partial<ItemDoExterno> = {}): ItemDoExterno => ({
  id, tarefaId: "tarefa", tipo: "SUBTAREFA", nome: id, contexto: "Tarefa", prazo: ontem, status: "EM_ANDAMENTO",
  periodicidade: null, comprovanteExigido: false, comprovanteQuantidade: null, situacaoEnvio: "para_enviar",
  emConferenciaDesde: null, quantidadeEnviada: 0, motivoDevolucao: null, ...campos,
});

it("seleciona a ocorrência com primeiro vencimento por série e preserva itens sem série", () => {
  const depois = new Date("2026-12-18T00:00:00Z");
  const itens = [
    { id: "c-vencimento-posterior", prazo: depois, serieId: "mensal" },
    { id: "b-empate", prazo: ontem, serieId: "mensal" },
    { id: "d-sem-prazo-da-serie", prazo: null, serieId: "mensal" },
    { id: "a-primeira", prazo: ontem, serieId: "mensal" },
    { id: "e-outra-serie", prazo: ontem, serieId: "trimestral" },
    { id: "f-legada", prazo: depois, serieId: null },
    { id: "g-sem-prazo", prazo: null, serieId: null },
  ];

  expect(selecionarOcorrenciasAtribuidas(itens).map(({ id }) => id))
    .toEqual(["a-primeira", "e-outra-serie", "f-legada", "g-sem-prazo"]);
});

describe("resumo da lista de trabalho do externo", () => {
  it("conta tarefa e subtarefas separadamente e só pausa o prazo de um envio com arquivos", () => {
    const tarefa = item("tarefa", { tipo: "TAREFA", prazo: new Date("2026-12-17T00:00:00Z") });
    const atrasada = item("atrasada");
    const devolvida = item("devolvida", { situacaoEnvio: "devolvida" });
    const comArquivo = item("com arquivo", { situacaoEnvio: "aguardando", emConferenciaDesde: hoje, quantidadeEnviada: 1 });
    const semArquivo = item("sem arquivo", { situacaoEnvio: "aguardando" });
    const semPrazo = item("sem prazo", { prazo: null });
    const concluida = item("concluída", { status: "CONCLUIDO", situacaoEnvio: "concluida" });
    const resumo = organizarItensDoExterno([tarefa, atrasada, devolvida, comArquivo, semArquivo, semPrazo, concluida], 5, hoje);

    expect(resumo.paraFazer).toEqual([tarefa, atrasada, semPrazo]);
    expect(resumo.devolvidas).toEqual([devolvida]);
    expect(resumo.aguardando).toEqual([comArquivo, semArquivo]);
    expect(resumo.concluidas).toEqual([concluida]);
    expect(resumo.atrasadas).toBe(3);
    expect(resumo.proximas).toBe(1);
  });
});
