/**
 * Fase 5.3b-1 — regras puras do Painel completo do cliente (docs/analises/fase5-3b-painel-do-cliente.md, seção 3).
 * Sem banco: recebe as obrigações já lidas por `obrigacoes_portal` e os projetos com a trilha da 5.3. As mesmas
 * funções alimentam o Painel e as seções "Situação geral" e "Pendências da empresa" do relatório.
 */
import { calcularDiasRestantes, dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { seloDaEtapa, statusDaEtapa, type Selo } from "@/lib/etapas-portal-regras";
import { emConferenciaDesde, rotuloEnviadoEm } from "@/lib/prazo-em-conferencia";
import {
  linhasDeEntregas, linhasDeVencimentos, type LinhaEntrega, type LinhaVencimento, type ProjetoDoRelatorio,
} from "@/lib/relatorio-cliente-regras";

const DIA_MS = 86_400_000;

/** Seção 3.3: janela do "Feito nos últimos 30 dias" e itens mostrados em cada bloco da linha do tempo. */
export const DIAS_FEITO_RECENTE = 30;
export const LIMITE_ITENS_LINHA_DO_TEMPO = 8;

/** Rótulo do responsável quando o pedido é à própria empresa, sem colaborador da empresa no item (decisão 5a). */
export const RESPONSAVEL_DIRETORIA = "Diretoria";

export const NOTA_PRECISA_DE_VOCES =
  "Os responsáveis de setor enviam pelo próprio acesso ao sistema. Documentos pedidos à diretoria podem ser enviados ao seu consultor por e-mail ou WhatsApp.";

/** Uma linha de `obrigacoes_portal`, já com os tipos do Prisma. */
export type ObrigacaoEntrada = {
  tipo: "TAREFA" | "SUBTAREFA";
  id: string;
  nome: string;
  projetoId: string;
  projeto: string;
  unidade: string | null;
  prazo: Date | null;
  /** Rótulo do status no banco: o da tarefa ("Sob análise do órgão ambiental") ou o enum da subtarefa. */
  status: string;
  responsavelEmpresa: boolean;
  responsavelNome: string | null;
  responsavelCargo: string | null;
  pedidoPendenteEm: Date | null;
  pedidoPendenteArquivos: number | null;
};

export type Obrigacao = ObrigacaoEntrada & {
  comQuem: Selo;
  emAnaliseOrgao: boolean;
  emConferenciaDesde: Date | null;
  /** Dias até o prazo pelo dia de Brasília; negativo quando venceu e `null` sem prazo. */
  dias: number | null;
  atrasada: boolean;
};

/**
 * Com quem está (seção 3.1). A tarefa segue a regra da etapa (5.3). A subtarefa não tem status de órgão nem de
 * documento: é da empresa quando atribuída a um colaborador dela, e da Múltiplus nos demais casos.
 */
export function comQuemEsta(entrada: Pick<ObrigacaoEntrada, "tipo" | "status" | "responsavelEmpresa">): Selo {
  if (entrada.tipo === "SUBTAREFA") return entrada.responsavelEmpresa ? "EMPRESA" : "MULTIPLUS";
  return seloDaEtapa({ status: statusDaEtapa(entrada.status), responsavelExterno: entrada.responsavelEmpresa }) ?? "MULTIPLUS";
}

/** Rótulos de status da tarefa em que o processo já está no órgão ambiental. */
const STATUS_NO_ORGAO = new Set(["Protocolado", "Sob análise do órgão ambiental"]);

/**
 * Em dia ou atrasada (decisão 2a): conta como em dia o que está no prazo, sem prazo, em conferência de comprovante
 * (prazo pausado) ou no órgão ambiental (protocolado ou sob análise, Fase 5.3c), mesmo com o prazo vencido.
 */
export function classificarObrigacao(entrada: ObrigacaoEntrada, agora: Date): Obrigacao {
  const conferencia = emConferenciaDesde(entrada.pedidoPendenteEm
    ? [{ status: "PENDENTE", solicitadoEm: entrada.pedidoPendenteEm, quantidadeArquivos: entrada.pedidoPendenteArquivos ?? 0 }]
    : []);
  const emAnaliseOrgao = entrada.tipo === "TAREFA" && STATUS_NO_ORGAO.has(entrada.status);
  const dias = entrada.prazo ? calcularDiasRestantes(entrada.prazo, agora) : null;
  return {
    ...entrada,
    comQuem: comQuemEsta(entrada),
    emAnaliseOrgao,
    emConferenciaDesde: conferencia,
    dias,
    atrasada: dias !== null && dias < 0 && !conferencia && !emAnaliseOrgao,
  };
}

export type SituacaoGeral = {
  total: number;
  emDia: number;
  atrasadas: number;
  /** `null` sem obrigações abertas. */
  percentual: number | null;
  atrasadasComEmpresa: number;
  atrasadasComMultiplus: number;
  emAnaliseOrgao: number;
};

/** Anel e quadros por responsável (seção 3.1). */
export function situacaoGeral(obrigacoes: Obrigacao[]): SituacaoGeral {
  const atrasadas = obrigacoes.filter((item) => item.atrasada);
  const total = obrigacoes.length;
  return {
    total,
    emDia: total - atrasadas.length,
    atrasadas: atrasadas.length,
    percentual: total === 0 ? null : Math.round(((total - atrasadas.length) / total) * 100),
    atrasadasComEmpresa: atrasadas.filter((item) => item.comQuem === "EMPRESA").length,
    atrasadasComMultiplus: atrasadas.filter((item) => item.comQuem === "MULTIPLUS").length,
    emAnaliseOrgao: obrigacoes.filter((item) => item.emAnaliseOrgao).length,
  };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Frase sob o anel. */
export function fraseDaSituacao(situacao: SituacaoGeral): string {
  if (situacao.total === 0) return "Nenhuma obrigação em aberto.";
  if (situacao.atrasadas === 0) return "Nenhuma obrigação atrasada.";
  return `${plural(situacao.atrasadas, "atrasada", "atrasadas")}. Veja abaixo com quem está cada uma.`;
}

/** Texto de cada quadro por responsável. */
export function textoDoQuadro(quadro: "EMPRESA" | "MULTIPLUS" | "ORGAO", situacao: SituacaoGeral): string {
  if (quadro === "ORGAO") return situacao.emAnaliseOrgao ? "em análise, dentro do prazo" : "nada em análise";
  const n = quadro === "EMPRESA" ? situacao.atrasadasComEmpresa : situacao.atrasadasComMultiplus;
  return n === 0 ? "nenhuma atrasada" : n === 1 ? "atrasada" : "atrasadas";
}

export type SituacaoDaPendencia =
  | { tipo: "atrasado"; dias: number }
  | { tipo: "hoje" }
  | { tipo: "em"; dias: number }
  | { tipo: "enviado"; em: Date }
  | { tipo: "orgao" }
  | { tipo: "sem-prazo" };

export type Pendencia = {
  id: string;
  tipo: "TAREFA" | "SUBTAREFA";
  nome: string;
  projetoId: string;
  projeto: string;
  unidade: string | null;
  responsavel: string;
  cargo: string | null;
  prazo: Date | null;
  situacao: SituacaoDaPendencia;
};

function situacaoDaPendencia(item: Obrigacao): SituacaoDaPendencia {
  if (item.emConferenciaDesde) return { tipo: "enviado", em: item.emConferenciaDesde };
  // Sob análise do órgão, o prazo vencido não é atraso (decisão 2a): diz onde o item está.
  if (item.emAnaliseOrgao && (item.dias === null || item.dias < 0)) return { tipo: "orgao" };
  if (item.dias === null) return { tipo: "sem-prazo" };
  if (item.dias < 0) return { tipo: "atrasado", dias: -item.dias };
  if (item.dias === 0) return { tipo: "hoje" };
  return { tipo: "em", dias: item.dias };
}

export function rotuloDaPendencia(situacao: SituacaoDaPendencia): string {
  switch (situacao.tipo) {
    case "atrasado": return `Atrasado ${plural(situacao.dias, "dia", "dias")}`;
    case "hoje": return "Vence hoje";
    case "em": return `Em ${plural(situacao.dias, "dia", "dias")}`;
    case "enviado": return rotuloEnviadoEm(situacao.em);
    case "orgao": return "Em análise no órgão";
    case "sem-prazo": return "Sem prazo";
  }
}

/**
 * "Precisa de vocês" (seção 3.2): o que está com a empresa. Primeiro os atrasados, do mais antigo ao mais recente;
 * depois os demais por prazo; por último os sem prazo. Sem colaborador da empresa no item, o responsável é a diretoria.
 */
export function pendenciasDaEmpresa(obrigacoes: Obrigacao[]): Pendencia[] {
  const ordem = (item: Obrigacao) => (item.atrasada ? 0 : item.prazo ? 1 : 2);
  const daEmpresa = obrigacoes.filter((item) => item.comQuem === "EMPRESA");
  daEmpresa.sort((a, b) => ordem(a) - ordem(b)
    || (a.prazo?.getTime() ?? 0) - (b.prazo?.getTime() ?? 0)
    || a.nome.localeCompare(b.nome, "pt-BR")
    || a.id.localeCompare(b.id));
  return daEmpresa.map((item): Pendencia => ({
    id: item.id,
    tipo: item.tipo,
    nome: item.nome,
    projetoId: item.projetoId,
    projeto: item.projeto,
    unidade: item.unidade,
    responsavel: item.responsavelEmpresa && item.responsavelNome ? item.responsavelNome : RESPONSAVEL_DIRETORIA,
    cargo: item.responsavelEmpresa ? item.responsavelCargo?.trim() || null : null,
    prazo: item.prazo,
    situacao: situacaoDaPendencia(item),
  }));
}

/** "Próximos 90 dias" (seção 3.3): os vencimentos do relatório, sem os vencidos. */
export function proximosNoventaDias(projetos: ProjetoDoRelatorio[], agora: Date): LinhaVencimento[] {
  return linhasDeVencimentos(projetos, agora).filter((linha) => !linha.vencido);
}

/** "Feito nos últimos 30 dias" (seção 3.3): as entregas do relatório nos últimos 30 dias, contando hoje. */
export function feitoRecentemente(projetos: ProjetoDoRelatorio[], agora: Date): LinhaEntrega[] {
  const hoje = dataDeHojeEmSaoPaulo(agora);
  return linhasDeEntregas(projetos, {
    inicio: new Date(hoje - (DIAS_FEITO_RECENTE - 1) * DIA_MS),
    fim: new Date(hoje + DIA_MS),
    rotulo: `Últimos ${DIAS_FEITO_RECENTE} dias`,
  });
}

/** Corta a lista do bloco e diz quantos ficaram de fora ("e mais N"). */
export function limitarLinhaDoTempo<T>(itens: T[], limite = LIMITE_ITENS_LINHA_DO_TEMPO): { itens: T[]; restantes: number } {
  return { itens: itens.slice(0, limite), restantes: Math.max(itens.length - limite, 0) };
}

export type ConsultorEntrada = {
  geral: boolean;
  nome: string;
  cargo: string | null;
  email: string | null;
  telefone: string | null;
  projetoIds: string[];
};

/** Nomes dos consultores de cada projeto, para a linha "Responsável" do cartão (seção 3.4). */
export function responsaveisPorProjeto(consultores: ConsultorEntrada[]): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const consultor of consultores.filter((c) => !c.geral)) {
    for (const projetoId of consultor.projetoIds) mapa.set(projetoId, [...(mapa.get(projetoId) ?? []), consultor.nome]);
  }
  return mapa;
}

