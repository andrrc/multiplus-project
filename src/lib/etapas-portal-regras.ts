/**
 * Fase 5.3 — regras puras da trilha de etapas e das atualizações do portal do cliente
 * (docs/analises/fase5-3-etapas-e-atualizacoes.md, seção 4). Sem banco: os dados chegam das funções
 * `etapas_portal` e `atualizacoes_portal`, que já limitam o que o cliente pode ver.
 */

/** Status da tarefa como o banco devolve em texto (rótulo do enum), convertido para a chave do Prisma. */
const STATUS_POR_ROTULO = {
  "A iniciar": "A_INICIAR",
  "Em andamento": "EM_ANDAMENTO",
  "Aguardando documento do cliente": "AGUARDANDO_DOCUMENTO_CLIENTE",
  "Visita/reunião agendada": "VISITA_REUNIAO_AGENDADA",
  Protocolado: "PROTOCOLADO",
  "Sob análise do órgão ambiental": "SOB_ANALISE_ORGAO_AMBIENTAL",
  "Com exigência a cumprir": "COM_EXIGENCIA_A_CUMPRIR",
  "Concluído": "CONCLUIDO",
  Cancelado: "CANCELADO",
} as const;

export type StatusEtapa = (typeof STATUS_POR_ROTULO)[keyof typeof STATUS_POR_ROTULO];

export function statusDaEtapa(rotulo: string): StatusEtapa {
  const status = STATUS_POR_ROTULO[rotulo as keyof typeof STATUS_POR_ROTULO];
  if (!status) throw new Error(`Status de tarefa desconhecido: ${rotulo}`);
  return status;
}

/** Mais etapas que isto viram "X de Y entregas concluídas" no lugar da trilha (gestão continuada). */
export const LIMITE_ETAPAS_NA_TRILHA = 6;

export type Selo = "EMPRESA" | "MULTIPLUS" | "ORGAO";

export const ROTULO_SELO: Record<Selo, string> = {
  EMPRESA: "Com a sua empresa",
  MULTIPLUS: "Com a Múltiplus",
  ORGAO: "Com o órgão ambiental",
};

export type SituacaoEtapa = "Concluída" | "Com a sua empresa" | "No órgão" | "Em andamento" | "A seguir";

export type EtapaEntrada = {
  id: string;
  nome: string;
  status: StatusEtapa;
  prazo: Date | null;
  concluidaEm: Date | null;
  responsavelExterno: boolean;
  responsavelNome: string | null;
};

export type Etapa = EtapaEntrada & { atual: boolean; selo: Selo | null; situacao: SituacaoEtapa };

export type TrilhaDeEtapas = {
  etapas: Etapa[];
  total: number;
  concluidas: number;
  /** Primeira etapa não concluída; nula quando todas estão concluídas ou não há etapas. */
  atual: Etapa | null;
  /** "vazia": sem tarefas; "trilha": até 6 etapas, passo a passo; "resumo": mais de 6, contagem e barra. */
  modo: "vazia" | "trilha" | "resumo";
};

/** Com quem a etapa está, pela tabela da especificação (3.3). Etapa concluída não tem selo. */
export function seloDaEtapa(etapa: Pick<EtapaEntrada, "status" | "responsavelExterno">): Selo | null {
  if (etapa.status === "CONCLUIDO" || etapa.status === "CANCELADO") return null;
  if (etapa.status === "AGUARDANDO_DOCUMENTO_CLIENTE" || etapa.responsavelExterno) return "EMPRESA";
  // Fase 5.3c (docs/analises/fase5-3c-protocolado-no-orgao.md): o protocolado já está no órgão, como o que está sob
  // análise. "Com exigência a cumprir" continua com a Múltiplus (decisão 5a da 5.3).
  if (etapa.status === "SOB_ANALISE_ORGAO_AMBIENTAL" || etapa.status === "PROTOCOLADO") return "ORGAO";
  return "MULTIPLUS";
}

function situacaoDaEtapa(status: StatusEtapa, selo: Selo | null, atual: boolean): SituacaoEtapa {
  if (status === "CONCLUIDO") return "Concluída";
  if (selo === "EMPRESA") return "Com a sua empresa";
  if (selo === "ORGAO") return "No órgão";
  // Uma etapa ainda não começada depois da atual está "a seguir"; as já em curso, mesmo fora de ordem, não.
  return !atual && status === "A_INICIAR" ? "A seguir" : "Em andamento";
}

/** Monta a trilha a partir das etapas já na ordem do banco (prazo, sem prazo ao final, e criação). */
export function montarTrilha(entradas: EtapaEntrada[]): TrilhaDeEtapas {
  const etapasValidas = entradas.filter((etapa) => etapa.status !== "CANCELADO");
  const indiceAtual = etapasValidas.findIndex((etapa) => etapa.status !== "CONCLUIDO");
  const etapas = etapasValidas.map((etapa, indice): Etapa => {
    const atual = indice === indiceAtual;
    const selo = seloDaEtapa(etapa);
    return { ...etapa, atual, selo, situacao: situacaoDaEtapa(etapa.status, selo, atual) };
  });
  const total = etapas.length;
  return {
    etapas,
    total,
    concluidas: etapas.filter((etapa) => etapa.status === "CONCLUIDO").length,
    atual: indiceAtual >= 0 ? etapas[indiceAtual] : null,
    modo: total === 0 ? "vazia" : total > LIMITE_ETAPAS_NA_TRILHA ? "resumo" : "trilha",
  };
}

export type TipoAtualizacao = "ETAPA" | "PROJETO" | "DOCUMENTO" | "COMENTARIO";

export type AtualizacaoEntrada = { tipo: string; em: Date; titulo: string | null; autor: string | null; texto: string | null };

export type Atualizacao = {
  tipo: TipoAtualizacao;
  em: Date;
  /** Frase mostrada ao cliente; no comentário, o nome do autor. */
  titulo: string;
  /** Só no comentário marcado "Visível ao cliente": o texto escrito. */
  texto: string | null;
};

/** Converte a linha da função do banco no texto da seção 4.2. Tipo desconhecido não é mostrado. */
export function descreverAtualizacao(linha: AtualizacaoEntrada): Atualizacao | null {
  const titulo = linha.titulo?.trim() ?? "";
  switch (linha.tipo) {
    case "ETAPA":
      return { tipo: "ETAPA", em: linha.em, titulo: `Etapa concluída: ${titulo}`, texto: null };
    case "PROJETO":
      return { tipo: "PROJETO", em: linha.em, titulo: `Projeto ${titulo.toLocaleLowerCase("pt-BR")}`, texto: null };
    case "DOCUMENTO":
      return { tipo: "DOCUMENTO", em: linha.em, titulo: `Novo documento: ${titulo}`, texto: null };
    case "COMENTARIO":
      return { tipo: "COMENTARIO", em: linha.em, titulo: linha.autor?.trim() || "Múltiplus", texto: linha.texto ?? "" };
    default:
      return null;
  }
}
