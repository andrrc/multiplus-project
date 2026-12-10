// Regras do detalhe da tarefa (protótipo 05-tarefa): recorrência, ícone da subtarefa, selo da conversa e ocorrências anteriores.
import { describe, expect, it } from "vitest";
import {
  anelDaSubtarefa, periodicidadeCurta, seloDaConversa, textoDaRecorrencia, textoDasOcorrenciasAnteriores,
} from "@/lib/tarefa-detalhe-regras";

const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

describe("recorrência", () => {
  it("diz quando a série volta, pelo dia de origem", () => {
    expect(textoDaRecorrencia("MENSAL", dia("2026-01-30"))).toBe("mensal, todo dia 30");
    expect(textoDaRecorrencia("TRIMESTRAL", dia("2026-03-15"))).toBe("trimestral, no dia 15");
    expect(textoDaRecorrencia("ANUAL", dia("2026-01-05"))).toBe("anual, todo 05/01");
    expect(textoDaRecorrencia("SEMANAL", dia("2026-12-07"), 1)).toBe("semanal, toda segunda-feira");
    expect(textoDaRecorrencia("SEMANAL", null, 6)).toBe("semanal, todo sábado");
    expect(textoDaRecorrencia("MENSAL", null)).toBe("mensal");
  });

  it("tem a forma curta do bloco Configuração", () => {
    expect(periodicidadeCurta("MENSAL", dia("2026-01-30"))).toBe("Mensal, dia 30");
    expect(periodicidadeCurta("ANUAL", dia("2026-01-05"))).toBe("Anual, 05/01");
    expect(periodicidadeCurta("SEMANAL", null, 3)).toBe("Semanal, quarta-feira");
    expect(periodicidadeCurta("SEMESTRAL", null)).toBe("Semestral");
  });
});

describe("ícone da subtarefa", () => {
  it("mostra o pedido de conclusão antes do status, e o fechado pelo status", () => {
    expect(anelDaSubtarefa("A_INICIAR", false)).toBe("a-iniciar");
    expect(anelDaSubtarefa("EM_ANDAMENTO", false)).toBe("andamento");
    expect(anelDaSubtarefa("PROTOCOLADO", false)).toBe("andamento");
    expect(anelDaSubtarefa("EM_ANDAMENTO", true)).toBe("conferencia");
    expect(anelDaSubtarefa("CONCLUIDO", true)).toBe("concluida");
    expect(anelDaSubtarefa("CANCELADO", false)).toBe("cancelada");
  });
});

describe("selo da conversa", () => {
  const msg = (doExterno: boolean, quando: string) => ({ doExterno, criadoEm: dia(quando) });

  it("olha a última mensagem da conversa com o responsável atual", () => {
    expect(seloDaConversa([])).toBeNull();
    expect(seloDaConversa([{ responsavel: true, mensagens: [msg(true, "2026-11-01"), msg(false, "2026-11-02")] }])).toBe("aguardando");
    expect(seloDaConversa([{ responsavel: true, mensagens: [msg(false, "2026-11-01"), msg(true, "2026-11-02")] }])).toBe("responder");
    expect(seloDaConversa([
      { responsavel: false, mensagens: [msg(true, "2026-11-05")] },
      { responsavel: true, mensagens: [msg(false, "2026-11-02")] },
    ])).toBe("aguardando");
    expect(seloDaConversa([{ responsavel: false, mensagens: [msg(true, "2026-11-05")] }])).toBeNull();
  });
});

describe("ocorrências anteriores", () => {
  it("resume as concluídas e os comprovantes, e some sem histórico", () => {
    expect(textoDasOcorrenciasAnteriores(0, 0)).toBeNull();
    expect(textoDasOcorrenciasAnteriores(1, 0)).toBe("Ocorrências anteriores: 1 concluída.");
    expect(textoDasOcorrenciasAnteriores(10, 29)).toBe("Ocorrências anteriores: 10 concluídas, com 29 comprovantes arquivados.");
    expect(textoDasOcorrenciasAnteriores(2, 1)).toBe("Ocorrências anteriores: 2 concluídas, com 1 comprovante arquivado.");
  });
});
