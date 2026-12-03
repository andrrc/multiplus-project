import { describe, expect, it } from "vitest";
import { janelaDoResumoMensal, primeiroDiaUtilDoMes } from "@/lib/resumo-mensal-regras";

describe("calendário do resumo mensal", () => {
  it.each([
    ["2026-08-01", "2026-08-03"], // sábado
    ["2026-02-01", "2026-02-02"], // domingo
    ["2027-01-01", "2027-01-04"], // Ano Novo na sexta-feira
    ["2026-05-01", "2026-05-04"], // Dia do Trabalho na sexta-feira
    ["2067-04-01", "2067-04-04"], // Sexta-Feira Santa em 1º de abril
    ["2026-11-01", "2026-11-03"], // domingo seguido de Finados
    ["2026-12-01", "2026-12-01"],
  ])("calcula a partir de %s", (inicio, diaUtil) => {
    expect(primeiroDiaUtilDoMes(new Date(inicio))).toEqual(new Date(diaUtil));
  });

  it("usa o dia de Brasília, o mês anterior e uma janela de 30 dias civis", () => {
    expect(janelaDoResumoMensal(new Date("2027-01-04T02:59:59Z"))).toBeNull();
    const janela = janelaDoResumoMensal(new Date("2027-01-04T11:00:00Z"));
    expect(janela).toMatchObject({
      mes: new Date("2026-12-01"),
      inicioDoMesAtual: new Date("2027-01-01"),
      diaDoEnvio: new Date("2027-01-04"),
      fimDaJanelaDePrazos: new Date("2027-02-03"),
    });
    expect(janelaDoResumoMensal(new Date("2027-01-05T11:00:00Z"))).toBeNull();
  });
});
