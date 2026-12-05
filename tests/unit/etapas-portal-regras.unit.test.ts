/** Fase 5.3 — regras da trilha de etapas e do texto das atualizações do portal. */
import { describe, expect, it } from "vitest";
import { descreverAtualizacao, montarTrilha, seloDaEtapa, statusDaEtapa, type EtapaEntrada, type StatusEtapa } from "@/lib/etapas-portal-regras";

let sequencia = 0;
function etapa(status: StatusEtapa, extra: Partial<EtapaEntrada> = {}): EtapaEntrada {
  sequencia += 1;
  return { id: `e${sequencia}`, nome: `Etapa ${sequencia}`, status, prazo: null, concluidaEm: null, responsavelExterno: false, responsavelNome: null, ...extra };
}

describe("selo de com quem a etapa está", () => {
  it.each([
    ["AGUARDANDO_DOCUMENTO_CLIENTE", false, "EMPRESA"],
    ["EM_ANDAMENTO", true, "EMPRESA"],
    ["SOB_ANALISE_ORGAO_AMBIENTAL", false, "ORGAO"],
    // Fase 5.3c: o protocolado já está no órgão.
    ["PROTOCOLADO", false, "ORGAO"],
    ["PROTOCOLADO", true, "EMPRESA"],
    ["COM_EXIGENCIA_A_CUMPRIR", false, "MULTIPLUS"],
    ["VISITA_REUNIAO_AGENDADA", false, "MULTIPLUS"],
    ["A_INICIAR", false, "MULTIPLUS"],
    ["CONCLUIDO", true, null],
  ] as const)("%s com responsável externo=%s → %s", (status, responsavelExterno, selo) => {
    expect(seloDaEtapa({ status, responsavelExterno })).toBe(selo);
  });

  it("responsável externo da empresa vence o órgão ambiental", () => {
    expect(seloDaEtapa({ status: "SOB_ANALISE_ORGAO_AMBIENTAL", responsavelExterno: true })).toBe("EMPRESA");
  });
});

describe("trilha", () => {
  it("projeto sem tarefas: trilha vazia, sem etapa atual", () => {
    expect(montarTrilha([])).toMatchObject({ modo: "vazia", total: 0, concluidas: 0, atual: null });
  });

  it("a etapa atual é a primeira não concluída, e a situação segue o selo", () => {
    const trilha = montarTrilha([
      etapa("CONCLUIDO"),
      etapa("AGUARDANDO_DOCUMENTO_CLIENTE"),
      etapa("A_INICIAR"),
      etapa("SOB_ANALISE_ORGAO_AMBIENTAL"),
    ]);
    expect(trilha.modo).toBe("trilha");
    expect(trilha.concluidas).toBe(1);
    expect(trilha.atual?.id).toBe(trilha.etapas[1].id);
    expect(trilha.etapas.map((e) => [e.atual, e.situacao])).toEqual([
      [false, "Concluída"],
      [true, "Com a sua empresa"],
      [false, "A seguir"],
      [false, "No órgão"],
    ]);
  });

  it("etapa atual com a Múltiplus fica em andamento, mesmo ainda a iniciar", () => {
    const trilha = montarTrilha([etapa("A_INICIAR"), etapa("A_INICIAR"), etapa("COM_EXIGENCIA_A_CUMPRIR"), etapa("PROTOCOLADO")]);
    expect(trilha.etapas.map((e) => e.situacao)).toEqual(["Em andamento", "A seguir", "Em andamento", "No órgão"]);
    expect(trilha.atual?.selo).toBe("MULTIPLUS");
  });

  it("tudo concluído: sem etapa atual", () => {
    expect(montarTrilha([etapa("CONCLUIDO"), etapa("CONCLUIDO")]).atual).toBeNull();
  });

  it("até 6 etapas é trilha; 7 ou mais vira resumo com a contagem", () => {
    expect(montarTrilha(Array.from({ length: 6 }, () => etapa("A_INICIAR"))).modo).toBe("trilha");
    const resumo = montarTrilha([...Array.from({ length: 3 }, () => etapa("CONCLUIDO")), ...Array.from({ length: 5 }, () => etapa("EM_ANDAMENTO"))]);
    expect(resumo).toMatchObject({ modo: "resumo", total: 8, concluidas: 3 });
    expect(resumo.atual?.id).toBe(resumo.etapas[3].id);
  });

  it("tarefa cancelada não entra na trilha", () => {
    const trilha = montarTrilha([etapa("CANCELADO"), etapa("EM_ANDAMENTO")]);
    expect(trilha.total).toBe(1);
  });
});

describe("status em texto vindo do banco", () => {
  it("converte o rótulo do enum na chave e recusa o desconhecido", () => {
    expect(statusDaEtapa("Sob análise do órgão ambiental")).toBe("SOB_ANALISE_ORGAO_AMBIENTAL");
    expect(statusDaEtapa("Concluído")).toBe("CONCLUIDO");
    expect(() => statusDaEtapa("Outro")).toThrow();
  });
});

describe("texto das atualizações", () => {
  const em = new Date("2026-12-04T12:00:00Z");
  it.each([
    [{ tipo: "ETAPA", titulo: "Protocolo" }, "Etapa concluída: Protocolo", null],
    [{ tipo: "PROJETO", titulo: "Em andamento" }, "Projeto em andamento", null],
    [{ tipo: "PROJETO", titulo: "Concluído" }, "Projeto concluído", null],
    [{ tipo: "DOCUMENTO", titulo: "Licença de operação" }, "Novo documento: Licença de operação", null],
    [{ tipo: "COMENTARIO", autor: "Talita", texto: "Protocolamos o pedido." }, "Talita", "Protocolamos o pedido."],
  ])("%o", (linha, titulo, texto) => {
    expect(descreverAtualizacao({ titulo: null, autor: null, texto: null, em, ...linha })).toEqual({ tipo: linha.tipo, em, titulo, texto });
  });

  it("tipo desconhecido não é mostrado", () => {
    expect(descreverAtualizacao({ tipo: "COBRANCA", em, titulo: "x", autor: null, texto: null })).toBeNull();
  });
});
