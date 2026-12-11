/** Fase 5.3b-1 — situação geral, "Precisa de vocês", linha do tempo e consultores do Painel do cliente. */
import { describe, expect, it } from "vitest";
import { montarTrilha, type EtapaEntrada, type StatusEtapa } from "@/lib/etapas-portal-regras";
import {
  atualizadoQuando, classificarObrigacao, comQuemEsta, descreverResponsavel, feitoRecentemente, limitarLinhaDoTempo, metaDaPendencia,
  metaDoVencimento, pendenciasDaEmpresa, subtituloDoPainel,
  proximosNoventaDias, responsaveisPorProjeto, rotuloDaPendencia, situacaoGeral, textosDaSituacao, type ObrigacaoEntrada,
} from "@/lib/painel-cliente-regras";
import type { ProjetoDoRelatorio } from "@/lib/relatorio-cliente-regras";

const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);
// 04/12/2026 às 10h em Brasília.
const AGORA = new Date("2026-12-04T13:00:00.000Z");

let sequencia = 0;
const obrigacao = (extra: Partial<ObrigacaoEntrada> = {}): ObrigacaoEntrada => ({
  tipo: "TAREFA", id: `o${++sequencia}`, nome: `Item ${sequencia}`, projetoId: "p1", projeto: "Licença", unidade: "Tatuí",
  prazo: null, status: "Em andamento", responsavelEmpresa: false, responsavelNome: null, responsavelCargo: null,
  pedidoPendenteEm: null, pedidoPendenteArquivos: null, ...extra,
});
const classificar = (extra: Partial<ObrigacaoEntrada>) => classificarObrigacao(obrigacao(extra), AGORA);

describe("com quem está", () => {
  it("tarefa segue a etapa da 5.3; subtarefa é da empresa só com colaborador dela", () => {
    expect(comQuemEsta({ tipo: "TAREFA", status: "Aguardando documento do cliente", responsavelEmpresa: false })).toBe("EMPRESA");
    expect(comQuemEsta({ tipo: "TAREFA", status: "Sob análise do órgão ambiental", responsavelEmpresa: false })).toBe("ORGAO");
    expect(comQuemEsta({ tipo: "TAREFA", status: "Protocolado", responsavelEmpresa: false })).toBe("ORGAO");
    expect(comQuemEsta({ tipo: "TAREFA", status: "Com exigência a cumprir", responsavelEmpresa: false })).toBe("MULTIPLUS");
    expect(comQuemEsta({ tipo: "TAREFA", status: "Em andamento", responsavelEmpresa: true })).toBe("EMPRESA");
    expect(comQuemEsta({ tipo: "SUBTAREFA", status: "EM_ANDAMENTO", responsavelEmpresa: true })).toBe("EMPRESA");
    expect(comQuemEsta({ tipo: "SUBTAREFA", status: "A_INICIAR", responsavelEmpresa: false })).toBe("MULTIPLUS");
  });
});

