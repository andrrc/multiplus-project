/**
 * Linha do tempo do projeto e da tarefa (Fase 4a-2): os comentários e os eventos automáticos juntos, do mais novo para o mais antigo.
 *
 * Os eventos vêm de fontes que já existem e cada uma é lida pela política de leitura dela, então nada é copiado nem duplicado:
 * o histórico de alterações (`historico_itens`), os pedidos de conclusão e a decisão sobre eles (`solicitacoes_conclusao`),
 * os pedidos de prazo e impedimento (`pedidos_prazo`) e os documentos do projeto. Só a administração e o interno do projeto
 * leem os eventos; para os demais perfis a lista volta vazia. A conversa do externo com a Múltiplus (mensagens) fica de fora.
 * A junção, a ordem e o corte são funções puras, testadas sem banco.
 */
import type { Prisma } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { lerHistoricoDaTarefa, lerHistoricoDoProjeto, type EventoDoHistorico } from "@/lib/escrita-do-interno";

export type FiltroDaLinha = "tudo" | "comentarios" | "historico";
export const FILTROS_DA_LINHA: { valor: FiltroDaLinha; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Tudo" },
  { valor: "comentarios", rotulo: "Comentários" },
  { valor: "historico", rotulo: "Histórico" },
];

/** Quantos itens aparecem de cada vez, e o teto de quantos se pode pedir pela URL. */
export const LIMITE_INICIAL_DA_LINHA = 30;
export const LIMITE_MAXIMO_DA_LINHA = 300;

/** Um evento automático, já em texto pronto para a tela. */
export type EventoDaLinha = {
  id: string;
  rotulo: string;
  /** Onde aconteceu, quando não é no próprio item da página: "subtarefa X" ou "tarefa Y". */
  contexto: string | null;
  antes: string | null;
  depois: string | null;
  /** Complemento sem antes e depois, como o nome do documento ou a quantidade de comprovantes. */
  detalhe: string | null;
  motivo: string | null;
  /** Sem autor, o evento não mostra quem fez (documento adicionado não guarda o autor). */
  autorNome: string | null;
  criadoEm: Date;
};

export type ItemDaLinha<C extends { id: string; criadoEm: Date }> =
  | { tipo: "COMENTARIO"; id: string; criadoEm: Date; comentario: C }
  | { tipo: "EVENTO"; id: string; criadoEm: Date; evento: EventoDaLinha };

/** Aceita só os filtros conhecidos; qualquer outro valor da URL vira "tudo". */
export function filtroDaLinha(valor: string | undefined): FiltroDaLinha {
  return FILTROS_DA_LINHA.some((filtro) => filtro.valor === valor) ? (valor as FiltroDaLinha) : "tudo";
}

/** Limite pedido pela URL: inteiro entre o inicial e o máximo, senão o inicial. */
export function limiteDaLinha(valor: string | undefined): number {
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < LIMITE_INICIAL_DA_LINHA) return LIMITE_INICIAL_DA_LINHA;
  return Math.min(numero, LIMITE_MAXIMO_DA_LINHA);
}

/**
 * Junta comentários e eventos do mais novo para o mais antigo (empate: id maior primeiro), aplica o filtro e corta no limite.
 * `total` conta tudo o que o filtro deixa passar, para a tela dizer quantos faltam. Quando só os comentários mais novos
 * foram lidos, `totalDeComentarios` informa quantos existem ao todo.
 */
export function juntarLinhaDoTempo<C extends { id: string; criadoEm: Date }>(
  comentarios: C[],
  eventos: EventoDaLinha[],
  { filtro = "tudo", limite = LIMITE_INICIAL_DA_LINHA, totalDeComentarios = comentarios.length }: { filtro?: FiltroDaLinha; limite?: number; totalDeComentarios?: number } = {},
): { itens: ItemDaLinha<C>[]; total: number; temMais: boolean } {
  const itens: ItemDaLinha<C>[] = [];
  if (filtro !== "historico") for (const comentario of comentarios) itens.push({ tipo: "COMENTARIO", id: comentario.id, criadoEm: comentario.criadoEm, comentario });
  if (filtro !== "comentarios") for (const evento of eventos) itens.push({ tipo: "EVENTO", id: evento.id, criadoEm: evento.criadoEm, evento });
  itens.sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const total = (filtro !== "historico" ? totalDeComentarios : 0) + (filtro !== "comentarios" ? eventos.length : 0);
  return { itens: itens.slice(0, limite), total, temMais: total > limite };
}

