import { describe, expect, it } from "vitest";
import {
  alvoDoItem, avisoDentroDaJanela, cortarTrecho, inicioDaJanelaDosAvisos, JANELA_DOS_AVISOS_DIAS, linhaDeContexto,
  perfilVeTrechoDoComentario, rotuloDoBotaoDoAviso, TAMANHO_DO_TRECHO,
} from "@/lib/avisos-contexto";

const agora = new Date("2026-12-03T15:00:00.000Z");
const diasAntes = (dias: number, base: Date = agora) => new Date(base.getTime() - dias * 24 * 60 * 60 * 1000);

describe("avisos com contexto: janela de 90 dias", () => {
  it("a janela é de 90 dias e o início é calculado a partir de agora", () => {
    expect(JANELA_DOS_AVISOS_DIAS).toBe(90);
    expect(inicioDaJanelaDosAvisos(agora).toISOString()).toBe("2026-09-04T15:00:00.000Z");
  });

  it("o aviso de 89 dias e o do limite exato aparecem; o de 91 dias não", () => {
    expect(avisoDentroDaJanela(diasAntes(89), agora)).toBe(true);
    expect(avisoDentroDaJanela(diasAntes(90), agora)).toBe(true);
    expect(avisoDentroDaJanela(diasAntes(91), agora)).toBe(false);
  });

  it("aviso de hoje e aviso com data no futuro (relógios diferentes) aparecem", () => {
    expect(avisoDentroDaJanela(agora, agora)).toBe(true);
    expect(avisoDentroDaJanela(new Date("2026-12-04T10:00:00.000Z"), agora)).toBe(true);
  });
});

describe("avisos com contexto: trecho do comentário", () => {
  it("texto curto fica como está, com espaços e quebras de linha reduzidos a um espaço", () => {
    expect(cortarTrecho("Enviei o laudo.")).toBe("Enviei o laudo.");
    expect(cortarTrecho("  Primeira linha\n\n   segunda\tlinha  ")).toBe("Primeira linha segunda linha");
  });

  it("texto de exatamente 140 caracteres não é cortado", () => {
    const texto = "a".repeat(TAMANHO_DO_TRECHO);
    expect(cortarTrecho(texto)).toBe(texto);
  });

  it("texto longo é cortado no fim de uma palavra, com reticências, sem passar de 140 caracteres", () => {
    const texto = Array.from({ length: 60 }, (_, i) => `palavra${i}`).join(" ");
    const trecho = cortarTrecho(texto);
    expect(trecho.length).toBeLessThanOrEqual(TAMANHO_DO_TRECHO);
    expect(trecho.endsWith("…")).toBe(true);
    // Nenhuma palavra fica pela metade: o que vem antes das reticências é uma sequência de palavras inteiras.
    const palavras = trecho.slice(0, -1).split(" ");
    expect(palavras.every((palavra) => /^palavra\d+$/.test(palavra))).toBe(true);
  });

  it("não deixa espaço nem vírgula antes das reticências", () => {
    const texto = `${"x".repeat(100)}, ${"y".repeat(60)}`;
    expect(cortarTrecho(texto)).toBe(`${"x".repeat(100)}…`);
  });

  it("uma palavra só, maior que o limite, é cortada no limite", () => {
    const trecho = cortarTrecho("z".repeat(300));
    expect(trecho).toBe(`${"z".repeat(TAMANHO_DO_TRECHO - 1)}…`);
    expect(Array.from(trecho)).toHaveLength(TAMANHO_DO_TRECHO);
  });

  it("conta caracteres e não pedaços de UTF-16: um emoji no corte não vira caractere quebrado", () => {
    const trecho = cortarTrecho("😀".repeat(200));
    expect(Array.from(trecho)).toHaveLength(TAMANHO_DO_TRECHO);
    expect(trecho).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });

  it("respeita um limite informado", () => {
    expect(cortarTrecho("um dois três quatro cinco", 12)).toBe("um dois…");
  });
});