export type QuadroDaSituacao = { chave: "EMPRESA" | "MULTIPLUS" | "ORGAO"; rotulo: string; numero: number; texto: string };

/** Textos da situação geral, iguais no Painel, na prévia e no PDF do relatório. */
export function textosDaSituacao(situacao: SituacaoGeral): { titulo: string; frase: string; quadros: QuadroDaSituacao[] } {
  return {
    titulo: situacao.total === 0 ? "Nenhuma obrigação em aberto" : `${situacao.emDia} de ${situacao.total} obrigações em dia`,
    frase: fraseDaSituacao(situacao),
    quadros: [
      { chave: "EMPRESA", rotulo: "Com a sua empresa", numero: situacao.atrasadasComEmpresa, texto: textoDoQuadro("EMPRESA", situacao) },
      { chave: "MULTIPLUS", rotulo: "Com a Múltiplus", numero: situacao.atrasadasComMultiplus, texto: textoDoQuadro("MULTIPLUS", situacao) },
      { chave: "ORGAO", rotulo: "Com o órgão ambiental", numero: situacao.emAnaliseOrgao, texto: textoDoQuadro("ORGAO", situacao) },
    ],
  };
}

/** "Carlos Souza · Manutenção · Tatuí": responsável, setor (cargo) e, quando cabe, a unidade. */
export function descreverResponsavel(pendencia: Pick<Pendencia, "responsavel" | "cargo" | "unidade">, mostrarUnidade: boolean): string {
  return [pendencia.responsavel, pendencia.cargo, mostrarUnidade ? pendencia.unidade : null].filter(Boolean).join(" · ");
}