const ROTULOS_DO_HISTORICO: Record<string, string> = {
  CRIADO: "Criada",
  DUPLICADO: "Duplicada",
  EDITADO: "Editada",
  PROPOSTA: "Proposta comercial",
  STATUS: "Status",
  PRAZO: "Prazo",
  RESPONSAVEL: "Responsável",
  CANCELADO: "Cancelada",
  ATIVADO: "Reativado",
  DESATIVADO: "Desativado",
  COBRANCA: "Cobrança enviada",
};

/** No projeto, criação e duplicação dizem o que aconteceu ("Projeto criado"), já que não há item a que o rótulo se refira. */
const ROTULOS_DO_PROJETO: Record<string, string> = { CRIADO: "Projeto criado", DUPLICADO: "Projeto duplicado de" };

const data = (valor: Date | null) => (valor ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(valor) : null);

export function eventoDoHistorico(historico: EventoDoHistorico, contexto: string | null = null): EventoDaLinha {
  // A cobrança guarda em "depois" o nome de quem foi cobrado: aparece como "Para <nome>", não como mudança de valor.
  const cobranca = historico.evento === "COBRANCA";
  return {
    id: `historico-${historico.id}`,
    rotulo: ROTULOS_DO_HISTORICO[historico.evento] ?? historico.evento,
    contexto: contexto ?? (historico.subtarefaTitulo ? `subtarefa ${historico.subtarefaTitulo}` : null),
    antes: cobranca ? null : historico.antes,
    depois: cobranca ? null : historico.depois,
    detalhe: cobranca && historico.depois ? `Para ${historico.depois}` : null,
    motivo: historico.motivo,
    autorNome: historico.autorNome,
    criadoEm: historico.criadoEm,
  };
}

export type SolicitacaoParaLinha = {
  id: string;
  status: "PENDENTE" | "APROVADA" | "REJEITADA" | "CANCELADA";
  solicitadoPorNome: string;
  solicitadoEm: Date;
  decididoPorNome: string | null;
  decididoEm: Date | null;
  comentarioDecisao: string | null;
  quantidadeArquivos: number;
};

/**
 * Pedido de conclusão e, depois, a decisão sobre ele. No projeto só entram as decisões (`soDecisoes`), para a linha do tempo
 * não se encher de pedidos intermediários das tarefas.
 */
export function eventosDaConclusao(solicitacao: SolicitacaoParaLinha, contexto: string | null = null, soDecisoes = false): EventoDaLinha[] {
  const eventos: EventoDaLinha[] = [];
  if (!soDecisoes) {
    const comprovantes = solicitacao.quantidadeArquivos > 0
      ? `${solicitacao.quantidadeArquivos} ${solicitacao.quantidadeArquivos === 1 ? "comprovante enviado" : "comprovantes enviados"}`
      : null;
    eventos.push({
      id: `conclusao-pedido-${solicitacao.id}`, rotulo: "Conclusão pedida", contexto, antes: null, depois: null, detalhe: comprovantes, motivo: null,
      autorNome: solicitacao.solicitadoPorNome, criadoEm: solicitacao.solicitadoEm,
    });
  }
  const decisao = {
    APROVADA: "Conclusão confirmada",
    REJEITADA: "Conclusão recusada",
    CANCELADA: "Pedido de conclusão retirado",
  }[solicitacao.status as "APROVADA" | "REJEITADA" | "CANCELADA"];
  if (decisao && (!soDecisoes || solicitacao.status !== "CANCELADA") && solicitacao.decididoEm) {
    eventos.push({
      id: `conclusao-decisao-${solicitacao.id}`, rotulo: decisao, contexto, antes: null, depois: null, detalhe: null,
      motivo: solicitacao.status === "REJEITADA" ? solicitacao.comentarioDecisao : null,
      autorNome: solicitacao.decididoPorNome, criadoEm: solicitacao.decididoEm,
    });
  }
  return eventos;
}

