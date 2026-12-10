/** Fase 5.4 — períodos, seções e montagem das linhas do relatório do cliente. */
import { describe, expect, it } from "vitest";
import { montarTrilha, type EtapaEntrada, type StatusEtapa } from "@/lib/etapas-portal-regras";
import { perfilPodeAcessar, menuDoPerfil } from "@/lib/navegacao";
import {
  comQuemNaLista, comQuemNaTabela, diaEMes, faixaDoPeriodo, interpretarPeriodo, interpretarSecoes, intervaloDoPeriodo, linhasDeEntregas,
  linhasDeProjetos, linhasDeVencimentos, nomeDoArquivo, opcoesDePeriodo, quadrosDoRelatorio, responsavelNoRelatorio, rodapeDoRelatorio,
  rotuloDoMes, textoDaEntrega, textoDoVencimento, type ProjetoDoRelatorio,
} from "@/lib/relatorio-cliente-regras";

const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);
// 04/12/2026 às 10h em Brasília.
const AGORA = new Date("2026-12-04T13:00:00.000Z");

describe("período", () => {
  it.each([
    ["mes-atual", "2026-12-01", "2026-12-05", "Dezembro de 2026"],
    ["mes-anterior", "2026-11-01", "2026-12-01", "Novembro de 2026"],
    ["trimestre", "2026-09-01", "2026-12-01", "Setembro a novembro de 2026"],
    ["ano", "2026-01-01", "2026-12-05", "Ano de 2026"],
  ] as const)("%s", (periodo, inicio, fim, rotulo) => {
    expect(intervaloDoPeriodo(periodo, AGORA)).toEqual({ inicio: dia(inicio), fim: dia(fim), rotulo });
  });

  it("usa o dia de Brasília: 01/01 às 01h UTC ainda é 31/12", () => {
    const virada = new Date("2027-01-01T01:00:00.000Z");
    expect(intervaloDoPeriodo("mes-atual", virada).rotulo).toBe("Dezembro de 2026");
    expect(intervaloDoPeriodo("ano", virada).rotulo).toBe("Ano de 2026");
  });

  it("trimestre que atravessa o ano e mês anterior em janeiro", () => {
    const janeiro = new Date("2027-01-15T12:00:00.000Z");
    expect(intervaloDoPeriodo("trimestre", janeiro)).toMatchObject({ inicio: dia("2026-10-01"), fim: dia("2027-01-01"), rotulo: "Outubro a dezembro de 2026" });
    expect(intervaloDoPeriodo("trimestre", new Date("2027-02-10T12:00:00.000Z")).rotulo).toBe("Novembro de 2026 a janeiro de 2027");
    expect(intervaloDoPeriodo("mes-anterior", janeiro).rotulo).toBe("Dezembro de 2026");
  });

  it("valor desconhecido vira mês atual; as opções trazem o mês por extenso", () => {
    expect(interpretarPeriodo("semestre")).toBe("mes-atual");
    expect(interpretarPeriodo(["ano", "trimestre"])).toBe("ano");
    expect(opcoesDePeriodo(AGORA).map((opcao) => opcao.rotulo)).toEqual([
      "Mês atual (dezembro de 2026)", "Mês anterior (novembro de 2026)", "Último trimestre (setembro a novembro de 2026)", "Ano de 2026",
    ]);
  });
});

describe("seções", () => {
  it("primeiro acesso traz as 5; com a montagem enviada, só as marcadas, na ordem do relatório", () => {
    expect(interpretarSecoes(undefined, false)).toEqual(["situacao", "projetos", "pendencias", "entregas", "vencimentos"]);
    expect(interpretarSecoes(["vencimentos", "pendencias", "projetos", "inventada"], true)).toEqual(["projetos", "pendencias", "vencimentos"]);
    expect(interpretarSecoes(undefined, true)).toEqual([]);
  });
});

let sequencia = 0;
const etapa = (status: StatusEtapa, extra: Partial<EtapaEntrada> = {}): EtapaEntrada => ({
  id: `e${++sequencia}`, nome: `Etapa ${sequencia}`, status, prazo: null, concluidaEm: null, responsavelExterno: false, responsavelNome: null, ...extra,
});
const projeto = (nome: string, etapas: EtapaEntrada[], extra: Partial<ProjetoDoRelatorio> = {}): ProjetoDoRelatorio => ({
  id: nome, nome, status: "EM_ANDAMENTO", unidade: null, dataPrevistaConclusao: null, trilha: montarTrilha(etapas), ...extra,
});