describe("em dia ou atrasada (decisão 2a)", () => {
  it("vencida conta atraso; no prazo, hoje e sem prazo ficam em dia", () => {
    expect(classificar({ prazo: dia("2026-12-03") })).toMatchObject({ atrasada: true, dias: -1 });
    expect(classificar({ prazo: dia("2026-12-04") })).toMatchObject({ atrasada: false, dias: 0 });
    expect(classificar({ prazo: null })).toMatchObject({ atrasada: false, dias: null });
  });

  it("em conferência de comprovante ou sob análise do órgão, o prazo vencido não é atraso", () => {
    const enviado = new Date("2026-11-28T15:00:00.000Z");
    expect(classificar({ prazo: dia("2026-11-20"), pedidoPendenteEm: enviado, pedidoPendenteArquivos: 2 })).toMatchObject({ atrasada: false, emConferenciaDesde: enviado });
    // Pedido sem arquivo não pausa o prazo, como nas outras telas.
    expect(classificar({ prazo: dia("2026-11-20"), pedidoPendenteEm: enviado, pedidoPendenteArquivos: 0 })).toMatchObject({ atrasada: true, emConferenciaDesde: null });
    expect(classificar({ prazo: dia("2026-11-20"), status: "Sob análise do órgão ambiental" })).toMatchObject({ atrasada: false, emAnaliseOrgao: true });
    // Fase 5.3c: o protocolado segue a regra do órgão; a exigência a cumprir continua contando atraso.
    expect(classificar({ prazo: dia("2026-11-20"), status: "Protocolado" })).toMatchObject({ atrasada: false, emAnaliseOrgao: true, comQuem: "ORGAO" });
    expect(classificar({ prazo: dia("2026-11-20"), status: "Com exigência a cumprir" })).toMatchObject({ atrasada: true, emAnaliseOrgao: false, comQuem: "MULTIPLUS" });
    // Só a tarefa tem o status do órgão.
    expect(classificar({ tipo: "SUBTAREFA", prazo: dia("2026-11-20"), status: "EM_ANDAMENTO" })).toMatchObject({ atrasada: true, emAnaliseOrgao: false });
  });

  it("situação geral: total, em dia, atrasadas por responsável e o que está no órgão", () => {
    const situacao = situacaoGeral([
      classificar({ prazo: dia("2026-11-01"), status: "Aguardando documento do cliente" }),
      classificar({ tipo: "SUBTAREFA", status: "EM_ANDAMENTO", prazo: dia("2026-11-15"), responsavelEmpresa: true }),
      classificar({ prazo: dia("2026-12-01") }),
      classificar({ prazo: dia("2026-11-10"), status: "Sob análise do órgão ambiental" }),
      classificar({ prazo: dia("2026-11-12"), status: "Protocolado" }),
      classificar({ prazo: dia("2027-01-10") }),
    ]);
    // O protocolado vencido entra no quadro do órgão e não no total de atrasadas: os quadros fecham com o total.
    expect(situacao).toEqual({ total: 6, emDia: 3, atrasadas: 3, percentual: 50, atrasadasComEmpresa: 2, atrasadasComMultiplus: 1, emAnaliseOrgao: 2 });
    expect(textosDaSituacao(situacao)).toEqual({
      titulo: "3 de 6 obrigações em dia",
      frase: "3 atrasadas. Veja abaixo com quem está cada uma.",
      quadros: [
        { chave: "EMPRESA", rotulo: "Com a sua empresa", numero: 2, texto: "atrasadas" },
        { chave: "MULTIPLUS", rotulo: "Com a Múltiplus", numero: 1, texto: "atrasada" },
        { chave: "ORGAO", rotulo: "Com o órgão ambiental", numero: 2, texto: "em análise, dentro do prazo" },
      ],
    });
  });

  it("sem obrigações, sem porcentagem; sem atraso, a frase diz que nada está atrasado", () => {
    expect(textosDaSituacao(situacaoGeral([]))).toMatchObject({ titulo: "Nenhuma obrigação em aberto", frase: "Nenhuma obrigação em aberto." });
    expect(situacaoGeral([]).percentual).toBeNull();
    const emDia = situacaoGeral([classificar({ prazo: dia("2027-01-01") })]);
    expect(textosDaSituacao(emDia)).toMatchObject({ titulo: "1 de 1 obrigações em dia", frase: "Nenhuma obrigação atrasada." });
    expect(textosDaSituacao(emDia).quadros.map((q) => q.texto)).toEqual(["nenhuma atrasada", "nenhuma atrasada", "nada em análise"]);
  });
});

