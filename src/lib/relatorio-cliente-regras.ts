/**
 * Fase 5.4 — regras puras do relatório do cliente (docs/analises/fase5-4-relatorios.md, seção 3).
 * Sem banco: recebe os projetos já com a trilha de etapas, que vem das funções do portal.
 */
import type { StatusProjeto } from "@prisma/client";
import { dataDeHojeEmSaoPaulo, formatarDataHoraBrasilia } from "@/lib/datas";
import { LIMITE_ETAPAS_NA_TRILHA, type Selo, type TrilhaDeEtapas } from "@/lib/etapas-portal-regras";
import type { Pendencia, SituacaoGeral } from "@/lib/painel-cliente-regras";

const DIA_MS = 86_400_000;

/** Decisão 3a: janela dos próximos vencimentos. */
export const DIAS_PROXIMOS_VENCIMENTOS = 90;

export const PERIODOS_RELATORIO = ["mes-atual", "mes-anterior", "trimestre", "ano"] as const;
export type PeriodoRelatorio = (typeof PERIODOS_RELATORIO)[number];

/** As 5 seções do protótipo, na ordem do relatório; "situacao" e "pendencias" vieram com a 5.3b-1. */
export const SECOES_RELATORIO = ["situacao", "projetos", "pendencias", "entregas", "vencimentos"] as const;
export type SecaoRelatorio = (typeof SECOES_RELATORIO)[number];

export const ROTULO_SECAO: Record<SecaoRelatorio, string> = {
  situacao: "Situação geral",
  projetos: "Projetos e etapas",
  pendencias: "Pendências da empresa",
  entregas: "Entregas do período",
  vencimentos: "Próximos vencimentos",
};

const primeiro = (valor: string | string[] | null | undefined) => (Array.isArray(valor) ? valor[0] : valor) ?? undefined;

export function interpretarPeriodo(valor: string | string[] | null | undefined): PeriodoRelatorio {
  const texto = primeiro(valor);
  return PERIODOS_RELATORIO.find((periodo) => periodo === texto) ?? "mes-atual";
}

/**
 * Seções marcadas. Sem a montagem enviada (primeiro acesso), todas entram; com ela, só as marcadas, na ordem
 * fixa do relatório. Valores desconhecidos são ignorados.
 */