describe("linhas do relatório", () => {
  it("projetos: só os abertos, com etapa atual e com quem; mais de 6 etapas viram contagem", () => {
    const linhas = linhasDeProjetos([
      projeto("Licença", [etapa("CONCLUIDO"), etapa("AGUARDANDO_DOCUMENTO_CLIENTE", { nome: "Laudos" })], { dataPrevistaConclusao: dia("2027-02-15") }),
      projeto("Gestão", [...Array.from({ length: 6 }, () => etapa("CONCLUIDO")), etapa("EM_ANDAMENTO"), etapa("A_INICIAR")]),
      projeto("Sem tarefas", []),
      projeto("Encerrado", [etapa("CONCLUIDO")], { status: "CONCLUIDO" }),
    ]);
    expect(linhas).toEqual([
      { nome: "Licença", unidade: null, etapa: "Laudos", comQuem: "EMPRESA", prazo: dia("2027-02-15") },
      { nome: "Gestão", unidade: null, etapa: "6 de 8 entregas (75%)", comQuem: "MULTIPLUS", prazo: null },
      { nome: "Sem tarefas", unidade: null, etapa: "Etapas ainda não definidas", comQuem: null, prazo: null },
    ]);
  });

  it("entregas: só as concluídas com data no período, pelo dia de Brasília, da mais recente para a mais antiga", () => {
    const projetos = [projeto("Licença", [
      etapa("CONCLUIDO", { nome: "Protocolo", concluidaEm: new Date("2026-11-20T15:00:00.000Z") }),
      // 01/12 às 01h UTC ainda é 30/11 em Brasília: entra em novembro.
      etapa("CONCLUIDO", { nome: "Visita", concluidaEm: new Date("2026-12-01T01:00:00.000Z") }),
      etapa("CONCLUIDO", { nome: "Dezembro", concluidaEm: new Date("2026-12-02T15:00:00.000Z") }),
      etapa("CONCLUIDO", { nome: "Sem data" }),
      etapa("EM_ANDAMENTO", { nome: "Aberta" }),
    ], { status: "CONCLUIDO", unidade: "Tatuí" })];
    const linhas = linhasDeEntregas(projetos, intervaloDoPeriodo("mes-anterior", AGORA));
    expect(linhas.map((linha) => [linha.etapa, linha.data.toISOString().slice(0, 10), linha.unidade])).toEqual([
      ["Visita", "2026-11-30", "Tatuí"],
      ["Protocolo", "2026-11-20", "Tatuí"],
    ]);
  });

  it("vencimentos: etapas abertas e previsão do projeto em até 90 dias; vencidos no topo", () => {
    const linhas = linhasDeVencimentos([
      projeto("Licença", [
        etapa("CONCLUIDO", { nome: "Feita", prazo: dia("2026-12-10") }),
        etapa("AGUARDANDO_DOCUMENTO_CLIENTE", { nome: "Laudos", prazo: dia("2026-11-26") }),
        etapa("SOB_ANALISE_ORGAO_AMBIENTAL", { nome: "Análise", prazo: dia("2026-12-20") }),
        etapa("A_INICIAR", { nome: "Hoje", prazo: dia("2026-12-04") }),
        etapa("A_INICIAR", { nome: "Longe", prazo: dia("2027-03-04") }),
      ], { dataPrevistaConclusao: dia("2027-01-15") }),
      projeto("Encerrado", [etapa("A_INICIAR", { prazo: dia("2026-12-10") })], { status: "CANCELADO" }),
    ], AGORA);
    expect(linhas.map((linha) => [linha.item, linha.vencido, linha.comQuem])).toEqual([
      ["Laudos", true, "EMPRESA"],
      ["Hoje", false, "MULTIPLUS"],
      ["Análise", false, "ORGAO"],
      ["Conclusão prevista do projeto", false, null],
    ]);
  });
});