export type PedidoPrazoParaLinha = {
  id: string;
  tipo: "PRAZO" | "IMPEDIMENTO";
  status: "PENDENTE" | "APROVADO" | "RECUSADO" | "CANCELADO";
  solicitadoPorNome: string;
  solicitadoEm: Date;
  prazoAtual: Date | null;
  prazoNovo: Date | null;
  motivo: string;
  decididoPorNome: string | null;
  decididoEm: Date | null;
  respostaDecisao: string | null;
};

/** Pedido de prazo ou impedimento e, depois, a decisão. */
export function eventosDoPedidoDePrazo(pedido: PedidoPrazoParaLinha, contexto: string | null = null): EventoDaLinha[] {
  const impedimento = pedido.tipo === "IMPEDIMENTO";
  const eventos: EventoDaLinha[] = [{
    id: `prazo-pedido-${pedido.id}`, rotulo: impedimento ? "Impedimento informado" : "Novo prazo pedido", contexto,
    antes: impedimento ? null : data(pedido.prazoAtual), depois: impedimento ? null : data(pedido.prazoNovo), detalhe: null,
    motivo: pedido.motivo, autorNome: pedido.solicitadoPorNome, criadoEm: pedido.solicitadoEm,
  }];
  const decisao = {
    APROVADO: impedimento ? "Impedimento aceito" : "Novo prazo aprovado",
    RECUSADO: impedimento ? "Impedimento recusado" : "Novo prazo recusado",
    CANCELADO: impedimento ? "Impedimento retirado" : "Pedido de prazo retirado",
  }[pedido.status as "APROVADO" | "RECUSADO" | "CANCELADO"];
  if (decisao && pedido.decididoEm) {
    eventos.push({
      id: `prazo-decisao-${pedido.id}`, rotulo: decisao, contexto, antes: null, depois: null, detalhe: null,
      motivo: pedido.status === "RECUSADO" ? pedido.respostaDecisao : null, autorNome: pedido.decididoPorNome, criadoEm: pedido.decididoEm,
    });
  }
  return eventos;
}

/** Documento adicionado ao projeto. O documento não guarda o autor, então o evento não mostra quem foi. */
export function eventoDoDocumento(documento: { id: string; nome: string; criadoEm: Date }): EventoDaLinha {
  return {
    id: `documento-${documento.id}`, rotulo: "Documento adicionado", contexto: null, antes: null, depois: null,
    detalhe: documento.nome, motivo: null, autorNome: null, criadoEm: documento.criadoEm,
  };
}

const LIMITE_POR_FONTE = LIMITE_MAXIMO_DA_LINHA;

/**
 * O interno só lê os eventos de um projeto ou de uma tarefa a que está atribuído. As políticas de cada fonte já limitam o que ele
 * lê, mas algumas são mais largas que a atribuição (o interno lê os documentos de qualquer cliente), então a checagem vem antes,
 * pelas mesmas funções do banco que a política do histórico usa. A administração passa direto.
 */
async function internoAlcancaOAlvo(tx: Prisma.TransactionClient, ctx: ContextoUsuario, alvo: { projetoId: string } | { tarefaId: string }): Promise<boolean> {
  if (ctx.perfil === "ADMIN") return true;
  const [{ ok }] = "projetoId" in alvo
    ? await tx.$queryRaw<{ ok: boolean | null }[]>`SELECT interno_atribuido_ao_projeto(${alvo.projetoId}) AS ok`
    : await tx.$queryRaw<{ ok: boolean | null }[]>`SELECT interno_atribuido_ao_item_do_comprovante(${alvo.tarefaId}, NULL) AS ok`;
  return ok === true;
}

/**
 * Eventos automáticos de um projeto ou de uma tarefa (com as subtarefas dela). Só administração e interno leem; os demais
 * perfis recebem lista vazia. Cada fonte passa pela política de leitura dela, então o interno só vê o que a atribuição dele alcança.
 * Tudo numa transação só, e as subtarefas da tarefa são lidas uma vez para o histórico, os pedidos de conclusão e os de prazo.
 */