describe("precisa de vocês", () => {
  it("só o que está com a empresa: atrasados primeiro, depois por prazo, sem prazo no fim; diretoria sem colaborador", () => {
    const enviado = new Date("2026-12-01T15:00:00.000Z");
    const pendencias = pendenciasDaEmpresa([
      classificar({ nome: "Com a Múltiplus", prazo: dia("2026-11-01") }),
      classificar({ nome: "Sem prazo", status: "Aguardando documento do cliente" }),
      classificar({ nome: "Daqui a 3 dias", prazo: dia("2026-12-07"), responsavelEmpresa: true, responsavelNome: "Ana Ribeiro", responsavelCargo: " Recursos humanos " }),
      classificar({ nome: "Atrasado 4", prazo: dia("2026-11-30"), tipo: "SUBTAREFA", status: "EM_ANDAMENTO", responsavelEmpresa: true, responsavelNome: "Carlos Souza", responsavelCargo: "Manutenção" }),
      classificar({ nome: "Atrasado 12", prazo: dia("2026-11-22"), status: "Aguardando documento do cliente" }),
      classificar({ nome: "Enviado", prazo: dia("2026-11-25"), responsavelEmpresa: true, responsavelNome: "Carlos Souza", pedidoPendenteEm: enviado, pedidoPendenteArquivos: 1 }),
      classificar({ nome: "Hoje", prazo: dia("2026-12-04"), status: "Aguardando documento do cliente" }),
    ]);
    expect(pendencias.map((p) => [p.nome, p.responsavel, p.cargo, rotuloDaPendencia(p.situacao)])).toEqual([
      ["Atrasado 12", "Diretoria", null, "Atrasado 12 dias"],
      ["Atrasado 4", "Carlos Souza", "Manutenção", "Atrasado 4 dias"],
      ["Enviado", "Carlos Souza", null, "Enviado em 01/12"],
      ["Hoje", "Diretoria", null, "Vence hoje"],
      ["Daqui a 3 dias", "Ana Ribeiro", "Recursos humanos", "Em 3 dias"],
      ["Sem prazo", "Diretoria", null, "Sem prazo"],
    ]);
  });

  it("tarefa do órgão com colaborador da empresa e prazo vencido diz onde está, sem atraso", () => {
    const [pendencia] = pendenciasDaEmpresa([classificar({ prazo: dia("2026-11-01"), status: "Sob análise do órgão ambiental", responsavelEmpresa: true, responsavelNome: "Carlos" })]);
    expect(rotuloDaPendencia(pendencia.situacao)).toBe("Em análise no órgão");
    expect(rotuloDaPendencia({ tipo: "atrasado", dias: 1 })).toBe("Atrasado 1 dia");
  });

  it("descrição do responsável com setor e, quando pedido, a unidade", () => {
    const pendencia = { responsavel: "Carlos Souza", cargo: "Manutenção", unidade: "Itapetininga" };
    expect(descreverResponsavel(pendencia, true)).toBe("Carlos Souza · Manutenção · Itapetininga");
    expect(descreverResponsavel({ ...pendencia, cargo: null }, false)).toBe("Carlos Souza");
  });
});

let etapaSeq = 0;
const etapa = (status: StatusEtapa, extra: Partial<EtapaEntrada> = {}): EtapaEntrada => ({
  id: `e${++etapaSeq}`, nome: `Etapa ${etapaSeq}`, status, prazo: null, concluidaEm: null, responsavelExterno: false, responsavelNome: null, ...extra,
});
const projeto = (etapas: EtapaEntrada[], extra: Partial<ProjetoDoRelatorio> = {}): ProjetoDoRelatorio => ({
  id: "p", nome: "Licença", status: "EM_ANDAMENTO", unidade: "Tatuí", dataPrevistaConclusao: null, trilha: montarTrilha(etapas), ...extra,
});