describe("textos fixos", () => {
  it("nome do arquivo sem acento nem espaço", () => {
    expect(nomeDoArquivo("relatorio", "Indústria Alfa Ltda.", "Novembro de 2026")).toBe("relatorio-industria-alfa-ltda-novembro-de-2026.pdf");
  });

  it("rodapé com quem gerou e quando, em Brasília, e o mês do resumo", () => {
    expect(rodapeDoRelatorio("Marcos Lima", new Date("2026-11-07T17:32:00.000Z")))
      .toBe("Gerado em 07/11/2026 às 14:32 por Marcos Lima, pelo Sistema de Gestão Múltiplus. Documento informativo; os documentos oficiais ficam na pasta da empresa no Google Drive.");
    expect(rotuloDoMes("2026-10-01")).toBe("Outubro de 2026");
  });
});

describe("textos da folha, como no protótipo cliente/03-relatorios", () => {
  it("faixa do período com o último dia incluído", () => {
    expect(faixaDoPeriodo(intervaloDoPeriodo("mes-atual", AGORA))).toBe("01/12 a 04/12");
    expect(faixaDoPeriodo(intervaloDoPeriodo("mes-anterior", AGORA))).toBe("01/11 a 30/11");
    expect(diaEMes(dia("2026-11-09"))).toBe("09/11");
  });

  it("quatro quadros da situação geral, com o caso sem obrigações", () => {
    const situacao = { total: 8, emDia: 4, atrasadas: 4, percentual: 50, atrasadasComEmpresa: 3, atrasadasComMultiplus: 1, emAnaliseOrgao: 2 };
    expect(quadrosDoRelatorio(situacao)).toEqual([
      { rotulo: "Obrigações em dia", valor: "4 de 8 (50%)" },
      { rotulo: "Atrasadas com a empresa", valor: "3" },
      { rotulo: "Atrasadas com a Múltiplus", valor: "1" },
      { rotulo: "Em análise no órgão", valor: "2" },
    ]);
    const vazia = { total: 0, emDia: 0, atrasadas: 0, percentual: null, atrasadasComEmpresa: 0, atrasadasComMultiplus: 0, emAnaliseOrgao: 0 };
    expect(quadrosDoRelatorio(vazia)[0].valor).toBe("Nenhuma em aberto");
  });

  it("com quem em texto simples na tabela e entre parênteses na lista", () => {
    expect(["EMPRESA", "MULTIPLUS", "ORGAO", null].map((selo) => comQuemNaTabela(selo as never))).toEqual(["Empresa", "Múltiplus", "Órgão ambiental", "—"]);
    expect(["EMPRESA", "MULTIPLUS", null].map((selo) => comQuemNaLista(selo as never))).toEqual([" (empresa)", " (Múltiplus)", ""]);
  });

  it("responsável com o cargo entre parênteses e a unidade só quando há várias", () => {
    const pendencia = { responsavel: "Carlos Souza", cargo: "Manutenção", unidade: "Tatuí" };
    expect(responsavelNoRelatorio(pendencia, false)).toBe("Carlos Souza (Manutenção)");
    expect(responsavelNoRelatorio(pendencia, true)).toBe("Carlos Souza (Manutenção) · Tatuí");
    expect(responsavelNoRelatorio({ ...pendencia, cargo: null }, false)).toBe("Carlos Souza");
  });

  it("linhas das listas de entregas e vencimentos", () => {
    const entrega = { etapa: "Treinamento realizado", projeto: "PGRS", unidade: "Tatuí" };
    expect(textoDaEntrega(entrega, false)).toBe("Treinamento realizado · PGRS");
    expect(textoDaEntrega(entrega, true)).toBe("Treinamento realizado · PGRS (Tatuí)");
    expect(textoDoVencimento({ item: "Inventário trimestral", projeto: "PGRS", comQuem: "MULTIPLUS" })).toBe("Inventário trimestral · PGRS (Múltiplus)");
  });
});

describe("menu do cliente", () => {
  it("Relatórios aparece para o cliente e a rota é negada aos outros perfis", () => {
    expect(menuDoPerfil("CLIENTE").map((item) => item.href)).toContain("/portal/relatorios");
    expect(perfilPodeAcessar("CLIENTE", "/portal/relatorios")).toBe(true);
    for (const perfil of ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"] as const) {
      expect(perfilPodeAcessar(perfil, "/portal/relatorios")).toBe(false);
    }
  });
});