const horaBrasilia = (instante: Date) =>
  new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(instante);

/** "hoje às 14:20", "ontem às 17:05" ou "em 05/11/2026 às 09:30", no horário de Brasília (protótipo cliente/01-painel). */
export function atualizadoQuando(instante: Date, agora: Date = new Date()): string {
  const dias = Math.round((dataDeHojeEmSaoPaulo(agora) - dataDeHojeEmSaoPaulo(instante)) / DIA_MS);
  if (dias === 0) return `hoje às ${horaBrasilia(instante)}`;
  if (dias === 1) return `ontem às ${horaBrasilia(instante)}`;
  const data = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(instante);
  return `em ${data} às ${horaBrasilia(instante)}`;
}

/**
 * Subtítulo do Painel, como no protótipo: "Gestão ambiental da Indústria Alfa Ltda · todas as unidades · atualizado hoje
 * às 14:20". A parte da unidade só aparece quando a empresa tem unidades cadastradas.
 */
export function subtituloDoPainel(dados: {
  empresa: string | null; unidade: string | null; temUnidades: boolean; atualizacao: Date | null; agora?: Date;
}): string {
  const partes = [dados.empresa ? `Gestão ambiental da ${dados.empresa}` : "Gestão ambiental da sua empresa"];
  if (dados.temUnidades) partes.push(dados.unidade ? (/^unidade\b/i.test(dados.unidade.trim()) ? dados.unidade : `Unidade ${dados.unidade}`) : "todas as unidades");
  if (dados.atualizacao) partes.push(`atualizado ${atualizadoQuando(dados.atualizacao, dados.agora)}`);
  return partes.join(" · ");
}

const COM_QUEM_NA_LINHA_DO_TEMPO: Record<Selo, string> = { EMPRESA: "Sua empresa", MULTIPLUS: "Múltiplus", ORGAO: "Órgão ambiental" };

/** Linha abaixo do item em "Próximos 90 dias": com quem está, o projeto e, quando cabe, a unidade. */
export function metaDoVencimento(linha: Pick<LinhaVencimento, "comQuem" | "projeto" | "unidade">, mostrarUnidade: boolean): string {
  return [linha.comQuem ? COM_QUEM_NA_LINHA_DO_TEMPO[linha.comQuem] : null, linha.projeto, mostrarUnidade ? linha.unidade : null]
    .filter(Boolean).join(" · ");
}

/** Linha abaixo do item em "Precisa de vocês": responsável, setor, unidade (quando cabe) e o projeto. */
export function metaDaPendencia(pendencia: Pick<Pendencia, "responsavel" | "cargo" | "unidade" | "projeto">, mostrarUnidade: boolean): string {
  return [descreverResponsavel(pendencia, mostrarUnidade), pendencia.projeto].filter(Boolean).join(" · ");
}