describe("linha do tempo", () => {
  it("próximos 90 dias sem os vencidos, com a unidade; feito nos últimos 30 dias contando hoje", () => {
    const projetos = [projeto([
      etapa("AGUARDANDO_DOCUMENTO_CLIENTE", { nome: "Vencida", prazo: dia("2026-11-30") }),
      etapa("EM_ANDAMENTO", { nome: "Inventário", prazo: dia("2026-12-09") }),
      etapa("A_INICIAR", { nome: "Longe", prazo: dia("2027-03-04") }),
      etapa("CONCLUIDO", { nome: "Há 29 dias", concluidaEm: new Date("2026-11-05T15:00:00.000Z") }),
      etapa("CONCLUIDO", { nome: "Há 30 dias", concluidaEm: new Date("2026-11-04T15:00:00.000Z") }),
      etapa("CONCLUIDO", { nome: "Hoje", concluidaEm: new Date("2026-12-04T12:00:00.000Z") }),
    ], { dataPrevistaConclusao: dia("2027-01-15") })];
    expect(proximosNoventaDias(projetos, AGORA).map((l) => [l.item, l.unidade, l.comQuem])).toEqual([
      ["Inventário", "Tatuí", "MULTIPLUS"],
      ["Conclusão prevista do projeto", "Tatuí", null],
    ]);
    expect(feitoRecentemente(projetos, AGORA).map((l) => l.etapa)).toEqual(["Hoje", "Há 29 dias"]);
  });

  it("corta em 8 e diz quantos ficaram de fora", () => {
    expect(limitarLinhaDoTempo(Array.from({ length: 11 }, (_, i) => i))).toEqual({ itens: [0, 1, 2, 3, 4, 5, 6, 7], restantes: 3 });
    expect(limitarLinhaDoTempo([1, 2])).toEqual({ itens: [1, 2], restantes: 0 });
  });
});

describe("consultores", () => {
  it("nomes por projeto, sem o contato geral", () => {
    const mapa = responsaveisPorProjeto([
      { geral: false, nome: "André Vieira", cargo: null, email: null, telefone: null, projetoIds: ["p1", "p2"] },
      { geral: false, nome: "Beatriz", cargo: null, email: null, telefone: null, projetoIds: ["p1"] },
      { geral: true, nome: "Múltiplus", cargo: null, email: null, telefone: null, projetoIds: [] },
    ]);
    expect(Object.fromEntries(mapa)).toEqual({ p1: ["André Vieira", "Beatriz"], p2: ["André Vieira"] });
  });
});

describe("textos do Painel como no protótipo (11/12/2026)", () => {
  it("diz quando houve a última atualização: hoje, ontem ou a data, no horário de Brasília", () => {
    expect(atualizadoQuando(new Date("2026-12-04T12:20:00.000Z"), AGORA)).toBe("hoje às 09:20");
    expect(atualizadoQuando(new Date("2026-12-03T23:05:00.000Z"), AGORA)).toBe("ontem às 20:05");
    expect(atualizadoQuando(new Date("2026-11-05T12:30:00.000Z"), AGORA)).toBe("em 05/11/2026 às 09:30");
  });

  it("monta o subtítulo com a empresa, a unidade só quando há unidades e a atualização", () => {
    const atualizacao = new Date("2026-12-04T12:20:00.000Z");
    expect(subtituloDoPainel({ empresa: "Indústria Alfa Ltda", unidade: null, temUnidades: true, atualizacao, agora: AGORA }))
      .toBe("Gestão ambiental da Indústria Alfa Ltda · todas as unidades · atualizado hoje às 09:20");
    expect(subtituloDoPainel({ empresa: "Indústria Alfa Ltda", unidade: "Tatuí", temUnidades: true, atualizacao: null, agora: AGORA }))
      .toBe("Gestão ambiental da Indústria Alfa Ltda · Unidade Tatuí");
    expect(subtituloDoPainel({ empresa: null, unidade: null, temUnidades: false, atualizacao: null })).toBe("Gestão ambiental da sua empresa");
  });

  it("escreve com quem está, o projeto e a unidade abaixo de cada vencimento", () => {
    expect(metaDoVencimento({ comQuem: "MULTIPLUS", projeto: "Gestão ambiental 2026", unidade: "Itapetininga" }, true))
      .toBe("Múltiplus · Gestão ambiental 2026 · Itapetininga");
    expect(metaDoVencimento({ comQuem: "EMPRESA", projeto: "LO", unidade: "Tatuí" }, false)).toBe("Sua empresa · LO");
    expect(metaDoVencimento({ comQuem: null, projeto: "LO", unidade: null }, true)).toBe("LO");
  });

  it("junta o projeto à linha do responsável em \"Precisa de vocês\"", () => {
    expect(metaDaPendencia({ responsavel: "Carlos Souza", cargo: "Manutenção", unidade: "Tatuí", projeto: "LO" }, true))
      .toBe("Carlos Souza · Manutenção · Tatuí · LO");
  });
});