describe("avisos com contexto: linha Cliente · Projeto", () => {
  it("junta cliente e projeto", () => {
    expect(linhaDeContexto("Indústria Alfa Ltda", "Gestão ambiental 2026")).toBe("Indústria Alfa Ltda · Gestão ambiental 2026");
  });

  it("mostra só o que foi possível ler e omite a linha quando nada foi", () => {
    expect(linhaDeContexto(null, "Gestão ambiental 2026")).toBe("Gestão ambiental 2026");
    expect(linhaDeContexto("Indústria Alfa Ltda", undefined)).toBe("Indústria Alfa Ltda");
    expect(linhaDeContexto(null, null)).toBeNull();
    expect(linhaDeContexto("  ", "")).toBeNull();
  });
});

describe("avisos com contexto: alvo do item", () => {
  it("o aviso de uma subtarefa aponta para a subtarefa; sem subtarefa, para a tarefa", () => {
    expect(alvoDoItem("t1", "s1")).toEqual({ tipo: "SUBTAREFA", id: "s1" });
    expect(alvoDoItem("t1", null)).toEqual({ tipo: "TAREFA", id: "t1" });
    expect(alvoDoItem("t1")).toEqual({ tipo: "TAREFA", id: "t1" });
  });
});

describe("avisos com contexto: quem vê o trecho do comentário", () => {
  it("administração e interno veem; externo e cliente nunca", () => {
    expect(perfilVeTrechoDoComentario("ADMIN")).toBe(true);
    expect(perfilVeTrechoDoComentario("ADMIN_INTERNO")).toBe(true);
    expect(perfilVeTrechoDoComentario("ADMIN_EXTERNO")).toBe(false);
    expect(perfilVeTrechoDoComentario("CLIENTE")).toBe(false);
  });
});

describe("avisos com contexto: rótulo do botão", () => {
  it("pedido de conclusão pendente com arquivos vira 'Ver comprovantes' para a administração e 'Conferir' para o interno", () => {
    const base = { evento: "CONCLUSAO_SOLICITADA" as const, pedidoPendenteComArquivos: true };
    expect(rotuloDoBotaoDoAviso({ ...base, perfil: "ADMIN" })).toBe("Ver comprovantes");
    expect(rotuloDoBotaoDoAviso({ ...base, perfil: "ADMIN_INTERNO" })).toBe("Conferir");
  });

  it("sem arquivos, já decidido ou de outro tipo, continua 'Abrir registro'", () => {
    expect(rotuloDoBotaoDoAviso({ evento: "CONCLUSAO_SOLICITADA", perfil: "ADMIN", pedidoPendenteComArquivos: false })).toBe("Abrir registro");
    expect(rotuloDoBotaoDoAviso({ evento: "NOVO_COMENTARIO", perfil: "ADMIN", pedidoPendenteComArquivos: true })).toBe("Abrir registro");
    expect(rotuloDoBotaoDoAviso({ evento: "COBRANCA", perfil: "ADMIN_INTERNO", pedidoPendenteComArquivos: false })).toBe("Abrir registro");
  });

  it("o externo vê só 'Abrir', em qualquer aviso; o cliente mantém 'Abrir registro'", () => {
    expect(rotuloDoBotaoDoAviso({ evento: "CONCLUSAO_SOLICITADA", perfil: "ADMIN_EXTERNO", pedidoPendenteComArquivos: true })).toBe("Abrir");
    expect(rotuloDoBotaoDoAviso({ evento: "COBRANCA", perfil: "ADMIN_EXTERNO", pedidoPendenteComArquivos: false })).toBe("Abrir");
    expect(rotuloDoBotaoDoAviso({ evento: "CONCLUSAO_SOLICITADA", perfil: "CLIENTE", pedidoPendenteComArquivos: true })).toBe("Abrir registro");
  });
});
