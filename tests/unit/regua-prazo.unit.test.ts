/** Fase 6.1: regras puras da régua de avisos de prazo (src/lib/regua-prazo.ts). */
import { describe, expect, it } from "vitest";
import {
  chaveDoMarco, deveExecutarAgora, ehAvisoDeEscalada, fraseDosAvisosDePrazo, horaEmSaoPaulo, marcosDoDia, REGUA_PADRAO, textoDoAviso, validarConfiguracaoDaRegua,
} from "@/lib/regua-prazo";

const regua = REGUA_PADRAO; // antecedência 7, véspera ligada, atraso a cada 3, escalada após 3

describe("marcosDoDia", () => {
  it("fora da janela não há aviso; dentro dela, o primeiro aviso", () => {
    expect(marcosDoDia(8, 7, regua)).toEqual([]);
    expect(marcosDoDia(7, 7, regua)).toEqual([{ tipo: "primeiro" }]);
    expect(marcosDoDia(2, 7, regua)).toEqual([{ tipo: "primeiro" }]);
  });

  it("na véspera sai o lembrete; sem lembrete, a véspera ainda conta como janela do primeiro aviso", () => {
    expect(marcosDoDia(1, 7, regua)).toEqual([{ tipo: "vespera" }]);
    expect(marcosDoDia(1, 7, { ...regua, lembreteVespera: false })).toEqual([{ tipo: "primeiro" }]);
    expect(marcosDoDia(1, 1, { ...regua, lembreteVespera: false })).toEqual([{ tipo: "primeiro" }]);
  });

  it("no dia do prazo não há aviso novo", () => {
    expect(marcosDoDia(0, 7, regua)).toEqual([]);
  });

  it("atraso: um ciclo a cada N dias a partir do 1º dia, e escalada só depois de N dias", () => {
    expect(marcosDoDia(-1, 7, regua)).toEqual([{ tipo: "atraso", ciclo: 0, diasDeAtraso: 1 }]);
    expect(marcosDoDia(-3, 7, regua)).toEqual([{ tipo: "atraso", ciclo: 0, diasDeAtraso: 3 }]);
    expect(marcosDoDia(-4, 7, regua)).toEqual([{ tipo: "atraso", ciclo: 1, diasDeAtraso: 4 }, { tipo: "escalada", diasDeAtraso: 4 }]);
    expect(marcosDoDia(-7, 7, regua)).toEqual([{ tipo: "atraso", ciclo: 2, diasDeAtraso: 7 }, { tipo: "escalada", diasDeAtraso: 7 }]);
    expect(marcosDoDia(-2, 7, { ...regua, avisoAtrasoACadaDias: 1, escalarAdminAposDias: 1 })).toEqual([
      { tipo: "atraso", ciclo: 1, diasDeAtraso: 2 }, { tipo: "escalada", diasDeAtraso: 2 },
    ]);
  });
});

describe("chaveDoMarco", () => {
  const prazo = new Date("2026-10-01T00:00:00.000Z");
  const item = { tipo: "SUBTAREFA" as const, id: "s1" };

  it("cada marco tem a sua chave; a do atraso muda por ciclo e a da escalada não", () => {
    expect(chaveDoMarco(item, prazo, { tipo: "primeiro" })).toBe("regua:SUBTAREFA:s1:2026-10-01:primeiro");
    expect(chaveDoMarco(item, prazo, { tipo: "vespera" })).toBe("regua:SUBTAREFA:s1:2026-10-01:vespera");
    expect(chaveDoMarco(item, prazo, { tipo: "atraso", ciclo: 2, diasDeAtraso: 7 })).toBe("regua:SUBTAREFA:s1:2026-10-01:atraso:2");
    expect(chaveDoMarco(item, prazo, { tipo: "escalada", diasDeAtraso: 4 })).toBe(chaveDoMarco(item, prazo, { tipo: "escalada", diasDeAtraso: 9 }));
  });

  it("prorrogar o prazo muda a chave, e só a escalada é reconhecida como escalada", () => {
    const outroPrazo = new Date("2026-10-15T00:00:00.000Z");
    expect(chaveDoMarco(item, prazo, { tipo: "primeiro" })).not.toBe(chaveDoMarco(item, outroPrazo, { tipo: "primeiro" }));
    expect(ehAvisoDeEscalada(`${chaveDoMarco(item, prazo, { tipo: "escalada", diasDeAtraso: 4 })}:usuario`)).toBe(true);
    expect(ehAvisoDeEscalada(`${chaveDoMarco(item, prazo, { tipo: "atraso", ciclo: 0, diasDeAtraso: 1 })}:usuario`)).toBe(false);
    expect(ehAvisoDeEscalada("escalada-inicial:2026-10-06:usuario")).toBe(false);
    expect(ehAvisoDeEscalada(null)).toBe(false);
  });
});