export async function listarEventosDaLinhaDoTempo(
  ctx: ContextoUsuario,
  alvo: { projetoId: string } | { tarefaId: string },
): Promise<EventoDaLinha[]> {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO") return [];
  return comContextoDeUsuario(ctx, async (tx) => {
    if (!(await internoAlcancaOAlvo(tx, ctx, alvo))) return [];
    return "tarefaId" in alvo ? eventosDaTarefa(tx, alvo.tarefaId) : eventosDoProjeto(tx, alvo.projetoId);
  });
}

async function eventosDaTarefa(tx: Prisma.TransactionClient, tarefaId: string): Promise<EventoDaLinha[]> {
  const subtarefas = await tx.subtarefa.findMany({ where: { tarefaId }, select: { id: true, titulo: true } });
  const titulos = new Map(subtarefas.map((subtarefa) => [subtarefa.id, `subtarefa ${subtarefa.titulo}`]));
  const doItem = { OR: [{ tarefaId }, { subtarefaId: { in: subtarefas.map((subtarefa) => subtarefa.id) } }] };
  const [historico, solicitacoes, pedidos] = await Promise.all([
    lerHistoricoDaTarefa(tx, tarefaId, subtarefas),
    tx.solicitacaoConclusao.findMany({
      where: doItem, orderBy: { solicitadoEm: "desc" }, take: LIMITE_POR_FONTE,
      select: { id: true, subtarefaId: true, status: true, solicitadoPorNome: true, solicitadoEm: true, decididoPorNome: true, decididoEm: true, comentarioDecisao: true, quantidadeArquivos: true },
    }),
    tx.pedidoPrazo.findMany({
      where: doItem, orderBy: { solicitadoEm: "desc" }, take: LIMITE_POR_FONTE,
      select: { id: true, subtarefaId: true, tipo: true, status: true, solicitadoPorNome: true, solicitadoEm: true, prazoAtual: true, prazoNovo: true, motivo: true, decididoPorNome: true, decididoEm: true, respostaDecisao: true },
    }),
  ]);
  return [
    ...historico.map((evento) => eventoDoHistorico(evento)),
    ...solicitacoes.flatMap((s) => eventosDaConclusao(s, s.subtarefaId ? titulos.get(s.subtarefaId) ?? null : null)),
    ...pedidos.flatMap((p) => eventosDoPedidoDePrazo(p, p.subtarefaId ? titulos.get(p.subtarefaId) ?? null : null)),
  ];
}

async function eventosDoProjeto(tx: Prisma.TransactionClient, projetoId: string): Promise<EventoDaLinha[]> {
  const [historico, solicitacoes, documentos] = await Promise.all([
    lerHistoricoDoProjeto(tx, projetoId),
    tx.solicitacaoConclusao.findMany({
      where: { tarefa: { projetoId }, status: { in: ["APROVADA", "REJEITADA"] } },
      orderBy: { solicitadoEm: "desc" }, take: LIMITE_POR_FONTE,
      select: { id: true, status: true, solicitadoPorNome: true, solicitadoEm: true, decididoPorNome: true, decididoEm: true, comentarioDecisao: true, quantidadeArquivos: true, tarefa: { select: { nome: true } } },
    }),
    tx.documento.findMany({ where: { projetoId, ativo: true }, orderBy: { criadoEm: "desc" }, take: LIMITE_POR_FONTE, select: { id: true, nome: true, criadoEm: true } }),
  ]);
  return [
    ...historico.map((evento) => {
      const linha = eventoDoHistorico(evento);
      const rotulo = ROTULOS_DO_PROJETO[evento.evento];
      if (!rotulo) return linha;
      // Criado: só o nome. Duplicado: o nome do original (antes) basta; o da cópia é o título da página.
      return evento.evento === "DUPLICADO"
        ? { ...linha, rotulo, antes: null, depois: null, detalhe: evento.antes }
        : { ...linha, rotulo, antes: null, depois: null, detalhe: evento.depois };
    }),
    ...solicitacoes.flatMap((s) => eventosDaConclusao(s, s.tarefa ? `tarefa ${s.tarefa.nome}` : null, true)),
    ...documentos.map(eventoDoDocumento),
  ];
}
