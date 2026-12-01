import { describe, expect, it } from "vitest";
import { LIMITE_NOME_DA_TAREFA, STATUS_INTERMEDIARIOS_DO_INTERNO, statusIntermediario, validarNomeDaTarefa } from "@/lib/escrita-do-interno";

describe("escrita do colaborador interno: regras puras", () => {
  it("o nome da tarefa perde os espaços das pontas e precisa ter de 1 a 200 caracteres", () => {
    expect(validarNomeDaTarefa("  Protocolar renovação  ")).toBe("Protocolar renovação");
    expect(validarNomeDaTarefa("x".repeat(LIMITE_NOME_DA_TAREFA))).toHaveLength(LIMITE_NOME_DA_TAREFA);
    expect(() => validarNomeDaTarefa("   ")).toThrow("Informe o nome da tarefa.");
    expect(() => validarNomeDaTarefa("x".repeat(LIMITE_NOME_DA_TAREFA + 1))).toThrow("até 200 caracteres");
  });

  it("os status que o interno escolhe são os sete intermediários, nunca Concluído nem Cancelado", () => {
    expect([...STATUS_INTERMEDIARIOS_DO_INTERNO]).toEqual([
      "A_INICIAR", "EM_ANDAMENTO", "AGUARDANDO_DOCUMENTO_CLIENTE", "VISITA_REUNIAO_AGENDADA", "PROTOCOLADO", "SOB_ANALISE_ORGAO_AMBIENTAL", "COM_EXIGENCIA_A_CUMPRIR",
    ]);
    for (const status of STATUS_INTERMEDIARIOS_DO_INTERNO) expect(statusIntermediario(status)).toBe(status);
    expect(statusIntermediario(undefined)).toBe("A_INICIAR");
    expect(statusIntermediario("")).toBe("A_INICIAR");
    for (const invalido of ["CONCLUIDO", "CANCELADO", "Em andamento", "qualquer"]) {
      expect(() => statusIntermediario(invalido), invalido).toThrow("Escolha um status válido para a tarefa.");
    }
  });
});