describe("horário do envio", () => {
  it("lê a hora em Brasília", () => {
    expect(horaEmSaoPaulo(new Date("2026-10-01T11:00:00.000Z"))).toBe(8);
    expect(horaEmSaoPaulo(new Date("2026-10-01T02:30:00.000Z"))).toBe(23);
    expect(horaEmSaoPaulo(new Date("2026-10-01T03:00:00.000Z"))).toBe(0);
  });

  it("roda a partir do horário e uma vez por dia de Brasília", () => {
    const horario = 8;
    expect(deveExecutarAgora({ horarioEnvio: horario, ultimoSucessoEm: null }, new Date("2026-10-01T10:59:00.000Z"))).toBe(false);
    expect(deveExecutarAgora({ horarioEnvio: horario, ultimoSucessoEm: null }, new Date("2026-10-01T11:00:00.000Z"))).toBe(true);
    const hojeCedo = new Date("2026-10-01T11:05:00.000Z");
    expect(deveExecutarAgora({ horarioEnvio: horario, ultimoSucessoEm: hojeCedo }, new Date("2026-10-01T20:00:00.000Z"))).toBe(false);
    // 23h em Brasília ainda é o mesmo dia, embora já seja o dia seguinte em UTC.
    expect(deveExecutarAgora({ horarioEnvio: horario, ultimoSucessoEm: hojeCedo }, new Date("2026-10-02T02:00:00.000Z"))).toBe(false);
    // Sucesso de ontem: roda hoje, a partir do horário (e tenta de novo na hora seguinte, se falhar).
    expect(deveExecutarAgora({ horarioEnvio: horario, ultimoSucessoEm: hojeCedo }, new Date("2026-10-02T11:00:00.000Z"))).toBe(true);
    expect(deveExecutarAgora({ horarioEnvio: 9, ultimoSucessoEm: hojeCedo }, new Date("2026-10-02T11:00:00.000Z"))).toBe(false);
  });
});

describe("textoDoAviso", () => {
  const prazo = new Date("2026-10-01T00:00:00.000Z");

  it("monta título e mensagem de cada marco, no singular e no plural", () => {
    expect(textoDoAviso({ tipo: "TAREFA", nome: "Outorga", prazo, marco: { tipo: "primeiro" } }))
      .toEqual({ titulo: "Prazo próximo: Outorga", mensagem: "A tarefa vence em 01/10/2026." });
    expect(textoDoAviso({ tipo: "SUBTAREFA", nome: "Coleta", prazo, marco: { tipo: "vespera" } }))
      .toEqual({ titulo: "Vence amanhã: Coleta", mensagem: "A subtarefa vence amanhã, 01/10/2026." });
    expect(textoDoAviso({ tipo: "TAREFA", nome: "Outorga", prazo, marco: { tipo: "atraso", ciclo: 0, diasDeAtraso: 1 } }).mensagem)
      .toBe("A tarefa venceu em 01/10/2026 e está atrasada há 1 dia.");
    expect(textoDoAviso({ tipo: "SUBTAREFA", nome: "Coleta", prazo, marco: { tipo: "escalada", diasDeAtraso: 4 }, responsavel: "Ana" }))
      .toEqual({ titulo: "Atrasada há 4 dias: Coleta", mensagem: "A subtarefa venceu em 01/10/2026. Responsável: Ana." });
  });
});

describe("fraseDosAvisosDePrazo", () => {
  it("usa os valores configurados nas Instruções do externo", () => {
    expect(fraseDosAvisosDePrazo(REGUA_PADRAO)).toBe("Os avisos podem chegar quando uma tarefa ou subtarefa é atribuída a você, 7 dias antes do prazo (ou com a antecedência definida na tarefa) e na véspera. Em caso de atraso, o aviso é enviado no primeiro dia e se repete a cada 3 dias.");
    expect(fraseDosAvisosDePrazo({ antecedenciaPadrao: 1, lembreteVespera: false, avisoAtrasoACadaDias: 1, escalarAdminAposDias: 3 }))
      .toBe("Os avisos podem chegar quando uma tarefa ou subtarefa é atribuída a você, 1 dia antes do prazo (ou com a antecedência definida na tarefa). Em caso de atraso, o aviso é enviado no primeiro dia e se repete todo dia.");
  });
});

describe("validarConfiguracaoDaRegua", () => {
  const valida = { ...REGUA_PADRAO, horarioEnvio: 8 };

  it("aceita os limites e recusa o que está fora deles", () => {
    expect(validarConfiguracaoDaRegua(valida)).toBeNull();
    expect(validarConfiguracaoDaRegua({ ...valida, antecedenciaPadrao: 60, avisoAtrasoACadaDias: 30, escalarAdminAposDias: 60, horarioEnvio: 7 })).toBeNull();
    expect(validarConfiguracaoDaRegua({ ...valida, antecedenciaPadrao: 61 })).toMatch(/primeiro aviso/);
    expect(validarConfiguracaoDaRegua({ ...valida, avisoAtrasoACadaDias: 0 })).toMatch(/aviso de atraso/);
    expect(validarConfiguracaoDaRegua({ ...valida, escalarAdminAposDias: Number.NaN })).toMatch(/escalada/);
    expect(validarConfiguracaoDaRegua({ ...valida, horarioEnvio: 10 })).toMatch(/horário/);
  });
});