export function interpretarSecoes(valor: string | string[] | null | undefined, montado: boolean): SecaoRelatorio[] {
  if (!montado) return [...SECOES_RELATORIO];
  const marcadas = new Set(Array.isArray(valor) ? valor : valor ? [valor] : []);
  return SECOES_RELATORIO.filter((secao) => marcadas.has(secao));
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const maiuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
const mesEAno = (ano: number, mes: number) => `${MESES[mes]} de ${ano}`;

export type IntervaloRelatorio = {
  /** Primeiro dia civil (UTC meia-noite) incluído. */
  inicio: Date;
  /** Primeiro dia civil fora do intervalo. */
  fim: Date;
  rotulo: string;
};

/** Intervalo das entregas pelo dia de Brasília (seção 3.1). */
export function intervaloDoPeriodo(periodo: PeriodoRelatorio, agora: Date): IntervaloRelatorio {
  const hoje = new Date(dataDeHojeEmSaoPaulo(agora));
  const ano = hoje.getUTCFullYear();
  const mes = hoje.getUTCMonth();
  const amanha = new Date(hoje.getTime() + DIA_MS);
  switch (periodo) {
    case "mes-atual":
      return { inicio: new Date(Date.UTC(ano, mes, 1)), fim: amanha, rotulo: maiuscula(mesEAno(ano, mes)) };
    case "mes-anterior": {
      const inicio = new Date(Date.UTC(ano, mes - 1, 1));
      return { inicio, fim: new Date(Date.UTC(ano, mes, 1)), rotulo: maiuscula(mesEAno(inicio.getUTCFullYear(), inicio.getUTCMonth())) };
    }
    case "trimestre": {
      const inicio = new Date(Date.UTC(ano, mes - 3, 1));
      const ultimo = new Date(Date.UTC(ano, mes - 1, 1));
      const mesmoAno = inicio.getUTCFullYear() === ultimo.getUTCFullYear();
      const rotulo = mesmoAno
        ? `${maiuscula(MESES[inicio.getUTCMonth()])} a ${mesEAno(ultimo.getUTCFullYear(), ultimo.getUTCMonth())}`
        : `${maiuscula(mesEAno(inicio.getUTCFullYear(), inicio.getUTCMonth()))} a ${mesEAno(ultimo.getUTCFullYear(), ultimo.getUTCMonth())}`;
      return { inicio, fim: new Date(Date.UTC(ano, mes, 1)), rotulo };
    }
    case "ano":
      return { inicio: new Date(Date.UTC(ano, 0, 1)), fim: amanha, rotulo: `Ano de ${ano}` };
  }
}

/** Rótulos do seletor de período, com o mês por extenso como no protótipo. */
export function opcoesDePeriodo(agora: Date): Array<{ valor: PeriodoRelatorio; rotulo: string }> {
  const nomes: Record<PeriodoRelatorio, string> = {
    "mes-atual": "Mês atual",
    "mes-anterior": "Mês anterior",
    trimestre: "Último trimestre",
    ano: "Ano",
  };
  return PERIODOS_RELATORIO.map((valor) => {
    const { rotulo } = intervaloDoPeriodo(valor, agora);
    return { valor, rotulo: valor === "ano" ? rotulo : `${nomes[valor]} (${rotulo.toLocaleLowerCase("pt-BR")})` };
  });
}

export type ProjetoDoRelatorio = {
  id: string;
  nome: string;
  status: StatusProjeto;
  unidade: string | null;
  dataPrevistaConclusao: Date | null;
  trilha: TrilhaDeEtapas;
};

export type LinhaProjeto = { nome: string; unidade: string | null; etapa: string; comQuem: Selo | null; prazo: Date | null };
export type LinhaEntrega = { data: Date; etapa: string; projeto: string; unidade: string | null };
export type LinhaVencimento = { data: Date; item: string; projeto: string; unidade: string | null; comQuem: Selo | null; vencido: boolean };

const aberto = (status: StatusProjeto) => status === "A_INICIAR" || status === "EM_ANDAMENTO";

function etapaDoProjeto(trilha: TrilhaDeEtapas): string {
  if (trilha.total === 0) return "Etapas ainda não definidas";
  if (trilha.total > LIMITE_ETAPAS_NA_TRILHA) {
    return `${trilha.concluidas} de ${trilha.total} entregas (${Math.round((trilha.concluidas / trilha.total) * 100)}%)`;
  }
  return trilha.atual?.nome ?? "Todas as etapas concluídas";
}

/** Seção "Projetos e etapas": projetos abertos, com a etapa atual e com quem ela está. */
export function linhasDeProjetos(projetos: ProjetoDoRelatorio[]): LinhaProjeto[] {
  return projetos.filter((projeto) => aberto(projeto.status)).map((projeto) => ({
    nome: projeto.nome,
    unidade: projeto.unidade,
    etapa: etapaDoProjeto(projeto.trilha),
    comQuem: projeto.trilha.atual?.selo ?? null,
    prazo: projeto.dataPrevistaConclusao,
  }));
}

/** Seção "Entregas do período": etapas concluídas com data no intervalo, da mais recente à mais antiga. */
export function linhasDeEntregas(projetos: ProjetoDoRelatorio[], intervalo: IntervaloRelatorio): LinhaEntrega[] {
  const linhas: LinhaEntrega[] = [];
  for (const projeto of projetos) {
    for (const etapa of projeto.trilha.etapas) {
      if (etapa.status !== "CONCLUIDO" || !etapa.concluidaEm) continue;
      const dia = new Date(dataDeHojeEmSaoPaulo(etapa.concluidaEm));
      if (dia >= intervalo.inicio && dia < intervalo.fim) {
        linhas.push({ data: dia, etapa: etapa.nome, projeto: projeto.nome, unidade: projeto.unidade });
      }
    }
  }
  return linhas.sort((a, b) => b.data.getTime() - a.data.getTime() || a.etapa.localeCompare(b.etapa, "pt-BR"));
}

/**
 * Seção "Próximos vencimentos": etapas abertas com prazo até 90 dias e a previsão de conclusão dos projetos
 * abertos. O que já venceu e continua aberto vai ao topo (seção 3.2).
 */
export function linhasDeVencimentos(projetos: ProjetoDoRelatorio[], agora: Date): LinhaVencimento[] {
  const hoje = dataDeHojeEmSaoPaulo(agora);
  const limite = hoje + DIAS_PROXIMOS_VENCIMENTOS * DIA_MS;
  const linhas: LinhaVencimento[] = [];
  const incluir = (data: Date | null, item: string, projeto: ProjetoDoRelatorio, comQuem: Selo | null) => {
    if (!data || data.getTime() >= limite) return;
    linhas.push({ data, item, projeto: projeto.nome, unidade: projeto.unidade, comQuem, vencido: data.getTime() < hoje });
  };
  for (const projeto of projetos.filter((p) => aberto(p.status))) {
    for (const etapa of projeto.trilha.etapas) {
      if (etapa.status !== "CONCLUIDO") incluir(etapa.prazo, etapa.nome, projeto, etapa.selo);
    }
    incluir(projeto.dataPrevistaConclusao, "Conclusão prevista do projeto", projeto, null);
  }
  return linhas.sort((a, b) => Number(b.vencido) - Number(a.vencido) || a.data.getTime() - b.data.getTime() || a.item.localeCompare(b.item, "pt-BR"));
}

/** Nome do arquivo do PDF, sem acento nem espaço. */
export function nomeDoArquivo(prefixo: string, empresa: string, complemento: string): string {
  const limpar = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${[prefixo, limpar(empresa), limpar(complemento)].filter(Boolean).join("-")}.pdf`;
}

export const AVISO_DOCUMENTOS_OFICIAIS = "Documento informativo; os documentos oficiais ficam na pasta da empresa no Google Drive.";

/** Rodapé do relatório (especificação 5.3): quem gerou, quando, e onde ficam os documentos oficiais. */
export function rodapeDoRelatorio(geradoPor: string, geradoEm: Date) {
  const [data, hora] = formatarDataHoraBrasilia(geradoEm).split(", ");
  return `Gerado em ${data} às ${hora} por ${geradoPor}, pelo Sistema de Gestão Múltiplus. ${AVISO_DOCUMENTOS_OFICIAIS}`;
}

const MESES_MAIUSCULOS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** "Novembro de 2026" a partir do mês civil guardado no resumo (AAAA-MM-DD). */
export function rotuloDoMes(mes: string | Date) {
  const data = typeof mes === "string" ? new Date(`${mes.slice(0, 10)}T00:00:00.000Z`) : mes;
  return `${MESES_MAIUSCULOS[data.getUTCMonth()]} de ${data.getUTCFullYear()}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Textos da folha como no protótipo cliente/03-relatorios (09/12/2026). Usados pela prévia e pelo PDF, para os dois
// saírem iguais.
// ---------------------------------------------------------------------------------------------------------------------

const ddmm = (data: Date) => `${String(data.getUTCDate()).padStart(2, "0")}/${String(data.getUTCMonth() + 1).padStart(2, "0")}`;

/** "01/12 a 09/12": os dias do período, ao lado do rótulo ("Dezembro de 2026 (01/12 a 09/12)"). */
export function faixaDoPeriodo(intervalo: Pick<IntervaloRelatorio, "inicio" | "fim">): string {
  const ultimo = new Date(intervalo.fim.getTime() - 86_400_000);
  return `${ddmm(intervalo.inicio)} a ${ddmm(ultimo)}`;
}

/** Data curta das listas de entregas e vencimentos ("09/11"), como no protótipo. */
export const diaEMes = ddmm;

export type QuadroDoRelatorio = { rotulo: string; valor: string };

/** Os quatro quadros da seção 1: obrigações em dia e as atrasadas por responsável, mais as que estão no órgão. */
export function quadrosDoRelatorio(situacao: SituacaoGeral): QuadroDoRelatorio[] {
  return [
    {
      rotulo: "Obrigações em dia",
      valor: situacao.total === 0 ? "Nenhuma em aberto" : `${situacao.emDia} de ${situacao.total} (${situacao.percentual ?? 100}%)`,
    },
    { rotulo: "Atrasadas com a empresa", valor: String(situacao.atrasadasComEmpresa) },
    { rotulo: "Atrasadas com a Múltiplus", valor: String(situacao.atrasadasComMultiplus) },
    { rotulo: "Em análise no órgão", valor: String(situacao.emAnaliseOrgao) },
  ];
}

const COM_QUEM_NA_TABELA: Record<Selo, string> = { EMPRESA: "Empresa", MULTIPLUS: "Múltiplus", ORGAO: "Órgão ambiental" };
const COM_QUEM_NA_LISTA: Record<Selo, string> = { EMPRESA: "empresa", MULTIPLUS: "Múltiplus", ORGAO: "órgão ambiental" };

/** Coluna "Com quem" da tabela de projetos: texto simples, sem selo. */
export function comQuemNaTabela(selo: Selo | null): string {
  return selo ? COM_QUEM_NA_TABELA[selo] : "—";
}

/** Complemento entre parênteses dos próximos vencimentos: "(Múltiplus)", "(empresa)". Sem selo, nada. */
export function comQuemNaLista(selo: Selo | null): string {
  return selo ? ` (${COM_QUEM_NA_LISTA[selo]})` : "";
}

/** "Carlos Souza (Manutenção)", com a unidade depois quando o relatório cobre várias: "Carlos Souza (Manutenção) · Tatuí". */
export function responsavelNoRelatorio(pendencia: Pick<Pendencia, "responsavel" | "cargo" | "unidade">, mostrarUnidade: boolean): string {
  const pessoa = pendencia.cargo ? `${pendencia.responsavel} (${pendencia.cargo})` : pendencia.responsavel;
  return mostrarUnidade && pendencia.unidade ? `${pessoa} · ${pendencia.unidade}` : pessoa;
}

/** Linha das entregas: "Treinamento realizado · Projeto (Tatuí)". O projeto fica, porque o nome da etapa sozinho pode não dizer de onde é. */
export function textoDaEntrega(linha: { etapa: string; projeto: string; unidade: string | null }, mostrarUnidade: boolean): string {
  return `${linha.etapa} · ${linha.projeto}${mostrarUnidade && linha.unidade ? ` (${linha.unidade})` : ""}`;
}

/** Linha dos vencimentos: "Inventário trimestral · Projeto (Múltiplus)". */
export function textoDoVencimento(linha: { item: string; projeto: string; comQuem: Selo | null }): string {
  return `${linha.item} · ${linha.projeto}${comQuemNaLista(linha.comQuem)}`;
}
