import { describe, expect, it } from "vitest";
import { formatarHoraVisita, horaVisitaDoFormulario, validarHoraParaStatusDaVisita, validarHoraVisita } from "@/lib/horario-visita";

describe("hora civil da visita", () => {
  it("distingue meia-noite, fim do dia, remoção e campo ausente", () => {
    expect(horaVisitaDoFormulario("00:00")).toBe(0);
    expect(horaVisitaDoFormulario("23:59")).toBe(1439);
    expect(horaVisitaDoFormulario("")).toBeNull();
    expect(horaVisitaDoFormulario(null)).toBeUndefined();
    expect(formatarHoraVisita(0)).toBe("00:00");
    expect(formatarHoraVisita(847)).toBe("14:07");
    expect(formatarHoraVisita(null)).toBeNull();
  });

  it.each(["24:00", "07:60", "9:00", "09:00:00", "09:00\n"])("recusa o texto inválido %j", (valor) => {
    expect(() => horaVisitaDoFormulario(valor)).toThrow("entre 00:00 e 23:59");
  });

  it("recusa números fracionários ou fora do dia e hora em tarefa comum", () => {
    for (const hora of [-1, 1440, 12.5, NaN]) expect(() => validarHoraVisita(hora)).toThrow("entre 00:00 e 23:59");
    expect(() => validarHoraParaStatusDaVisita(0, "A_INICIAR")).toThrow("visita ou reunião agendada");
  });
});
