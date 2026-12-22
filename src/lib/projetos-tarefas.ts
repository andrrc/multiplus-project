/**
 * Biblioteca de domínio `projetos tarefas`. Reúne funções reutilizáveis desta área; os comentários junto às funções explicam validações, decisões e efeitos específicos de cada operação.
 */
import { condicaoResponsavel, type OpcaoResponsavel } from "@/lib/filtro-responsavel";
import { randomUUID } from "node:crypto";
import {
  StatusProjeto,
  StatusSubtarefa,
  StatusTarefa,
  StatusSolicitacaoConclusao,
  type Prisma,
  type Periodicidade,
  type Tarefa,
} from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { salvarEtiquetasSubtarefa, type EtiquetaSelecionada } from "@/lib/etiquetas";
import { contarAtrasadosAnteriores, ordenarEventosDaAgenda, type TipoEventoAgenda } from "@/lib/agenda-itens";
import { codigoProjeto, codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { validarHoraParaStatusDaVisita } from "@/lib/horario-visita";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { contarMinhasPendencias } from "@/lib/lista-meus-projetos";
import { calcularProximaOcorrencia, calcularPercentualConclusaoPorContagem, calcularPercentualEmDia, dataDaSerieDaOcorrencia, indexarMaterializadas, projetarOcorrenciasFuturas, type ContagemParaConclusao, type IndicadorConclusao, type TarefaParaProjecao } from "@/lib/regras-projetos-tarefas";
import { definirAtivo } from "@/lib/desativacao";
import { mapearEsperasDoInterno } from "@/lib/aguardando-outras-pessoas";
import { emConferenciaDesde, PEDIDO_PENDENTE_PARA_PRAZO, SEM_CONFERENCIA_EM_ANDAMENTO } from "@/lib/prazo-em-conferencia";
import { situacaoDaTarefaDoColaborador, situacaoDoEnvio } from "@/lib/comprovantes-arquivos";
import { dispararNotificacaoAtribuicaoRecebida } from "@/lib/notificacoes";
import { validarClassificacao } from "@/lib/classificacao-documento";
import { validarUrlHttp } from "@/lib/validacao-url";
import { contaDaPessoaComAcesso, exigirResponsavelDoProjeto, validarNomeDaTarefa, type DadosDuplicacao } from "@/lib/escrita-do-interno";
import { MENSAGEM_OUTRA_EMPRESA, MENSAGEM_PRESTADOR_INATIVO, MENSAGEM_SEM_EMPRESA, situacaoDoExterno } from "@/lib/empresa-usuario";
import { subtarefaAberta } from "@/lib/situacao-subtarefa";
import { ErroUnidadeCliente, OPCOES_UNIDADE, unidadeParaProjeto } from "@/lib/unidades-cliente";
import { agruparContasPorItem, montarResponsaveis, type LinhaResponsavel } from "@/lib/itens-da-equipe";
import { categoriaDePendencia, interpretarQuantidadeParcelas, papelDoResponsavel, pendenciasDoProjetoInterno } from "@/lib/projeto-detalhe-regras";

export type DadosProjeto = {
  clienteId: string;
  unidadeId?: string | null;
  nome: string;
  numeroProposta?: string | null;
  descricao?: string | null;
  /** `undefined` preserva o valor na edição; `null` remove um valor ainda não informado. */
  valorContratado?: Prisma.Decimal | null;
  /** Parcelas iguais do valor (1 a 120); `null` = não informado. Só é gravado junto com o valor. */
  quantidadeParcelas?: number | null;
  dataInicio?: Date | null;
  dataPrevistaConclusao?: Date | null;
  status?: StatusProjeto;
};

export type DadosTarefa = {
  projetoId: string;
  nome: string;
  descricao?: string | null;
  prazo: Date;
  responsavelId?: string | null;
  responsavelUsuarioId?: string | null;
  periodicidade?: Periodicidade | null;
  diaSemana?: number | null;
  diasAntecedencia?: number | null;
  status?: StatusTarefa;
  horaVisitaMinutos?: number | null;
  /** Comprovante exigido (só a administração define): quantidade e lista "o que enviar". `undefined` preserva o valor. */
  comprovanteExigido?: boolean;
  comprovanteQuantidade?: number | null;
  comprovanteInstrucoes?: string[];
  comprovanteExemploChave?: string | null;
};

export type DadosSubtarefa = {
  tarefaId: string;
  titulo: string;
  descricao?: string | null;
  prazo?: Date | null;
  status?: StatusSubtarefa;
  etiquetas?: string[];
  novasEtiquetas?: EtiquetaSelecionada[];
  atribuidoAId?: string | null;
  atribuidoAUsuarioId?: string | null;
  /** Comprovante exigido (só a administração define): quantidade e lista "o que enviar". `undefined` preserva o valor. */
  comprovanteExigido?: boolean;
  comprovanteQuantidade?: number | null;
  comprovanteInstrucoes?: string[];
  comprovanteExemploChave?: string | null;
};

export type DadosDocumentoProjeto = {
  classificacao?: string;
  clienteId: string;
  projetoId?: string | null;
  /** Documento de apoio da tarefa (05-tarefa): exige o projeto da tarefa. */
  tarefaId?: string | null;
  nome: string;
  link: string;
};

/** Lista os clientes ativos que podem receber um projeto novo. */
export async function listarClientesParaProjeto(ctx: ContextoUsuario) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) =>
    tx.cliente.findMany({ where: { ativo: true }, select: { id: true, razaoSocial: true }, orderBy: { razaoSocial: "asc" } }),
  );
}

/** Dados para o seletor administrativo de unidade no cadastro de projeto. */
export async function listarClientesComUnidadesParaProjeto(ctx: ContextoUsuario) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.cliente.findMany({
    where: { ativo: true },
    select: { id: true, razaoSocial: true, tipo: true, unidades: OPCOES_UNIDADE },
    orderBy: { razaoSocial: "asc" },
  }));
}

/** Carrega pessoas vinculadas ao cliente e usuários internos que podem ser responsáveis. */
export async function listarPessoasParaProjeto(ctx: ContextoUsuario, clienteId: string) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) =>
    Promise.all([
      tx.pessoaEnvolvida.findMany({ where: { clienteId, ativo: true }, select: { id: true, nome: true, temAcesso: true }, orderBy: { nome: "asc" } }),
      tx.usuario.findMany({ where: { ativo: true, perfil: { in: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"] } }, select: { id: true, nome: true, perfil: true }, orderBy: { nome: "asc" } }),
    ]).then(([pessoas, usuarios]) => ({ pessoas, usuarios })),
  );
}

/** Lista projetos administrativos com busca textual e opção de incluir desativados. */
export async function listarProjetos(ctx: ContextoUsuario, incluirDesativados = false, busca?: string, clienteId?: string) {
  exigirAdministrador(ctx);
  // Espaços em branco não ativam uma busca que filtraria todos os resultados.
  const termo = busca?.trim();
  return comContextoDeUsuario(ctx, (tx) =>
    tx.projeto.findMany({
      where: {
        ...(incluirDesativados ? {} : { ativo: true }),
        ...(clienteId ? { clienteId } : {}),
        ...(termo ? { OR: [
          { nome: { contains: termo, mode: "insensitive" } },
          { numeroProposta: { contains: termo, mode: "insensitive" } },
          { cliente: { razaoSocial: { contains: termo, mode: "insensitive" } } },
        ] } : {}),
      },
      include: {
        cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } },
        valorContratado: { select: { valorContratado: true } },
      },
      orderBy: [{ ativo: "desc" }, { atualizadoEm: "desc" }],
    }).then((projetos) => anexarConclusao(tx, projetos)),
  );
}

/** Projetos ativos para os seletores de filtro (agenda, tarefas, subtarefas e exportações): só id, nome e cliente. */
export async function listarProjetosParaFiltro(ctx: ContextoUsuario) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) =>
    tx.projeto.findMany({
      where: { ativo: true },
      select: { id: true, nome: true, cliente: { select: { id: true, razaoSocial: true } } },
      orderBy: [{ ativo: "desc" }, { atualizadoEm: "desc" }],
    }),
  );
}

/** Projetos ativos em andamento do painel administrativo, já com a conclusão das tarefas. */
export async function listarProjetosEmAndamento(ctx: ContextoUsuario, limite: number) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) =>
    tx.projeto.findMany({
      where: { ativo: true, status: StatusProjeto.EM_ANDAMENTO },
      select: {
        id: true, nome: true, status: true, dataPrevistaConclusao: true,
        cliente: { select: { razaoSocial: true } },
      },
      orderBy: [{ ativo: "desc" }, { atualizadoEm: "desc" }],
      take: limite,
    }).then((projetos) => anexarConclusao(tx, projetos)),
  );
}

// Conclusão por projeto a partir de uma contagem agrupada, sem carregar as linhas de tarefa.
async function anexarConclusao<P extends { id: string }>(tx: Prisma.TransactionClient, projetos: P[]): Promise<Array<P & { conclusao: IndicadorConclusao }>> {
  if (projetos.length === 0) return [];
  const grupos = await tx.tarefa.groupBy({
    by: ["projetoId", "status", "ativo"],
    where: { projetoId: { in: projetos.map((projeto) => projeto.id) }, ativo: true, status: { not: StatusTarefa.CANCELADO } },
    _count: { _all: true },
  });
  const porProjeto = new Map<string, ContagemParaConclusao[]>();
  for (const grupo of grupos) {
    const lista = porProjeto.get(grupo.projetoId) ?? [];
    lista.push({ ativo: grupo.ativo, status: grupo.status, quantidade: grupo._count._all });
    porProjeto.set(grupo.projetoId, lista);
  }
  return projetos.map((projeto) => ({ ...projeto, conclusao: calcularPercentualConclusaoPorContagem(porProjeto.get(projeto.id) ?? []) }));
}

/** Retorna tarefas ativas de projetos ativos, usadas para compor filtros de tela. */
export async function listarTarefasParaFiltro(ctx: ContextoUsuario) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.tarefa.findMany({
    where: {
      ativo: true,
      projeto: { ativo: true },
    },
    select: { id: true, nome: true, projetoId: true, projeto: { select: { nome: true, clienteId: true } } },
    orderBy: [{ projeto: { nome: "asc" } }, { nome: "asc" }],
  }));
}

export type FiltrosPrazos = { projetoId?: string; clienteId?: string; tarefaId?: string; pendentes?: boolean; responsavel?: string | string[] };

// Constrói o filtro de tarefa incluindo sempre os vínculos ativos de projeto e cliente.
function whereTarefas(filtros: FiltrosPrazos): Prisma.TarefaWhereInput {
  return {
    ativo: true,
    projeto: { ativo: true, ...(filtros.clienteId ? { clienteId: filtros.clienteId } : {}) },
    ...(filtros.projetoId ? { projetoId: filtros.projetoId } : {}),
    ...(filtros.tarefaId ? { id: filtros.tarefaId } : {}),
    ...(filtros.pendentes ? { status: { notIn: [StatusTarefa.CONCLUIDO, StatusTarefa.CANCELADO] } } : {}),
    ...condicaoResponsavel(filtros.responsavel, "responsavelId", "responsavelUsuarioId"),
  };
}

// Mantém os mesmos filtros para subtarefas e confirma que toda a cadeia de pais está ativa.
function whereSubtarefas(filtros: FiltrosPrazos): Prisma.SubtarefaWhereInput {
  return {
    ativo: true,
    tarefa: {
      ativo: true,
      ...(filtros.tarefaId ? { id: filtros.tarefaId } : {}),
      ...(filtros.projetoId ? { projetoId: filtros.projetoId } : {}),
      projeto: { ativo: true, ...(filtros.clienteId ? { clienteId: filtros.clienteId } : {}) },
    },
    ...(filtros.pendentes ? { status: { notIn: [StatusSubtarefa.CONCLUIDO, StatusSubtarefa.CANCELADO] } } : {}),
    ...condicaoResponsavel(filtros.responsavel, "atribuidoAId", "atribuidoAUsuarioId"),
  };
}

/** Lista prazos administrativos e, quando solicitado, agrega o progresso das subtarefas. */
export async function listarPrazos(ctx: ContextoUsuario, filtros: FiltrosPrazos = {}, incluirProgresso = false) {
  return consultarPrazos(ctx, whereTarefas(filtros), incluirProgresso);
}

async function consultarPrazos(ctx: ContextoUsuario, where: Prisma.TarefaWhereInput, incluirProgresso = false) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    // A consulta traz os vínculos necessários à tela e ordena primeiro pelo prazo mais próximo.
    const tarefas = await tx.tarefa.findMany({
      where,
      include: {
        projeto: { select: { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } } },
        // O papel (perfil, ou acesso da pessoa envolvida) aparece abaixo do nome na lista de tarefas.
        responsavel: { select: { nome: true, temAcesso: true } },
        responsavelUsuario: { select: { nome: true, perfil: true } },
        _count: { select: { subtarefas: { where: { ativo: true, status: { not: StatusSubtarefa.CANCELADO }, atribuidoAId: null, atribuidoAUsuarioId: null } } } },
        // Pedido pendente: com comprovante, o item está em conferência e o prazo não conta (etapa 2).
        solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
      },
      orderBy: [{ prazo: "asc" }, { nome: "asc" }],
    });
    // Uma única agregação serve a lista inteira; o filtro de responsável limita a tarefa-pai.
    const grupos = incluirProgresso && tarefas.length > 0 ? await tx.subtarefa.groupBy({
      by: ["tarefaId", "status"],
      where: { tarefaId: { in: tarefas.map(tarefa => tarefa.id) }, ativo: true, status: { not: StatusSubtarefa.CANCELADO } },
      _count: { _all: true },
    }) : [];
    // Consolida os grupos de status num total e numa contagem de concluídas por tarefa.
    const progresso = new Map<string, { concluidas: number; total: number }>();
    for (const grupo of grupos) {
      const contagem = progresso.get(grupo.tarefaId) ?? { concluidas: 0, total: 0 };
      contagem.total += grupo._count._all;
      if (grupo.status === StatusSubtarefa.CONCLUIDO) contagem.concluidas += grupo._count._all;
      progresso.set(grupo.tarefaId, contagem);
    }
    // Só inclui o campo agregado quando a chamada pediu progresso, preservando os demais usos.
    return tarefas.map(tarefa => ({
      ...tarefa,
      emConferenciaDesde: emConferenciaDesde(tarefa.solicitacoesConclusao),
      ...(incluirProgresso ? { progressoSubtarefas: progresso.get(tarefa.id) ?? { concluidas: 0, total: 0 } } : {}),
    }));
  });
}

/** Lista subtarefas com contexto de tarefa, projeto e responsável para a tela de prazos. */
export async function listarSubtarefasPrazos(ctx: ContextoUsuario, filtros: FiltrosPrazos = {}) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const subtarefas = await tx.subtarefa.findMany({
      where: whereSubtarefas(filtros),
      include: {
        tarefa: { select: { id: true, nome: true, numeroLocal: true, projeto: { select: { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } } } } },
        atribuidoA: { select: { nome: true } },
        atribuidoAUsuario: { select: { nome: true } },
        solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
      },
      orderBy: [{ prazo: { sort: "asc", nulls: "last" } }, { titulo: "asc" }],
    });
    return subtarefas.map((subtarefa) => ({ ...subtarefa, emConferenciaDesde: emConferenciaDesde(subtarefa.solicitacoesConclusao) }));
  });
}

/** Mostra à ADMIN as solicitações pendentes com o item e a hierarquia de contexto. */
export async function listarSolicitacoesConclusaoPendentes(ctx: ContextoUsuario) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.solicitacaoConclusao.findMany({
    where: { status: StatusSolicitacaoConclusao.PENDENTE },
    include: {
      // Pedido com comprovantes é conferido na página do item, onde os arquivos aparecem.
      _count: { select: { arquivos: true, anexosApoio: true } },
      solicitadoPor: { select: { id: true, nome: true } },
      tarefa: {
        include: {
          projeto: { include: { cliente: { select: { id: true, razaoSocial: true, ativo: true } } } },
        },
      },
      subtarefa: {
        include: {
          tarefa: {
            include: {
              projeto: { include: { cliente: { select: { id: true, razaoSocial: true, ativo: true } } } },
            },
          },
        },
      },
    },
    orderBy: { solicitadoEm: "asc" },
  }));
}

/** Localiza pedido pendente para um item específico, diferenciando tarefa de subtarefa. */
export async function buscarSolicitacaoConclusaoPendente(ctx: ContextoUsuario, tipo: "TAREFA" | "SUBTAREFA", itemId: string) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.solicitacaoConclusao.findFirst({
    where: { status: StatusSolicitacaoConclusao.PENDENTE, ...(tipo === "TAREFA" ? { tarefaId: itemId } : { subtarefaId: itemId }) },
  }));
}

/**
 * Registra o pedido do colaborador via função SQL que valida vínculo e permissão. Os comprovantes anexados antes (rascunhos
 * do próprio colaborador neste item) entram no envio; se o item exige comprovante, o banco confere a quantidade.
 */
export async function solicitarConclusao(ctx: ContextoUsuario, tipo: "TAREFA" | "SUBTAREFA", itemId: string, observacao?: string | null, anexosApoio: string[] = []) {
  if (ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") throw new Error("Ação disponível somente para colaboradores.");
  return comContextoDeUsuario(ctx, async (tx) => {
    // A função SQL verifica a autorização e grava a solicitação atomicamente.
    const texto = observacao?.trim() || null;
    const linhas = anexosApoio.length > 0
      ? await tx.$queryRaw<{ id: string }[]>`SELECT solicitar_conclusao_com_apoio(${tipo}, ${itemId}, ${texto}::text, ${anexosApoio}::text[]) AS id`
      : await tx.$queryRaw<{ id: string }[]>`SELECT solicitar_conclusao(${tipo}, ${itemId}, ${texto}::text) AS id`;
    const solicitacao = await tx.solicitacaoConclusao.findUniqueOrThrow({ where: { id: linhas[0].id } });
    const item = tipo === "TAREFA"
      ? await tx.tarefa.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, nome: true, projetoId: true } })
      : await tx.subtarefa.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, titulo: true, tarefaId: true } });
    const tarefaId = tipo === "TAREFA" ? itemId : (item as { tarefaId: string }).tarefaId;
    const projetoId = tipo === "TAREFA"
      ? (item as { projetoId: string }).projetoId
      : (await tx.tarefa.findUniqueOrThrow({ where: { id: tarefaId }, select: { projetoId: true } })).projetoId;
    return {
      solicitacao,
      tipo,
      itemId,
      titulo: tipo === "TAREFA" ? (item as { nome: string }).nome : (item as { titulo: string }).titulo,
      tarefaId,
      projetoId,
      totalComprovantes: solicitacao.quantidadeArquivos,
    };
  });
}

/** Cancela um pedido permitido ao próprio colaborador ou à administradora. */
export async function cancelarSolicitacaoConclusao(ctx: ContextoUsuario, solicitacaoId: string) {
  exigirColaboradorOuAdministrador(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    // A função SQL valida quem pode cancelar e atualiza o estado na transação atual.
    await tx.$queryRaw`SELECT cancelar_solicitacao_conclusao(${solicitacaoId})`;
    const solicitacao = await tx.solicitacaoConclusao.findUniqueOrThrow({ where: { id: solicitacaoId } });
    const tarefaId = solicitacao.tarefaId ?? (solicitacao.subtarefaId
      ? (await tx.subtarefa.findUniqueOrThrow({ where: { id: solicitacao.subtarefaId }, select: { tarefaId: true } })).tarefaId
      : null);
    return { ...solicitacao, tarefaId };
  });
}

/** Aprova ou rejeita um pedido, validando observação e mantendo as alterações atômicas. */
export async function decidirSolicitacaoConclusao(
  ctx: ContextoUsuario,
  solicitacaoId: string,
  aprovar: boolean,
  comentario?: string | null,
) {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO") throw new Error("Ação restrita ao Administrador.");
  return comContextoDeUsuario(ctx, (tx) => decidirSolicitacaoNaTransacao(tx, ctx, solicitacaoId, aprovar, comentario));
}

async function decidirSolicitacaoNaTransacao(
  tx: Prisma.TransactionClient,
  ctx: ContextoUsuario,
  solicitacaoId: string,
  aprovar: boolean,
  comentario?: string | null,
  dataDaSerieAnterior?: Date | null,
) {
  // Texto vazio equivale à ausência de comentário; o limite é conferido no servidor.
  const observacao = comentario?.trim() || null;
  if (observacao && observacao.length > 2000) throw new Error("O comentário deve ter no máximo 2000 caracteres.");

  if (ctx.perfil === "ADMIN_INTERNO") {
    // O interno só decide o pedido de um colaborador externo, em projeto ao qual está atribuído. A função do banco confere
    // isso e libera a decisão apenas deste pedido, nesta transação; sem direito, a resposta é a mesma de antes.
    const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pode_decidir_solicitacao_delegada(${solicitacaoId}) AS ok`;
    if (!ok) throw new Error("Ação restrita ao Administrador.");
    await tx.$queryRaw`SELECT habilitar_decisao_delegada(${solicitacaoId})`;
  }
  const [vinculo] = await tx.$queryRaw<{ tarefaId: string | null }[]>`
    SELECT "tarefaId" FROM "solicitacoes_conclusao" WHERE "id" = ${solicitacaoId} FOR UPDATE
  `;
  if (vinculo?.tarefaId) await bloquearTarefa(tx, vinculo.tarefaId);
  const atual = await tx.solicitacaoConclusao.findUnique({
    where: { id: solicitacaoId },
    include: {
      tarefa: { select: { id: true, nome: true, projetoId: true, prazo: true, periodicidade: true, prazoOriginal: true, diaSemana: true, status: true, ativo: true, projeto: { select: { ativo: true, cliente: { select: { ativo: true } } } } } },
      subtarefa: { select: { id: true, titulo: true, tarefaId: true, status: true, ativo: true, tarefa: { select: { nome: true, projetoId: true, ativo: true, projeto: { select: { ativo: true, cliente: { select: { ativo: true } } } } } } } },
    },
  });
  if (!atual || atual.status !== StatusSolicitacaoConclusao.PENDENTE) throw new Error("RN-007: esta solicitação já foi decidida ou não existe.");
  // Devolver um envio com comprovantes exige o motivo, que volta ao colaborador (o banco repete esta regra).
  if (!aprovar && !observacao && await tx.arquivoComprovante.count({ where: { solicitacaoId } }) > 0) {
    throw new Error("RN-009: informe o motivo da devolução do comprovante.");
  }

  let proximaId: string | null = null;
  if (aprovar && atual.tarefa) {
    if (atual.tarefa.status === StatusTarefa.CANCELADO || !atual.tarefa.ativo || !atual.tarefa.projeto.ativo || !atual.tarefa.projeto.cliente.ativo) throw new Error("RN-007: tarefa, projeto ou cliente inativo/cancelado não pode ser aprovado.");
    proximaId = await concluirTarefaNoBanco(tx, atual.tarefa, dataDaSerieAnterior);
  } else if (aprovar && atual.subtarefa) {
    if (!atual.subtarefa.ativo || !subtarefaAberta(atual.subtarefa.status) || !atual.subtarefa.tarefa.ativo || !atual.subtarefa.tarefa.projeto.ativo || !atual.subtarefa.tarefa.projeto.cliente.ativo) throw new Error("RN-004: subtarefa, tarefa, projeto ou cliente inativo/cancelado não pode ser aprovada.");
    await tx.subtarefa.update({ where: { id: atual.subtarefa.id }, data: { status: StatusSubtarefa.CONCLUIDO } });
  } else if (atual.tarefa) {
    await tx.tarefa.update({ where: { id: atual.tarefa.id }, data: { status: atual.statusAnterior as StatusTarefa } });
  } else if (atual.subtarefa) {
    await tx.subtarefa.update({ where: { id: atual.subtarefa.id }, data: { status: atual.statusAnterior as StatusSubtarefa } });
  }

  const solicitacao = await tx.solicitacaoConclusao.update({
    where: { id: solicitacaoId },
    data: {
      status: aprovar ? StatusSolicitacaoConclusao.APROVADA : StatusSolicitacaoConclusao.REJEITADA,
      decididoPorId: ctx.usuarioId,
      decididoPorNome: (await tx.usuario.findUniqueOrThrow({ where: { id: ctx.usuarioId }, select: { nome: true } })).nome,
      decididoEm: new Date(),
      comentarioDecisao: aprovar ? null : observacao,
    },
  });
  return {
    solicitacao,
    tipo: atual.tarefa ? "TAREFA" as const : "SUBTAREFA" as const,
    itemId: atual.tarefa?.id ?? atual.subtarefa!.id,
    tarefaId: atual.tarefa?.id ?? atual.subtarefa!.tarefaId,
    projetoId: atual.tarefa?.projetoId ?? atual.subtarefa!.tarefa.projetoId,
    titulo: atual.tarefa?.nome ?? atual.subtarefa!.titulo,
    solicitanteId: atual.solicitadoPorId,
    aprovada: aprovar,
    proximaId,
    concluiuTarefa: aprovar && !!atual.tarefa && atual.tarefa.status !== StatusTarefa.CONCLUIDO,
  };
}

/** Monta as opções de responsável preservando os demais filtros da lista. */
export async function listarResponsaveisParaFiltro(ctx: ContextoUsuario, entidade: "tarefas" | "subtarefas", filtros: FiltrosPrazos = {}): Promise<OpcaoResponsavel[]> {
  exigirAdministrador(ctx);
  // O filtro de responsável não pode limitar a própria lista de opções disponíveis.
  const base = { ...filtros, responsavel: undefined };
  return comContextoDeUsuario(ctx, async (tx) => {
    // Consulta somente ids e nomes necessários; pessoas incluem o cliente para distinguir homônimos.
    const registros = entidade === "tarefas"
      ? (await tx.tarefa.findMany({
          where: whereTarefas(base),
          select: { responsavel: { select: { id: true, nome: true } }, responsavelUsuario: { select: { id: true, nome: true } }, projeto: { select: { cliente: { select: { razaoSocial: true } } } } },
        })).map(r => ({ pessoa: r.responsavel, usuario: r.responsavelUsuario, cliente: r.projeto.cliente.razaoSocial }))
      : (await tx.subtarefa.findMany({
          where: whereSubtarefas(base),
          select: { atribuidoA: { select: { id: true, nome: true } }, atribuidoAUsuario: { select: { id: true, nome: true } }, tarefa: { select: { projeto: { select: { cliente: { select: { razaoSocial: true } } } } } } },
        })).map(r => ({ pessoa: r.atribuidoA, usuario: r.atribuidoAUsuario, cliente: r.tarefa.projeto.cliente.razaoSocial }));
    // O mapa remove responsáveis repetidos que aparecem em mais de um registro.
    const opcoes = new Map<string, OpcaoResponsavel>();
    for (const r of registros) {
      if (r.pessoa) {
        const valor = `pessoa:${r.pessoa.id}`;
        opcoes.set(valor, { valor, nome: `${r.pessoa.nome} · Pessoa envolvida · ${r.cliente}` });
      }
      if (r.usuario) {
        const valor = `usuario:${r.usuario.id}`;
        opcoes.set(valor, { valor, nome: `${r.usuario.nome} · Equipe Múltiplus` });
      }
    }
    // Ordena em português e usa o valor como desempate para produzir uma lista estável.
    return [...opcoes.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.valor.localeCompare(b.valor));
  });
}

export type ItemAgenda = {
  id: string;
  tipo?: TipoEventoAgenda;
  tarefaId?: string;
  tarefaNome?: string;
  codigo?: string;
  codigoVisivel?: string;
  visita?: boolean;
  horaVisitaMinutos?: number | null;
  nome: string;
  prazo: Date;
  status: StatusTarefa | StatusSubtarefa | StatusProjeto;
  projeto: { id: string; nome: string; cliente: { id: string; razaoSocial: string } };
  responsavel: { nome: string } | null;
  /**
   * Quem responde pelo item, na linha "Responsável" do painel do dia, da lista e do PDF. Na agenda do colaborador interno vem de
   * `responsaveis_da_equipe` (ele não lê `usuarios` dos colegas) e marca o próprio como "Você"; na da administração, é o `responsavel`.
   */
  responsaveis: Array<{ valor: string; nome: string; voce: boolean }>;
  temResponsavel?: boolean;
  /** Periodicidade da série, para o selo "Recorrente: mensal", o ícone do calendário e o filtro "Recorrentes". */
  periodicidade: Periodicidade | null;
  projetada: boolean;
  /** Envio com comprovante aguardando conferência (etapa 2): o prazo não conta. A ocorrência projetada nunca está em conferência. */
  emConferenciaDesde?: Date | null;
};

/** Combina prazos cadastrados e recorrências futuras projetadas para o intervalo da agenda. */
export async function listarItensAgenda(ctx: ContextoUsuario, inicio: Date, fim: Date, filtros: { projetoId?: string; clienteId?: string; responsavel?: string | string[]; visitas?: boolean } = {}): Promise<ItemAgenda[]> {
  // Reaproveita as mesmas regras de listagem e autorização usadas pelo painel de prazos, inclusive o filtro de responsável.
  // O banco só devolve o que `montarItensAgenda` pode usar: prazos nos dias UTC do período e as tarefas de série, que
  // projetam ocorrências e evitam duplicá-las. Sem prazo entra porque vale como ocorrência no início do período.
  const diaSeguinteAoFim = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth(), fim.getUTCDate() + 1));
  const inicioDoDia = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), inicio.getUTCDate()));
  const tarefas = await consultarPrazos(ctx, {
    AND: [
      whereTarefas({ projetoId: filtros.projetoId, clienteId: filtros.clienteId, responsavel: filtros.responsavel, pendentes: false }),
      { OR: [{ prazo: { gte: inicioDoDia, lt: diaSeguinteAoFim } }, { prazo: null }, { periodicidade: { not: null } }, { serieId: { not: null } }] },
    ],
  });
  return montarItensAgenda(tarefas, inicio, fim, filtros.visitas);
}

/**
 * Agenda exclusiva do colaborador interno, com os prazos que ele já pode consultar pela RLS.
 */
export async function listarItensAgendaColaborador(ctx: ContextoUsuario, inicio: Date, fim: Date): Promise<ItemAgenda[]> {
  return (await carregarAgendaColaborador(ctx, inicio, fim)).itens;
}

/**
 * Tudo o que a agenda do colaborador interno usa, sob a RLS dele: os itens do mês, os itens abertos e vencidos antes do mês
 * (para a faixa de atrasados com os mesmos filtros) e as opções dos filtros de cliente e responsável, tiradas de todas as
 * tarefas, subtarefas e projetos do escopo, para o filtro não depender do mês exibido.
 */
export async function carregarAgendaColaborador(ctx: ContextoUsuario, inicio: Date, fim: Date) {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Agenda disponível somente para o colaborador interno.");
  const diaSeguinteAoFim = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth(), fim.getUTCDate() + 1));
  const inicioDoDia = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), inicio.getUTCDate()));
  const janela = { gte: inicioDoDia, lt: diaSeguinteAoFim };
  const antesDoMes = { lt: inicioDoDia };
  const projetoAtivo = { ativo: true, cliente: { ativo: true } };
  const projetoNaAgenda = { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } } as const;
  const statusAbertos = { notIn: ["CONCLUIDO", "CANCELADO"] } as const;
  const statusSubtarefaAberta = { in: [StatusSubtarefa.A_INICIAR, StatusSubtarefa.EM_ANDAMENTO] };
  const { tarefas, subtarefas, marcos, contas, clientes, responsaveis, eu } = await comContextoDeUsuario(ctx, async (tx) => {
    const [tarefas, subtarefas, marcos, clientesDoEscopo, responsaveis, eu] = await Promise.all([
      tx.tarefa.findMany({
        where: {
          ativo: true,
          projeto: projetoAtivo,
          OR: [
            { prazo: janela },
            { periodicidade: { not: null } },
            { serieId: { not: null } },
            { status: { notIn: [...statusAbertos.notIn] }, prazo: antesDoMes },
          ],
        },
        select: {
          id: true, nome: true, numeroLocal: true, prazo: true, status: true, ativo: true, periodicidade: true,
          visitaAgendada: true, horaVisitaMinutos: true,
          serieId: true, prazoOriginal: true, diaSemana: true, serieEncerradaEm: true, responsavelId: true, responsavelUsuarioId: true,
          projeto: { select: projetoNaAgenda },
          responsavel: { select: { id: true, nome: true } },
          responsavelUsuario: { select: { nome: true } },
          solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
        },
        orderBy: [{ prazo: "asc" }, { nome: "asc" }],
      }),
      tx.subtarefa.findMany({
        where: {
          ativo: true, tarefa: { ativo: true, projeto: projetoAtivo },
          OR: [{ prazo: janela }, { prazo: antesDoMes, status: statusSubtarefaAberta }],
        },
        select: {
          id: true, titulo: true, numeroLocal: true, prazo: true, status: true, atribuidoAId: true, atribuidoAUsuarioId: true,
          atribuidoA: { select: { id: true, nome: true } }, solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
          tarefa: { select: { id: true, nome: true, numeroLocal: true, projeto: { select: projetoNaAgenda } } },
        },
      }),
      tx.projeto.findMany({
        where: { ...projetoAtivo, OR: [{ dataPrevistaConclusao: janela }, { dataPrevistaConclusao: antesDoMes, status: { notIn: [...statusAbertos.notIn] } }] },
        select: { ...projetoNaAgenda, dataPrevistaConclusao: true, status: true },
      }),
      tx.projeto.findMany({
        where: { ...projetoAtivo, OR: [{ tarefas: { some: { ativo: true } } }, { dataPrevistaConclusao: { not: null } }] },
        select: { cliente: { select: { id: true, razaoSocial: true } } },
      }),
      opcoesDeResponsavelDaAgendaColaborador(tx, ctx.usuarioId),
      tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { nome: true, pessoaEnvolvidaId: true } }),
    ]);
    const tarefasDosEventos = [...new Set([...tarefas.map((t) => t.id), ...subtarefas.map((s) => s.tarefa.id)])];
    const contas = tarefasDosEventos.length
      ? await tx.$queryRaw<LinhaResponsavel[]>`SELECT tipo, item_id, usuario_id, nome, externo, pessoa_envolvida_id FROM responsaveis_da_equipe(${tarefasDosEventos}::text[])`
      : [];
    const clientes = [...new Map(clientesDoEscopo.map(({ cliente }) => [cliente.id, cliente.razaoSocial])).entries()]
      .map(([id, razaoSocial]) => ({ id, razaoSocial }))
      .sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"));
    return { tarefas, subtarefas, marcos, contas, clientes, responsaveis, eu };
  });
  const contasPorItem = agruparContasPorItem(contas);
  const pessoasDoEvento = (tipo: LinhaResponsavel["tipo"], id: string, pessoa: { id: string; nome: string } | null, usuarioId: string | null, pessoaId: string | null) => {
    const vinculadas = (contasPorItem.get(`${tipo}:${id}`) ?? []).filter((conta) =>
      conta.usuario_id === usuarioId || (pessoaId !== null && conta.pessoa_envolvida_id === pessoaId),
    );
    const souResponsavel = usuarioId === ctx.usuarioId || (pessoaId !== null && pessoaId === eu?.pessoaEnvolvidaId);
    const contasVisiveis = eu && souResponsavel && !vinculadas.some((conta) => conta.usuario_id === ctx.usuarioId)
      ? [...vinculadas, { tipo, item_id: id, usuario_id: ctx.usuarioId, nome: eu.nome, externo: false, pessoa_envolvida_id: eu.pessoaEnvolvidaId }]
      : vinculadas;
    return montarResponsaveis(ctx.usuarioId, contasVisiveis, pessoa).map(({ valor, nome, voce }) => ({ valor, nome, voce }));
  };
  const tarefasDaAgenda = tarefas.map((t) => ({
    ...t, emConferenciaDesde: emConferenciaDesde(t.solicitacoesConclusao),
    visita: t.visitaAgendada,
    temResponsavel: t.responsavelUsuarioId !== null || t.responsavelId !== null,
    codigo: codigoTarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal),
    responsaveis: pessoasDoEvento("TAREFA", t.id, t.responsavel, t.responsavelUsuarioId, t.responsavelId),
  }));
  const eventos: ItemAgenda[] = [
    ...montarItensAgenda(tarefasDaAgenda, inicio, fim, false, (t) => t.responsaveis, true),
    ...tarefasDaAgenda.flatMap((t): ItemAgenda[] => t.prazo && t.prazo < inicioDoDia ? [eventoRealDoInterno(t, t.prazo, t.responsaveis)] : []),
    ...subtarefas.flatMap((s): ItemAgenda[] => s.prazo ? [{
      id: s.id, tipo: "subtarefa", tarefaId: s.tarefa.id, tarefaNome: s.tarefa.nome, nome: s.titulo, prazo: s.prazo, status: s.status,
      projeto: s.tarefa.projeto, codigo: codigoSubtarefa(s.tarefa.projeto.cliente.numeroIdentificacao, s.tarefa.projeto.numeroLocal, s.tarefa.numeroLocal, s.numeroLocal),
      responsavel: null, responsaveis: pessoasDoEvento("SUBTAREFA", s.id, s.atribuidoA, s.atribuidoAUsuarioId, s.atribuidoAId),
      temResponsavel: s.atribuidoAUsuarioId !== null || s.atribuidoAId !== null,
      periodicidade: null, projetada: false, emConferenciaDesde: emConferenciaDesde(s.solicitacoesConclusao),
    }] : []),
    ...marcos.flatMap((p): ItemAgenda[] => p.dataPrevistaConclusao ? [{
      id: p.id, tipo: "projeto", nome: p.nome, prazo: p.dataPrevistaConclusao, status: p.status,
      projeto: { id: p.id, nome: p.nome, cliente: p.cliente }, codigo: codigoProjeto(p.cliente.numeroIdentificacao, p.numeroLocal),
      responsavel: null, responsaveis: [], periodicidade: null, projetada: false,
    }] : []),
  ];
  const ordenados = ordenarEventosDaAgenda(eventos);
  const anteriores = ordenados.filter((item) => item.prazo < inicioDoDia && item.status !== "CONCLUIDO" && item.status !== "CANCELADO" && !item.emConferenciaDesde);
  return { itens: ordenados.filter((item) => item.prazo >= inicioDoDia && item.prazo < diaSeguinteAoFim), anteriores, clientes, responsaveis };
}

/**
 * Opções do filtro de responsável da agenda do colaborador, de todas as tarefas do escopo (RLS dele), já sem repetição no banco:
 * as contas de `responsaveis_da_equipe` e a pessoa envolvida responsável que nenhuma conta da mesma tarefa representa, a mesma
 * regra de `montarResponsaveis`.
 */
async function opcoesDeResponsavelDaAgendaColaborador(tx: Prisma.TransactionClient, eu: string) {
  const linhas = await tx.$queryRaw<Array<{ valor: string; nome: string; voce: boolean }>>`
    WITH tarefas_do_escopo AS (
      SELECT t."id", t."responsavelId", t."responsavelUsuarioId"
      FROM "tarefas" t
      JOIN "projetos" p ON p."id" = t."projetoId"
      JOIN "clientes" c ON c."id" = p."clienteId"
      WHERE t."ativo" AND p."ativo" AND c."ativo"
    ),
    escopo AS (
      SELECT 'TAREFA' AS tipo, t.id, t."responsavelId" AS pessoa_id, t."responsavelUsuarioId" AS usuario_id FROM tarefas_do_escopo t
      UNION ALL
      SELECT 'SUBTAREFA', s.id, s."atribuidoAId", s."atribuidoAUsuarioId"
      FROM "subtarefas" s JOIN tarefas_do_escopo t ON t.id = s."tarefaId" WHERE s.ativo
    ),
    contas AS (
      SELECT r.tipo, r.item_id, r.usuario_id, r.nome, r.pessoa_envolvida_id
      FROM responsaveis_da_equipe(ARRAY(SELECT id FROM tarefas_do_escopo)) r
      JOIN escopo e ON e.tipo = r.tipo AND e.id = r.item_id
        AND (e.usuario_id = r.usuario_id OR e.pessoa_id = r.pessoa_envolvida_id)
      UNION
      SELECT e.tipo, e.id, u.id, u.nome, u."pessoaEnvolvidaId"
      FROM escopo e JOIN "usuarios" u ON u.id = ${eu} AND u.ativo
        AND (e.usuario_id = u.id OR e.pessoa_id = u."pessoaEnvolvidaId")
    )
    SELECT DISTINCT 'usuario:' || c.usuario_id AS valor, c.nome, c.usuario_id = ${eu} AS voce FROM contas c
    UNION
    SELECT DISTINCT 'pessoa:' || pe."id", pe."nome", false
    FROM escopo e
    JOIN "pessoas_envolvidas" pe ON pe."id" = e.pessoa_id
    WHERE NOT EXISTS (SELECT 1 FROM contas c WHERE c.tipo = e.tipo AND c.item_id = e.id AND c.pessoa_envolvida_id = pe."id")`;
  return [...new Map(linhas.map((r) => [r.valor, { valor: r.valor, nome: r.voce ? `${r.nome} (você)` : r.nome }])).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * Itens abertos e vencidos antes do mês exibido na agenda da administração, com os mesmos filtros dela (cliente, projeto,
 * responsável e só visitas). Alimenta a faixa "de meses anteriores continuam abertos".
 */
export async function contarAtrasadosAnterioresAgenda(ctx: ContextoUsuario, inicioDoMes: Date, filtros: { projetoId?: string; clienteId?: string; responsavel?: string | string[]; visitas?: boolean } = {}): Promise<number> {
  exigirAdministrador(ctx);
  // Mesma regra de `contarAtrasadosAnteriores`, contada no banco: aberto, fora de conferência, de mês anterior e já vencido
  // (o prazo conta atrasado só a partir do dia seguinte, então o limite é o menor entre o início do mês e hoje).
  const hoje = new Date(dataDeHojeEmSaoPaulo());
  return comContextoDeUsuario(ctx, (tx) => tx.tarefa.count({
    where: {
      ...whereTarefas({ projetoId: filtros.projetoId, clienteId: filtros.clienteId, responsavel: filtros.responsavel, pendentes: true }),
      ...(filtros.visitas ? { status: StatusTarefa.VISITA_REUNIAO_AGENDADA } : {}),
      prazo: { lt: inicioDoMes < hoje ? inicioDoMes : hoje },
      ...SEM_CONFERENCIA_EM_ANDAMENTO,
    },
  }));
}

/** Total sem filtros da mesma faixa exibida na Agenda interna. */
export async function contarAtrasadosAnterioresColaborador(ctx: ContextoUsuario, inicioDoMes: Date): Promise<number> {
  const fimDoMes = new Date(Date.UTC(inicioDoMes.getUTCFullYear(), inicioDoMes.getUTCMonth() + 1, 1) - 1);
  const { anteriores } = await carregarAgendaColaborador(ctx, inicioDoMes, fimDoMes);
  return contarAtrasadosAnteriores(anteriores, inicioDoMes);
}

type TarefaDaAgenda = TarefaParaProjecao & {
  id: string; nome: string; prazo: Date | null; status: StatusTarefa; periodicidade: Periodicidade | null; projeto: ItemAgenda["projeto"];
  responsavel: { nome: string } | null; responsavelUsuario: { nome: string } | null; emConferenciaDesde?: Date | null; codigo?: string;
  visita?: boolean; horaVisitaMinutos?: number | null;
  temResponsavel?: boolean;
};

function eventoRealDaTarefa(tarefa: TarefaDaAgenda, prazo: Date, responsaveis: ItemAgenda["responsaveis"]): ItemAgenda {
  return {
    id: tarefa.id, nome: tarefa.nome, prazo, status: tarefa.status, projeto: tarefa.projeto, responsaveis,
    responsavel: tarefa.responsavel ?? tarefa.responsavelUsuario, periodicidade: tarefa.periodicidade, projetada: false,
    emConferenciaDesde: tarefa.emConferenciaDesde ?? null,
  };
}

function eventoRealDoInterno(tarefa: TarefaDaAgenda, prazo: Date, responsaveis: ItemAgenda["responsaveis"]): ItemAgenda {
  return {
    ...eventoRealDaTarefa(tarefa, prazo, responsaveis),
    tipo: "tarefa", codigo: tarefa.codigo, visita: tarefa.visita, horaVisitaMinutos: tarefa.horaVisitaMinutos, temResponsavel: tarefa.temResponsavel,
  };
}

/** Transforma tarefas em itens da agenda: ocorrências gravadas no período mais as futuras projetadas. */
function montarItensAgenda<T extends TarefaDaAgenda>(
  tarefas: T[],
  inicio: Date,
  fim: Date,
  apenasVisitas: boolean | undefined,
  // Na administração, quem responde é o responsável gravado na tarefa (pessoa envolvida ou conta).
  responsaveisDe: (tarefa: T) => ItemAgenda["responsaveis"] = (tarefa) => {
    const quem = tarefa.responsavel ?? tarefa.responsavelUsuario;
    return quem ? [{ valor: "", nome: quem.nome, voce: false }] : [];
  },
  porRegistroESerie = false,
): ItemAgenda[] {
  // O predicado também atua como proteção de tipo para prazos nulos.
  const noPeriodo = (prazo: Date | null): prazo is Date => Boolean(prazo && prazo >= inicio && prazo <= fim);
  const itens: ItemAgenda[] = [];
  const serieDe = (tarefa: T) => tarefa.serieId ?? tarefa.id;
  const materializadas = indexarMaterializadas(tarefas.flatMap((t) => {
    if (!t.prazo && porRegistroESerie) return [];
    return [{ serieId: porRegistroESerie ? serieDe(t) : t.serieId, prazo: t.prazo ?? inicio }];
  }));
  for (const tarefa of tarefas) {
    // Inclui a ocorrência gravada quando está no período e corresponde ao filtro de visita.
    if (noPeriodo(tarefa.prazo) && (!apenasVisitas || tarefa.status === StatusTarefa.VISITA_REUNIAO_AGENDADA)) {
      const eventoReal = porRegistroESerie ? eventoRealDoInterno : eventoRealDaTarefa;
      itens.push(eventoReal(tarefa, tarefa.prazo, responsaveisDe(tarefa)));
    }
    // Tarefas sem recorrência ou prazo não geram ocorrências futuras.
    if (!tarefa.periodicidade || !tarefa.prazo) continue;
    // Projeta recorrências somente para a janela solicitada e marca-as como virtuais.
    const baseDaSerie = porRegistroESerie ? { ...tarefa, serieId: serieDe(tarefa) } : tarefa;
    for (const prazo of projetarOcorrenciasFuturas(baseDaSerie, inicio, fim, materializadas)) {
      if (apenasVisitas && tarefa.status !== StatusTarefa.VISITA_REUNIAO_AGENDADA) continue;
      const id = `projetada-${porRegistroESerie ? serieDe(tarefa) : tarefa.id}-${prazo.toISOString()}`;
      const projecao = { ...eventoRealDaTarefa(tarefa, prazo, responsaveisDe(tarefa)), id, projetada: true, emConferenciaDesde: null };
      itens.push(porRegistroESerie ? { ...projecao, tipo: "tarefa", codigo: tarefa.codigo, temResponsavel: tarefa.temResponsavel } : projecao);
    }
  }
  // A chave composta evita duplicar a mesma atividade quando séries recorrentes coincidem.
  const unicos = new Map<string, ItemAgenda>();
  for (const item of itens) unicos.set(porRegistroESerie ? item.id : `${item.projeto.id}:${item.nome}:${item.prazo.toISOString()}`, item);
  return [...unicos.values()].sort((a, b) => a.prazo.getTime() - b.prazo.getTime());
}

/** Calcula o indicador de prazo das tarefas usando a regra compartilhada do domínio. */
export function indicadorDePrazos(tarefas: Array<{ ativo: boolean; prazo: Date | null; status: StatusTarefa; emConferenciaDesde?: Date | null }>) {
  return calcularPercentualEmDia(tarefas.map((tarefa) => ({ ativo: tarefa.ativo, prazo: tarefa.prazo, status: tarefa.status, emConferenciaDesde: tarefa.emConferenciaDesde })));
}

/** Subtarefas sem prazo não entram no denominador do indicador de pontualidade. */
export function indicadorDePrazosSubtarefas(subtarefas: Array<{ ativo: boolean; prazo: Date | null; status: StatusSubtarefa; emConferenciaDesde?: Date | null }>) {
  return calcularPercentualEmDia(subtarefas.filter((subtarefa) => subtarefa.prazo !== null).map((subtarefa) => ({ ativo: subtarefa.ativo, prazo: subtarefa.prazo, status: subtarefa.status, emConferenciaDesde: subtarefa.emConferenciaDesde })));
}

/** Busca projeto e seus itens para detalhe administrativo, com opção de incluir desativados. */
export async function buscarProjeto(ctx: ContextoUsuario, projetoId: string, incluirDesativados = false) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const projeto = await tx.projeto.findFirst({
      where: { id: projetoId, ...(incluirDesativados ? {} : { ativo: true }) },
      include: {
        cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true, tipo: true, unidades: OPCOES_UNIDADE } },
        unidade: { select: { id: true, nome: true, ativo: true } },
        tarefas: {
          where: incluirDesativados ? {} : { ativo: true },
          include: { responsavel: { select: { nome: true, temAcesso: true, cargo: true } }, responsavelUsuario: { select: { nome: true, perfil: true } }, solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO, subtarefas: { where: incluirDesativados ? {} : { ativo: true }, include: { solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO } } },
          orderBy: [{ prazo: "asc" }, { nome: "asc" }],
        },
        // Os documentos de apoio de cada tarefa ficam no detalhe da tarefa (10/12/2026).
        documentos: { where: { tarefaId: null, ...(incluirDesativados ? {} : { ativo: true }) }, orderBy: { criadoEm: "desc" } },
        valorContratado: { select: { valorContratado: true, quantidadeParcelas: true } },
        // "Criado por" do Registro: o evento de criação gravado pelo gatilho (projetos anteriores a 10/12/2026 não têm).
        historico: { where: { evento: { in: ["CRIADO", "DUPLICADO"] } }, orderBy: { criadoEm: "asc" }, take: 1, select: { autorNome: true } },
      },
    });
    // Unifica pessoa envolvida e usuário da equipe no campo que a tela apresenta como responsável.
    return projeto ? {
      ...projeto,
      criadoPor: projeto.historico[0]?.autorNome ?? null,
      tarefas: projeto.tarefas.map((tarefa) => ({
        ...tarefa,
        responsavel: tarefa.responsavel ?? tarefa.responsavelUsuario,
        // Linha de baixo do responsável na lista de tarefas ("Equipe", "Colaborador externo", cargo da pessoa da empresa).
        papelDoResponsavel: tarefa.responsavel
          ? papelDoResponsavel({ tipo: "pessoa", temAcesso: tarefa.responsavel.temAcesso, cargo: tarefa.responsavel.cargo })
          : tarefa.responsavelUsuario ? papelDoResponsavel({ tipo: "usuario", perfil: tarefa.responsavelUsuario.perfil }) : null,
        emConferenciaDesde: emConferenciaDesde(tarefa.solicitacoesConclusao),
        subtarefas: tarefa.subtarefas.map((subtarefa) => ({ ...subtarefa, emConferenciaDesde: emConferenciaDesde(subtarefa.solicitacoesConclusao) })),
      })),
    } : null;
  });
}

/** Campos do projeto lidos pelos formulários de editar, duplicar e nova tarefa, sem a árvore de tarefas. */
export async function buscarProjetoParaFormulario(ctx: ContextoUsuario, projetoId: string, incluirDesativados = false) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) =>
    tx.projeto.findFirst({
      where: { id: projetoId, ...(incluirDesativados ? {} : { ativo: true }) },
      select: {
        id: true, nome: true, status: true, descricao: true, dataInicio: true, dataPrevistaConclusao: true,
        numeroProposta: true, clienteId: true, unidadeId: true,
        cliente: { select: { id: true, razaoSocial: true, tipo: true, unidades: OPCOES_UNIDADE } },
        unidade: { select: { id: true, nome: true, ativo: true } },
        valorContratado: { select: { valorContratado: true, quantidadeParcelas: true } },
      },
    }),
  );
}

async function carregarHistoricoOperacionalDaTarefa(
  tx: Prisma.TransactionClient,
  tarefa: { id: string; serieId: string | null; subtarefas: readonly { id: string }[] },
) {
  // Protótipo 05-tarefa: a última cobrança de cada subtarefa (linha "Última cobrança em") e, na tarefa recorrente, as
  // ocorrências anteriores da série com quantos comprovantes ficaram arquivados.
  const [cobrancas, anteriores] = await Promise.all([
    tarefa.subtarefas.length > 0
      ? tx.historicoItem.findMany({
        where: { evento: "COBRANCA", subtarefaId: { in: tarefa.subtarefas.map((s) => s.id) } },
        orderBy: { criadoEm: "desc" },
        select: { subtarefaId: true, criadoEm: true },
      })
      : Promise.resolve([]),
    tarefa.serieId
      ? tx.tarefa.findMany({
        where: { serieId: tarefa.serieId, id: { not: tarefa.id }, ativo: true, status: StatusTarefa.CONCLUIDO },
        orderBy: { prazo: "desc" },
        select: { id: true, prazo: true, numeroLocal: true },
      })
      : Promise.resolve([]),
  ]);
  const ultimaCobranca = new Map<string, Date>();
  for (const c of cobrancas) if (c.subtarefaId && !ultimaCobranca.has(c.subtarefaId)) ultimaCobranca.set(c.subtarefaId, c.criadoEm);
  const comprovantesAnteriores = anteriores.length > 0
    ? await tx.arquivoComprovante.count({
      where: { OR: [{ tarefaId: { in: anteriores.map((a) => a.id) } }, { subtarefa: { tarefaId: { in: anteriores.map((a) => a.id) } } }] },
    })
    : 0;
  return { ultimaCobranca, ocorrenciasAnteriores: { itens: anteriores, comprovantes: comprovantesAnteriores } };
}

/** Busca tarefa, subtarefas e responsáveis para o detalhe ou edição administrativa. */
export async function buscarTarefa(ctx: ContextoUsuario, tarefaId: string, incluirDesativados = false) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const tarefa = await tx.tarefa.findFirst({
      where: { id: tarefaId, ...(incluirDesativados ? {} : { ativo: true }) },
      include: {
        projeto: { include: { cliente: { select: { razaoSocial: true, numeroIdentificacao: true } } } },
        responsavel: { select: { id: true, nome: true, temAcesso: true, cargo: true } },
        responsavelUsuario: { select: { id: true, nome: true, perfil: true } },
        solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
        documentos: { where: { ativo: true }, select: { id: true, nome: true, link: true }, orderBy: { criadoEm: "asc" } },
        subtarefas: {
          where: incluirDesativados ? {} : { ativo: true },
          include: {
            atribuidoA: { select: { nome: true } },
            atribuidoAUsuario: { select: { nome: true } },
            solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
          },
          orderBy: { criadoEm: "asc" },
        },
      },
    });
    if (!tarefa) return null;
    const { ultimaCobranca, ocorrenciasAnteriores } = await carregarHistoricoOperacionalDaTarefa(tx, tarefa);
    // A interface recebe uma única propriedade para os dois tipos de responsável.
    return {
      ...tarefa,
      responsavel: tarefa.responsavel ?? tarefa.responsavelUsuario,
      emConferenciaDesde: emConferenciaDesde(tarefa.solicitacoesConclusao),
      ocorrenciasAnteriores,
      subtarefas: tarefa.subtarefas.map((subtarefa) => ({
        ...subtarefa,
        emConferenciaDesde: emConferenciaDesde(subtarefa.solicitacoesConclusao),
        ultimaCobranca: ultimaCobranca.get(subtarefa.id) ?? null,
      })),
    };
  });
}

/** Lista projetos ao alcance do colaborador por atribuição ou por tarefas ativas vinculadas. */
export async function listarProjetosAtribuidos(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") throw new Error("Visão exclusiva de colaboradores.");
  return comContextoDeUsuario(ctx, async (tx) => {
    // O acesso pode vir da atribuição explícita ao projeto ou de uma tarefa nele contida.
    const [atribuicoes, usuario] = await Promise.all([
      tx.atribuicao.findMany({ where: { usuarioId: ctx.usuarioId, entidadeTipo: "PROJETO" }, select: { entidadeId: true } }),
      tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { pessoaEnvolvidaId: true } }),
    ]);
    const pessoaEnvolvidaId = usuario?.pessoaEnvolvidaId ?? null;
    const projetos = await tx.projeto.findMany({
      // A subconsulta de tarefas roda na mesma transação, então a RLS de tarefas continua limitando o alcance.
      where: { ativo: true, OR: [{ id: { in: atribuicoes.map((a) => a.entidadeId) } }, { tarefas: { some: { ativo: true } } }] },
      select: { id: true, nome: true, numeroLocal: true, ativo: true, status: true, clienteId: true,
        dataPrevistaConclusao: true, cliente: { select: { razaoSocial: true, numeroIdentificacao: true } }, tarefas: { where: { ativo: true }, select: { id: true, numeroLocal: true, nome: true, prazo: true, status: true, ativo: true, responsavelUsuarioId: true, responsavelId: true, solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO, subtarefas: { where: { ativo: true }, select: { status: true, ativo: true, prazo: true, atribuidoAUsuarioId: true, atribuidoAId: true, solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO } } } } },
      orderBy: { dataPrevistaConclusao: "asc" },
    });
    // "Minhas pendências" e "minhas atrasadas": os itens abertos em que o colaborador é o responsável (usuário ou pessoa envolvida).
    const euNaTarefa = (t: { responsavelUsuarioId: string | null; responsavelId: string | null }) => t.responsavelUsuarioId === ctx.usuarioId || (!!pessoaEnvolvidaId && t.responsavelId === pessoaEnvolvidaId);
    const euNaSubtarefa = (s: { atribuidoAUsuarioId: string | null; atribuidoAId: string | null }) => s.atribuidoAUsuarioId === ctx.usuarioId || (!!pessoaEnvolvidaId && s.atribuidoAId === pessoaEnvolvidaId);
    return projetos.map((projetoBruto) => {
      // O instante do envio acompanha cada tarefa e subtarefa: item em conferência não conta atraso (etapa 2).
      const projeto = {
        ...projetoBruto,
        tarefas: projetoBruto.tarefas.map((t) => ({
          ...t,
          emConferenciaDesde: emConferenciaDesde(t.solicitacoesConclusao),
          subtarefas: t.subtarefas.map((s) => ({ ...s, emConferenciaDesde: emConferenciaDesde(s.solicitacoesConclusao) })),
        })),
      };
      const { pendencias, atrasadas } = contarMinhasPendencias(
        projeto.tarefas.filter(euNaTarefa),
        projeto.tarefas.flatMap((t) => t.subtarefas.filter(euNaSubtarefa)),
      );
      return { ...projeto, minhasPendencias: pendencias, minhasAtrasadas: atrasadas };
    });
  });
}

/** Busca o projeto do colaborador somente se houver atribuição ou tarefa ativa no projeto. */
export async function buscarProjetoAtribuido(ctx: ContextoUsuario, projetoId: string) {
  if (ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") throw new Error("Visão exclusiva de colaboradores.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const [acessoAoProjeto, tarefas] = await Promise.all([
      tx.atribuicao.findFirst({ where: { usuarioId: ctx.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId } }),
      tx.tarefa.findMany({ where: { projetoId, ativo: true }, select: { id: true } }),
    ]);
    // O id da URL não basta: sem um vínculo próprio, o resultado é ocultado.
    if (!acessoAoProjeto && tarefas.length === 0) return null;
    const documento = { id: true, nome: true, link: true } as const;
    const projeto = await tx.projeto.findFirst({
      where: { id: projetoId, ativo: true },
      select: {
        id: true, numeroLocal: true, nome: true, status: true, descricao: true, clienteId: true,
        dataInicio: true, dataPrevistaConclusao: true, criadoEm: true, atualizadoEm: true,
        historico: { where: { evento: { in: ["CRIADO", "DUPLICADO"] } }, orderBy: { criadoEm: "asc" }, take: 1, select: { autorNome: true } },
        cliente: { select: { razaoSocial: true, numeroIdentificacao: true, documentos: {
          where: { ativo: true, projetoId: null }, select: documento, orderBy: { criadoEm: "desc" },
        } } },
        documentos: { where: { ativo: true }, select: documento, orderBy: { criadoEm: "desc" } },
        tarefas: { where: { ativo: true }, orderBy: [{ prazo: "asc" }, { nome: "asc" }], select: {
          id: true, numeroLocal: true, nome: true, prazo: true, status: true, ativo: true, periodicidade: true,
          responsavelUsuarioId: true, responsavelId: true, responsavel: { select: { id: true, nome: true } },
          solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
          subtarefas: { where: { ativo: true }, select: {
            id: true, status: true, ativo: true, prazo: true, atribuidoAUsuarioId: true, atribuidoAId: true,
            solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
          } },
        } },
      },
    });
    if (!projeto) return null;
    const [eu, contas, atribuicoesPorItem] = await Promise.all([
      tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { nome: true, pessoaEnvolvidaId: true } }),
      ctx.perfil === "ADMIN_INTERNO" && projeto.tarefas.length
        ? tx.$queryRaw<LinhaResponsavel[]>`SELECT tipo, item_id, usuario_id, nome, externo, pessoa_envolvida_id
            FROM responsaveis_da_equipe(${projeto.tarefas.map(t => t.id)}::text[])`
        : [],
      ctx.perfil === "ADMIN_INTERNO" && !acessoAoProjeto && projeto.tarefas.length
        ? tx.atribuicao.findMany({ where: { usuarioId: ctx.usuarioId, entidadeTipo: "TAREFA", entidadeId: { in: projeto.tarefas.map(t => t.id) } }, select: { entidadeId: true } })
        : [],
    ]);
    const atribuidasAMim = new Set(atribuicoesPorItem.map(a => a.entidadeId));
    const contasPorItem = agruparContasPorItem(contas);
    const souResponsavel = (usuarioId: string | null, pessoaId: string | null) =>
      usuarioId === ctx.usuarioId || (pessoaId !== null && pessoaId === eu?.pessoaEnvolvidaId);
    const tarefasDoProjeto = projeto.tarefas.map(t => {
      const minha = souResponsavel(t.responsavelUsuarioId, t.responsavelId);
      const daTarefa = contasPorItem.get(`TAREFA:${t.id}`) ?? [];
      // Com acesso só pelo item, a função da equipe pode omitir até o próprio usuário.
      if (minha && eu && !daTarefa.some(c => c.usuario_id === ctx.usuarioId)) {
        daTarefa.push({ tipo: "TAREFA", item_id: t.id, usuario_id: ctx.usuarioId, nome: eu.nome,
          externo: ctx.perfil === "ADMIN_EXTERNO", pessoa_envolvida_id: eu.pessoaEnvolvidaId });
      }
      return {
        ...t, minha, responsaveis: montarResponsaveis(ctx.usuarioId, daTarefa, t.responsavel),
        categoria: categoriaDePendencia(minha || atribuidasAMim.has(t.id) || daTarefa.some(c => c.usuario_id === ctx.usuarioId), daTarefa),
        emConferenciaDesde: emConferenciaDesde(t.solicitacoesConclusao),
        subtarefas: t.subtarefas.map(s => {
          const minha = souResponsavel(s.atribuidoAUsuarioId, s.atribuidoAId);
          return {
            ...s, minha, categoria: categoriaDePendencia(minha, contasPorItem.get(`SUBTAREFA:${s.id}`) ?? []),
            emConferenciaDesde: emConferenciaDesde(s.solicitacoesConclusao),
          };
        }),
      };
    });
    return {
      ...projeto, criadoPor: projeto.historico[0]?.autorNome, tarefas: tarefasDoProjeto,
      pendencias: pendenciasDoProjetoInterno(tarefasDoProjeto),
      minhas: contarMinhasPendencias(tarefasDoProjeto.filter(t => t.minha), tarefasDoProjeto.flatMap(t => t.subtarefas.filter(s => s.minha))),
    };
  });
}

/** Lista tarefas alcançadas por atribuição direta, responsabilidade ou subtarefa atribuída. */
export async function listarTarefasAtribuidas(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") {
    throw new Error("Visão exclusiva de colaboradores.");
  }
  return comContextoDeUsuario(ctx, async (tx) => {
    const [usuario, atribuicoes] = await Promise.all([
      tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { pessoaEnvolvidaId: true } }),
      tx.atribuicao.findMany({ where: { usuarioId: ctx.usuarioId, entidadeTipo: "TAREFA" }, select: { entidadeId: true } }),
    ]);
    // Usuário e pessoa envolvida podem representar a mesma pessoa vinculada à conta.
    const responsavelDaSubtarefa = {
      OR: [
        { atribuidoAUsuarioId: ctx.usuarioId },
        ...(usuario?.pessoaEnvolvidaId ? [{ atribuidoAId: usuario.pessoaEnvolvidaId }] : []),
      ],
    };
    const responsavelDaTarefa = {
      OR: [
        { responsavelUsuarioId: ctx.usuarioId },
        ...(usuario?.pessoaEnvolvidaId ? [{ responsavelId: usuario.pessoaEnvolvidaId }] : []),
      ],
    };
    const tarefas = await tx.tarefa.findMany({
      where: {
        ativo: true,
        OR: [
          { id: { in: atribuicoes.map((a) => a.entidadeId) } },
          responsavelDaTarefa,
          { subtarefas: { some: { ativo: true, ...responsavelDaSubtarefa } } },
        ],
      },
      include: {
        projeto: { select: { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } } },
        // O pedido mais recente de cada item vale para "aguardando outras pessoas" (pendente) e para os grupos de
        // comprovante (pendente = aguardando conferência; rejeitado = devolvida). Pendente é sempre o mais recente.
        solicitacoesConclusao: { orderBy: { solicitadoEm: "desc" }, take: 1, select: { id: true, status: true, comentarioDecisao: true, solicitadoEm: true, quantidadeArquivos: true } },
        subtarefas: {
          where: { ativo: true },
          select: {
            id: true,
            titulo: true,
            prazo: true,
            status: true,
            ativo: true,
            atribuidoAId: true,
            atribuidoAUsuarioId: true,
            atribuidoA: { select: { nome: true } },
            solicitacoesConclusao: { orderBy: { solicitadoEm: "desc" }, take: 1, select: { id: true, status: true, comentarioDecisao: true, solicitadoEm: true, quantidadeArquivos: true } },
          },
        },
        _count: { select: { subtarefas: { where: { ativo: true, status: { not: StatusSubtarefa.CANCELADO }, atribuidoAId: null, atribuidoAUsuarioId: null } } } },
      },
      orderBy: [{ prazo: "asc" }, { nome: "asc" }],
    });
    const eu = { usuarioId: ctx.usuarioId, pessoaEnvolvidaId: usuario?.pessoaEnvolvidaId ?? null };
    const atribuidasATarefa = new Set(atribuicoes.map((a) => a.entidadeId));
    return tarefas.map((tarefa) => {
      const pendentes = <T extends { status: string }>(lista: T[]) => lista.filter((pedido) => pedido.status === StatusSolicitacaoConclusao.PENDENTE);
      // Pedido pendente com comprovante = em conferência: o prazo do item não conta (etapa 2).
      const subtarefas = tarefa.subtarefas.map((sub) => ({
        ...sub,
        emConferenciaDesde: emConferenciaDesde(sub.solicitacoesConclusao),
        solicitacoesConclusao: pendentes(sub.solicitacoesConclusao),
        minha: sub.atribuidoAUsuarioId === ctx.usuarioId || (!!eu.pessoaEnvolvidaId && sub.atribuidoAId === eu.pessoaEnvolvidaId),
      }));
      const doColaborador = { ...tarefa, emConferenciaDesde: emConferenciaDesde(tarefa.solicitacoesConclusao), solicitacoesConclusao: pendentes(tarefa.solicitacoesConclusao), subtarefas };
      const meu = atribuidasATarefa.has(tarefa.id) || tarefa.responsavelUsuarioId === ctx.usuarioId || (!!eu.pessoaEnvolvidaId && tarefa.responsavelId === eu.pessoaEnvolvidaId);
      const { situacao, motivoDevolucao } = situacaoDaTarefaDoColaborador(
        {
          status: tarefa.status,
          ativo: tarefa.ativo,
          meu,
          ultimaSolicitacao: tarefa.solicitacoesConclusao[0] ?? null,
        },
        tarefa.subtarefas.map((sub) => ({
          status: sub.status,
          ativo: sub.ativo,
          meu: sub.atribuidoAUsuarioId === ctx.usuarioId || (!!eu.pessoaEnvolvidaId && sub.atribuidoAId === eu.pessoaEnvolvidaId),
          ultimaSolicitacao: sub.solicitacoesConclusao[0] ?? null,
        })),
      );
      return { ...doColaborador, meu, situacaoEnvio: situacao, motivoDevolucao };
    });
  });
}

/**
 * Subtarefas em que o colaborador interno é o responsável, para a lista "Minhas tarefas" (tarefas e subtarefas juntas, como no
 * protótipo). A consulta roda com o contexto dele, então a RLS limita ao que ele alcança; subtarefa de outra pessoa não vem.
 */
export async function listarSubtarefasAtribuidas(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Visão exclusiva do colaborador interno.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const usuario = await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { pessoaEnvolvidaId: true } });
    const subtarefas = await tx.subtarefa.findMany({
      where: {
        ativo: true,
        tarefa: { ativo: true, projeto: { ativo: true } },
        OR: [{ atribuidoAUsuarioId: ctx.usuarioId }, ...(usuario?.pessoaEnvolvidaId ? [{ atribuidoAId: usuario.pessoaEnvolvidaId }] : [])],
      },
      select: {
        id: true,
        numeroLocal: true,
        titulo: true,
        prazo: true,
        status: true,
        ativo: true,
        comprovanteExigido: true,
        solicitacoesConclusao: { orderBy: { solicitadoEm: "desc" }, take: 1, select: { status: true, solicitadoEm: true, quantidadeArquivos: true } },
        tarefa: {
          select: {
            id: true,
            nome: true,
            numeroLocal: true,
            projeto: { select: { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } } },
          },
        },
      },
      orderBy: [{ prazo: { sort: "asc", nulls: "last" } }, { titulo: "asc" }],
    });
    return subtarefas.map(({ solicitacoesConclusao, ...subtarefa }) => ({
      ...subtarefa,
      pedidoPendente: solicitacoesConclusao[0]?.status === StatusSolicitacaoConclusao.PENDENTE,
      emConferenciaDesde: emConferenciaDesde(solicitacoesConclusao),
    }));
  });
}

/** Um mesmo conjunto de esperas para o Painel, os cartões de projeto, Minhas tarefas e seu PDF. */
export async function carregarTrabalhoDoInterno(ctx: ContextoUsuario) {
  const [tarefas, conferencias] = await Promise.all([listarTarefasAtribuidas(ctx), listarConferenciasDoInterno(ctx)]);
  const esperas = mapearEsperasDoInterno(tarefas, new Set(conferencias.map((pedido) => pedido.id)));
  return { tarefas, conferencias, esperas };
}

/** Busca detalhe da tarefa e calcula capacidades específicas do colaborador atual. */
export async function buscarTarefaParaColaborador(ctx: ContextoUsuario, tarefaId: string, {
  incluirResumoInterno = false, subtarefaDoExterno,
}: { incluirResumoInterno?: boolean; subtarefaDoExterno?: string } = {}) {
  if (ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") throw new Error("Visão exclusiva de colaboradores.");
  const focoDoExterno = ctx.perfil === "ADMIN_EXTERNO" && subtarefaDoExterno !== undefined;
  return comContextoDeUsuario(ctx, async (tx) => {
    const [usuario, tarefa] = await Promise.all([
      tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { nome: true, pessoaEnvolvidaId: true } }),
      tx.tarefa.findFirst({
      where: { id: tarefaId, ativo: true, ...(focoDoExterno && { projeto: { ativo: true } }) },
      select: {
        id: true, numeroLocal: true, projetoId: true, nome: true, descricao: true, prazo: true, status: true, periodicidade: true, responsavelId: true, responsavelUsuarioId: true, criadoEm: true, criadoPorNome: true,
        horaVisitaMinutos: ctx.perfil === "ADMIN_INTERNO",
        comprovanteExigido: true, comprovanteQuantidade: true, comprovanteInstrucoes: true, comprovanteExemploChave: true,
        ativo: true, prazoOriginal: true, diaSemana: true, serieId: true, serieEncerradaEm: true, diasAntecedencia: true,
        responsavel: { select: { id: true, nome: true } },
        projeto: { select: { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } } },
        // Documentos de apoio da tarefa; a RLS de documentos decide o que o colaborador lê.
        documentos: { where: { ativo: true }, select: { id: true, nome: true, link: true }, orderBy: { criadoEm: "asc" } },
        subtarefas: {
          where: { ativo: true, ...(focoDoExterno && { id: subtarefaDoExterno }) },
          select: {
            id: true, numeroLocal: true, titulo: true, descricao: true, prazo: true, status: true, etiquetas: true,
            comprovanteExigido: true, comprovanteQuantidade: true, comprovanteInstrucoes: true, comprovanteExemploChave: true,
            atribuidoAId: true, atribuidoAUsuarioId: true,
            atribuidoA: { select: { id: true, nome: true } },
            atribuidoAUsuario: { select: { nome: true } },
            criadoEm: true,
            criadoPorNome: true,
          },
        },
      },
      }),
    ]);
    // Retorna null sem distinguir inexistência de falta de acesso ao registro.
    if (!tarefa) return null;
    const minhaSubtarefa = (subtarefa: { atribuidoAUsuarioId: string | null; atribuidoAId: string | null }) =>
      subtarefa.atribuidoAUsuarioId === ctx.usuarioId
      || (usuario?.pessoaEnvolvidaId != null && subtarefa.atribuidoAId === usuario.pessoaEnvolvidaId);
    if (focoDoExterno && !tarefa.subtarefas.some(minhaSubtarefa)) return null;

    const atribuicoes = await tx.atribuicao.findMany({
      where: { usuarioId: ctx.usuarioId, OR: [{ entidadeTipo: "PROJETO", entidadeId: tarefa.projetoId }, { entidadeTipo: "TAREFA", entidadeId: tarefa.id }] },
      select: { entidadeTipo: true },
    });
    // Compara o vínculo direto com a conta e com a pessoa envolvida associada a essa conta.
    const responsavelDiretoDaTarefa = tarefa.responsavelUsuarioId === ctx.usuarioId
      || (usuario?.pessoaEnvolvidaId != null && tarefa.responsavelId === usuario.pessoaEnvolvidaId);
    const internoDoProjeto = ctx.perfil === "ADMIN_INTERNO" && atribuicoes.some((a) => a.entidadeTipo === "PROJETO");
    const mostrarResumo = incluirResumoInterno && internoDoProjeto;
    const [historicoOperacional, contas] = mostrarResumo ? await Promise.all([
      carregarHistoricoOperacionalDaTarefa(tx, tarefa),
      tx.$queryRaw<LinhaResponsavel[]>`SELECT tipo, item_id, usuario_id, nome, externo, pessoa_envolvida_id FROM responsaveis_da_equipe(${[tarefa.id]}::text[])`,
    ]) : [null, []];
    const contasPorItem = agruparContasPorItem(contas);
    const contaDaSessao: LinhaResponsavel[] = !mostrarResumo && responsavelDiretoDaTarefa && usuario
      ? [{ tipo: "TAREFA", item_id: tarefa.id, usuario_id: ctx.usuarioId, nome: usuario.nome, externo: false, pessoa_envolvida_id: usuario.pessoaEnvolvidaId }]
      : [];

    // ADMIN_INTERNO recebe alcance por projeto; ADMIN_EXTERNO, por tarefa.
    const podeConcluirTarefa = responsavelDiretoDaTarefa || (ctx.perfil === "ADMIN_INTERNO"
      ? atribuicoes.some((a) => a.entidadeTipo === "PROJETO")
      : atribuicoes.some((a) => a.entidadeTipo === "TAREFA"));

    const solicitacoesPendentes = await tx.solicitacaoConclusao.findMany({
      where: {
        status: StatusSolicitacaoConclusao.PENDENTE,
        OR: [
          { tarefaId: tarefa.id },
          { subtarefaId: { in: tarefa.subtarefas.map((subtarefa) => subtarefa.id) } },
        ],
      },
      select: { id: true, tarefaId: true, subtarefaId: true, solicitadoPorId: true, solicitadoPorNome: true, solicitadoEm: true },
    });
    // Separa a solicitação da tarefa das solicitações de cada subtarefa para a UI.
    const solicitacaoTarefa = solicitacoesPendentes.find((pedido) => pedido.tarefaId === tarefa.id) ?? null;
    const solicitacoesPorSubtarefa = new Map(solicitacoesPendentes.filter((pedido) => pedido.subtarefaId).map((pedido) => [pedido.subtarefaId!, pedido]));

    // Envios (pedidos com comprovantes, de todos os estados) e arquivos anexados ainda não enviados (rascunhos).
    const envios = await carregarEnvios(tx, ctx, tarefa.id, tarefa.subtarefas.map((subtarefa) => subtarefa.id));
    const rascunhos = await tx.arquivoComprovante.findMany({
      where: {
        solicitacaoId: null,
        enviadoPorId: ctx.usuarioId,
        OR: [{ tarefaId: tarefa.id }, { subtarefaId: { in: tarefa.subtarefas.map((subtarefa) => subtarefa.id) } }],
      },
      select: { id: true, tarefaId: true, subtarefaId: true, nomeOriginal: true, tipo: true, tamanhoBytes: true },
      orderBy: { enviadoEm: "asc" },
    });

    return {
      ...tarefa,
      podeConcluirTarefa,
      responsavelDaSessao: responsavelDiretoDaTarefa,
      /** O interno está atribuído ao projeto da tarefa (pode duplicar e, nas entregas seguintes, editar e cancelar). */
      internoDoProjeto,
      ocorrenciasAnteriores: historicoOperacional?.ocorrenciasAnteriores,
      responsaveisDoResumo: incluirResumoInterno && ctx.perfil === "ADMIN_INTERNO"
        ? montarResponsaveis(ctx.usuarioId, contasPorItem.get(`TAREFA:${tarefa.id}`) ?? contaDaSessao, tarefa.responsavel)
        : [],
      podeCriarSubtarefas: internoDoProjeto && tarefa.status !== StatusTarefa.CONCLUIDO && tarefa.status !== StatusTarefa.CANCELADO,
      solicitacaoConclusao: solicitacaoTarefa,
      enviosDaTarefa: envios.filter((envio) => envio.tarefaId === tarefa.id),
      rascunhosDaTarefa: rascunhos.filter((arquivo) => arquivo.tarefaId === tarefa.id),
      situacaoEnvioDaTarefa: situacaoDoEnvio(tarefa, envios.find((envio) => envio.tarefaId === tarefa.id) ?? null),
      emConferenciaDesde: emConferenciaDesde(envios.filter((envio) => envio.tarefaId === tarefa.id)),
      subtarefas: tarefa.subtarefas.map((subtarefa) => ({
        ...subtarefa,
        responsaveisDoResumo: mostrarResumo ? montarResponsaveis(ctx.usuarioId, contasPorItem.get(`SUBTAREFA:${subtarefa.id}`) ?? [], subtarefa.atribuidoA) : [],
        ultimaCobranca: historicoOperacional?.ultimaCobranca.get(subtarefa.id),
        solicitacaoConclusao: solicitacoesPorSubtarefa.get(subtarefa.id) ?? null,
        envios: envios.filter((envio) => envio.subtarefaId === subtarefa.id),
        rascunhos: rascunhos.filter((arquivo) => arquivo.subtarefaId === subtarefa.id),
        situacaoEnvio: situacaoDoEnvio(subtarefa, envios.find((envio) => envio.subtarefaId === subtarefa.id) ?? null),
        emConferenciaDesde: emConferenciaDesde(envios.filter((envio) => envio.subtarefaId === subtarefa.id)),
        responsavelDaSessao: minhaSubtarefa(subtarefa),
      })),
    };
  });
}

/**
 * Envios (pedidos de conclusão, de qualquer estado) de uma tarefa e de suas subtarefas, do mais novo para o mais antigo, com os
 * arquivos de cada um. A RLS decide o que cada perfil enxerga: o colaborador vê os próprios envios, o interno vê os do projeto
 * dele e a administração vê todos. `podeDecidir` diz se o perfil atual pode confirmar ou devolver um pedido pendente.
 */
async function carregarEnvios(tx: Prisma.TransactionClient, ctx: ContextoUsuario, tarefaId: string, subtarefaIds: string[]) {
  const envios = await tx.solicitacaoConclusao.findMany({
    where: { OR: [{ tarefaId }, { subtarefaId: { in: subtarefaIds } }] },
    orderBy: { solicitadoEm: "desc" },
    select: {
      id: true, tarefaId: true, subtarefaId: true, status: true, solicitadoPorId: true, solicitadoPorNome: true, solicitadoEm: true,
      observacaoEnvio: true, decididoPorNome: true, decididoEm: true, comentarioDecisao: true, quantidadeArquivos: true,
      arquivos: { select: { id: true, nomeOriginal: true, tipo: true, tamanhoBytes: true, enviadoEm: true }, orderBy: { enviadoEm: "asc" } },
      anexosApoio: { select: { id: true, nomeOriginal: true, tipo: true, tamanhoBytes: true, enviadoEm: true }, orderBy: { enviadoEm: "asc" } },
    },
  });
  const decisoes = new Map<string, boolean>();
  for (const envio of envios) {
    if (envio.status !== StatusSolicitacaoConclusao.PENDENTE) continue;
    if (ctx.perfil === "ADMIN") decisoes.set(envio.id, true);
    else if (ctx.perfil === "ADMIN_INTERNO") {
      const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pode_decidir_solicitacao_delegada(${envio.id}) AS ok`;
      decisoes.set(envio.id, ok);
    }
  }
  return envios.map((envio) => ({ ...envio, podeDecidir: decisoes.get(envio.id) === true }));
}

/** Envios de uma tarefa e de suas subtarefas para a conferência (administração e interno do projeto). */
export async function listarEnviosDaTarefa(ctx: ContextoUsuario, tarefaId: string) {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO") throw new Error("Ação não disponível para este perfil.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const subtarefas = await tx.subtarefa.findMany({ where: { tarefaId }, select: { id: true } });
    return carregarEnvios(tx, ctx, tarefaId, subtarefas.map((subtarefa) => subtarefa.id));
  });
}

function exigirAdministrador(ctx: ContextoUsuario): void {
  // As actions de gestão verificam perfil no servidor, mesmo se um botão for acessado diretamente.
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
}

function exigirColaboradorOuAdministrador(ctx: ContextoUsuario): void {
  // O cliente não pode alterar estado de tarefa nem de solicitação.
  if (ctx.perfil === "CLIENTE") throw new Error("Ação não disponível para este perfil.");
}

function validarNome(nome: string, entidade: string): string {
  // A forma persistida nunca começa nem termina com espaços e não pode ser vazia.
  const valor = nome.trim();
  if (!valor) throw new Error(`Informe o nome ${entidade}.`);
  return valor;
}

function validarDatasProjeto(dados: DadosProjeto): void {
  // Compara datas civis já normalizadas pelo formulário e evita uma previsão anterior ao início.
  if (dados.dataInicio && dados.dataPrevistaConclusao && dados.dataPrevistaConclusao < dados.dataInicio) {
    throw new Error("A data prevista de conclusão não pode ser anterior à data de início.");
  }
}

async function sincronizarAtribuicaoAutomatica(
  tx: Prisma.TransactionClient,
  tarefaId: string,
  pessoaEnvolvidaId: string | null | undefined,
): Promise<string | null> {
  // Só pessoas envolvidas com acesso habilitado geram uma atribuição de usuário automaticamente.
  if (!pessoaEnvolvidaId) return null;
  const pessoa = await tx.pessoaEnvolvida.findUnique({
    where: { id: pessoaEnvolvidaId },
    include: { usuario: true },
  });
  if (pessoa?.temAcesso && pessoa.usuario) {
    // upsert torna a sincronização idempotente se a atribuição já existir.
    await tx.atribuicao.upsert({
      where: {
        usuarioId_entidadeTipo_entidadeId: {
          usuarioId: pessoa.usuario.id,
          entidadeTipo: "TAREFA",
          entidadeId: tarefaId,
        },
      },
      create: { usuarioId: pessoa.usuario.id, entidadeTipo: "TAREFA", entidadeId: tarefaId },
      update: {},
    });
    return pessoa.usuario.id;
  }
  return null;
}

/**
 * Fase 4: o colaborador externo só atua em projetos da própria empresa (o cliente da pessoa envolvida dele). O externo antigo,
 * sem empresa, mantém o que já tinha, mas não recebe item novo (decisão 3a). O externo de prestador de serviço atua em qualquer
 * cliente; com o prestador desativado, também só mantém o que já tinha. Os gatilhos do banco conferem de novo a empresa.
 */
async function conferirEmpresaDoExterno(
  tx: Prisma.TransactionClient,
  usuarioId: string,
  projetoId: string,
  novo: boolean,
): Promise<void> {
  const [usuario, projeto] = await Promise.all([
    tx.usuario.findUnique({
      where: { id: usuarioId },
      select: { perfil: true, pessoaEnvolvida: { select: { clienteId: true } }, prestador: { select: { ativo: true } } },
    }),
    tx.projeto.findUnique({ where: { id: projetoId }, select: { clienteId: true } }),
  ]);
  if (usuario?.perfil !== "ADMIN_EXTERNO" || !projeto) return;
  const situacao = situacaoDoExterno(usuario.pessoaEnvolvida?.clienteId, projeto.clienteId, usuario.prestador);
  if (situacao === "outra_empresa") throw new Error(MENSAGEM_OUTRA_EMPRESA);
  if (situacao === "sem_empresa" && novo) throw new Error(MENSAGEM_SEM_EMPRESA);
  if (situacao === "prestador_inativo" && novo) throw new Error(MENSAGEM_PRESTADOR_INATIVO);
}

async function validarResponsavel(
  tx: Prisma.TransactionClient,
  projetoId: string,
  pessoaEnvolvidaId: string | null | undefined,
  usuarioId: string | null | undefined,
  /** Responsável da equipe antes da edição: manter o mesmo externo sem empresa não é atribuição nova. */
  anteriorUsuarioId: string | null = null,
): Promise<void> {
  // Uma tarefa pode ter responsável de cliente ou da equipe, nunca os dois simultaneamente.
  if (pessoaEnvolvidaId && usuarioId) throw new Error("Informe apenas um tipo de responsável.");
  if (pessoaEnvolvidaId) {
    const pessoa = await tx.pessoaEnvolvida.findFirst({
      where: { id: pessoaEnvolvidaId, ativo: true, cliente: { projetos: { some: { id: projetoId } } } },
      select: { id: true },
    });
    if (!pessoa) throw new Error("A pessoa envolvida não pertence ao cliente deste projeto.");
  }
  if (usuarioId) {
    const usuario = await tx.usuario.findFirst({
      where: { id: usuarioId, ativo: true, perfil: { in: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"] } },
      select: { id: true },
    });
    if (!usuario) throw new Error("O responsável da equipe não está ativo ou não possui perfil de colaborador.");
    await conferirEmpresaDoExterno(tx, usuarioId, projetoId, usuarioId !== anteriorUsuarioId);
  }
}

/** Cada subtarefa precisa de exatamente um responsável: equipe ativa ou pessoa ativa do cliente. */
async function validarResponsavelSubtarefa(
  tx: Prisma.TransactionClient,
  tarefaId: string,
  pessoaEnvolvidaId: string | null | undefined,
  usuarioId: string | null | undefined,
  /** Responsável da equipe antes da edição: manter o mesmo externo sem empresa não é atribuição nova. */
  anteriorUsuarioId: string | null = null,
  /** O externo que cria a própria subtarefa não está recebendo nada novo de outra pessoa. */
  exigirEmpresa = true,
): Promise<void> {
  if (!pessoaEnvolvidaId && !usuarioId) throw new Error("Selecione o responsável pela subtarefa.");
  if (pessoaEnvolvidaId && usuarioId) throw new Error("Informe apenas um responsável pela subtarefa.");

  if (pessoaEnvolvidaId) {
    const pessoa = await tx.pessoaEnvolvida.findFirst({
      where: {
        id: pessoaEnvolvidaId,
        ativo: true,
        cliente: { projetos: { some: { tarefas: { some: { id: tarefaId } } } } },
      },
      select: { id: true },
    });
    if (!pessoa) throw new Error("O responsável da subtarefa precisa ser uma pessoa ativa deste cliente.");
  }

  if (usuarioId) {
    const usuario = await tx.usuario.findFirst({
      where: { id: usuarioId, ativo: true, perfil: { in: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"] } },
      select: { id: true },
    });
    if (!usuario) throw new Error("O responsável da equipe não está ativo ou não possui perfil de colaborador.");
    const tarefa = await tx.tarefa.findUnique({ where: { id: tarefaId }, select: { projetoId: true } });
    if (tarefa) await conferirEmpresaDoExterno(tx, usuarioId, tarefa.projetoId, exigirEmpresa && usuarioId !== anteriorUsuarioId);
  }
}

async function usuarioDaResponsabilidadeSubtarefa(
  tx: Prisma.TransactionClient,
  pessoaEnvolvidaId: string | null | undefined,
  usuarioId: string | null | undefined,
): Promise<string | null> {
  // Responsável já informado como usuário não exige consulta adicional.
  if (usuarioId) return usuarioId;
  if (!pessoaEnvolvidaId) return null;
  // Resolve a conta ligada à pessoa apenas quando ela habilitou acesso ao sistema.
  const pessoa = await tx.pessoaEnvolvida.findUnique({
    where: { id: pessoaEnvolvidaId },
    select: { temAcesso: true, usuario: { select: { id: true, ativo: true } } },
  });
  return pessoa?.temAcesso && pessoa.usuario?.ativo ? pessoa.usuario.id : null;
}

/** Confere as parcelas no servidor (o formulário já converte; chamada direta também passa por aqui). */
function parcelasValidas(valor: number | null | undefined): number | null {
  if (valor == null) return null;
  return interpretarQuantidadeParcelas(String(valor));
}

/** Cria um projeto e, se informado, seu valor contratado na mesma transação. O gatilho do banco registra a criação no histórico. */
export async function criarProjeto(ctx: ContextoUsuario, dados: DadosProjeto) {
  exigirAdministrador(ctx);
  validarDatasProjeto(dados);
  return comContextoDeUsuario(ctx, async (tx) => {
    const unidadeId = await unidadeParaProjeto(tx, dados.clienteId, dados.unidadeId);
    // Persiste explicitamente os campos aceitos pelo formulário, sem confiar em objetos arbitrários.
    const projeto = await tx.projeto.create({
      data: {
        clienteId: dados.clienteId,
        unidadeId,
        nome: validarNome(dados.nome, "do projeto"),
        numeroProposta: dados.numeroProposta ?? null,
        descricao: dados.descricao ?? null,
        dataInicio: dados.dataInicio ?? null,
        dataPrevistaConclusao: dados.dataPrevistaConclusao ?? null,
        status: dados.status ?? StatusProjeto.A_INICIAR,
      },
    });
    // Valor fica em tabela própria e só é criado quando foi fornecido.
    if (dados.valorContratado != null) {
      await tx.valorProjeto.create({
        data: { projetoId: projeto.id, valorContratado: dados.valorContratado, quantidadeParcelas: parcelasValidas(dados.quantidadeParcelas) },
      });
    }
    return projeto;
  });
}

/** Atualiza projeto e valor, distinguindo valor omitido de valor removido explicitamente. */
export async function atualizarProjeto(
  ctx: ContextoUsuario,
  projetoId: string,
  dados: Omit<DadosProjeto, "clienteId">,
) {
  exigirAdministrador(ctx);
  validarDatasProjeto({ ...dados, clienteId: "" });
  return comContextoDeUsuario(ctx, async (tx) => {
    let unidadeId: string | undefined;
    if (dados.unidadeId !== undefined) {
      const anterior = await tx.projeto.findUnique({ where: { id: projetoId }, select: { clienteId: true, unidadeId: true } });
      if (!anterior) throw new ErroUnidadeCliente("Projeto indisponível.");
      if (dados.unidadeId !== anterior.unidadeId) {
        unidadeId = (await unidadeParaProjeto(tx, anterior.clienteId, dados.unidadeId)) ?? undefined;
      }
    }
    const projeto = await tx.projeto.update({
      where: { id: projetoId },
      data: {
        unidadeId,
        nome: validarNome(dados.nome, "do projeto"),
        numeroProposta: dados.numeroProposta ?? null,
        descricao: dados.descricao ?? null,
        dataInicio: dados.dataInicio ?? null,
        dataPrevistaConclusao: dados.dataPrevistaConclusao ?? null,
        status: dados.status ?? StatusSubtarefa.A_INICIAR,
      },
    });
    // null apaga o valor existente; undefined preserva; número cria ou atualiza.
    if (dados.valorContratado === null) {
      await tx.valorProjeto.deleteMany({ where: { projetoId } });
    } else if (dados.valorContratado !== undefined) {
      await tx.valorProjeto.upsert({
        where: { projetoId },
        create: { projetoId, valorContratado: dados.valorContratado, quantidadeParcelas: parcelasValidas(dados.quantidadeParcelas) },
        update: { valorContratado: dados.valorContratado, quantidadeParcelas: parcelasValidas(dados.quantidadeParcelas) },
      });
    }
    return projeto;
  });
}

/** Atualiza somente o status do projeto após conferir o perfil administrativo. */
export async function atualizarStatusProjeto(ctx: ContextoUsuario, projetoId: string, status: StatusProjeto) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.projeto.update({ where: { id: projetoId }, data: { status } }));
}

/**
 * Campos de comprovante para gravar. Sem exigência informada, nada muda (o formulário antigo não apaga o que já existe);
 * sem exigir, a quantidade e a lista são zeradas; exigindo, a quantidade precisa ser um inteiro de 1 a 20.
 */
function camposDoComprovante(dados: { comprovanteExigido?: boolean; comprovanteQuantidade?: number | null; comprovanteInstrucoes?: string[] }) {
  if (dados.comprovanteExigido === undefined) return {};
  if (!dados.comprovanteExigido) return { comprovanteExigido: false, comprovanteQuantidade: null, comprovanteInstrucoes: [] };
  const quantidade = dados.comprovanteQuantidade;
  if (quantidade == null || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > 20) {
    throw new Error("Informe a quantidade de comprovantes, de 1 a 20.");
  }
  return { comprovanteExigido: true, comprovanteQuantidade: quantidade, comprovanteInstrucoes: dados.comprovanteInstrucoes ?? [] };
}

function campoDaFotoDeExemplo(dados: { comprovanteExigido?: boolean; comprovanteExemploChave?: string | null }) {
  // Ao desligar a exigência, a foto atual é preservada. A remoção só é aceita quando a exigência continua ligada.
  if (dados.comprovanteExigido !== true || dados.comprovanteExemploChave === undefined) return {};
  return { comprovanteExemploChave: dados.comprovanteExemploChave };
}

/** Cria tarefa, série recorrente, vínculos de responsável e notificações de atribuição. */
export async function criarTarefa(ctx: ContextoUsuario, dados: DadosTarefa) {
  exigirAdministrador(ctx);
  validarHoraParaStatusDaVisita(dados.horaVisitaMinutos, dados.status ?? StatusTarefa.A_INICIAR);
  if (!dados.prazo || Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido.");
  if (dados.periodicidade && !dados.prazo) throw new Error("Tarefa recorrente precisa de prazo.");
  if (dados.periodicidade === "SEMANAL" && dados.diaSemana != null && (!Number.isInteger(dados.diaSemana) || dados.diaSemana < 0 || dados.diaSemana > 6)) throw new Error("Escolha um dia da semana válido.");
  if (dados.diasAntecedencia !== null && dados.diasAntecedencia !== undefined && dados.diasAntecedencia <= 0) {
    throw new Error("A antecedência deve ser maior que zero.");
  }

  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    await validarResponsavel(tx, dados.projetoId, dados.responsavelId, dados.responsavelUsuarioId);
    // Cada tarefa recorrente recebe um id de série compartilhado pelas ocorrências.
    const serieId = dados.periodicidade ? randomUUID() : null;
    const tarefa = await tx.tarefa.create({
      data: {
        projetoId: dados.projetoId,
        nome: validarNome(dados.nome, "da tarefa"),
        descricao: dados.descricao ?? null,
        prazo: dados.prazo,
        // Guarda a âncora original para a recorrência não acumular deriva entre meses.
        prazoOriginal: dados.prazo,
        periodicidade: dados.periodicidade ?? null,
        // A recorrência semanal usa o dia escolhido ou o dia da primeira ocorrência em UTC.
        diaSemana: dados.periodicidade === "SEMANAL" ? (dados.diaSemana ?? dados.prazo.getUTCDay()) : null,
        serieId,
        diasAntecedencia: dados.diasAntecedencia ?? null,
        status: dados.status ?? StatusTarefa.A_INICIAR,
        horaVisitaMinutos: dados.horaVisitaMinutos,
        responsavelId: dados.responsavelId ?? null,
        responsavelUsuarioId: dados.responsavelUsuarioId ?? null,
        ...camposDoComprovante(dados),
        ...campoDaFotoDeExemplo(dados),
        criadoPorId: ctx.usuarioId,
      },
    });
    const usuarioResponsavelId = await sincronizarAtribuicaoAutomatica(tx, tarefa.id, dados.responsavelId);
    // O conjunto evita enviar notificações duplicadas quando os dois vínculos apontam à mesma conta.
    const usuariosAtribuidos = new Set<string>();
    if (usuarioResponsavelId) usuariosAtribuidos.add(usuarioResponsavelId);
    if (dados.responsavelUsuarioId) {
      await tx.atribuicao.upsert({
        where: { usuarioId_entidadeTipo_entidadeId: { usuarioId: dados.responsavelUsuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id } },
        create: { usuarioId: dados.responsavelUsuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id },
        update: {},
      });
      usuariosAtribuidos.add(dados.responsavelUsuarioId);
    }
    return { tarefa, usuariosAtribuidos: [...usuariosAtribuidos] };
  });
  // Notificações são disparadas após a transação para não atrasar ou desfazer a gravação.
  for (const usuarioId of resultado.usuariosAtribuidos) {
    void dispararNotificacaoAtribuicaoRecebida(usuarioId, "TAREFA", resultado.tarefa.id);
  }
  return resultado.tarefa;
}

type DadosAtualizacaoTarefa = Omit<DadosTarefa, "projetoId" | "prazo"> & { prazo: Date };

export async function atualizarTarefa(
  ctx: ContextoUsuario,
  tarefaId: string,
  dados: DadosAtualizacaoTarefa,
) {
  return (await salvarEdicaoTarefa(ctx, tarefaId, dados)).tarefa;
}

/** Salva a edição e, quando aplicável, a conclusão e a decisão do pedido na mesma transação. */
export async function salvarEdicaoTarefa(
  ctx: ContextoUsuario,
  tarefaId: string,
  dados: DadosAtualizacaoTarefa,
  pedidoExibidoId?: string | null,
) {
  exigirAdministrador(ctx);
  if (!dados.prazo || Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido.");
  if (dados.periodicidade === "SEMANAL" && dados.diaSemana != null && (!Number.isInteger(dados.diaSemana) || dados.diaSemana < 0 || dados.diaSemana > 6)) throw new Error("Escolha um dia da semana válido.");
  if (dados.diasAntecedencia !== null && dados.diasAntecedencia !== undefined && dados.diasAntecedencia <= 0) {
    throw new Error("A antecedência deve ser maior que zero.");
  }

  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const concluir = dados.status === StatusTarefa.CONCLUIDO;
    const pedidoId = concluir ? await bloquearParaConclusaoAdministrativa(tx, tarefaId, pedidoExibidoId) : null;
    // Guarda vínculos anteriores para remover acessos obsoletos e notificar novos responsáveis.
    const anterior = await tx.tarefa.findUniqueOrThrow({
      where: { id: tarefaId },
      select: { responsavelId: true, responsavelUsuarioId: true, projetoId: true, status: true, prazo: true, prazoOriginal: true, periodicidade: true, diaSemana: true },
    });
    validarHoraParaStatusDaVisita(dados.horaVisitaMinutos, dados.status ?? anterior.status);
    await validarResponsavel(tx, anterior.projetoId, dados.responsavelId, dados.responsavelUsuarioId, anterior.responsavelUsuarioId);
    const tarefa = await tx.tarefa.update({
      where: { id: tarefaId },
      data: {
        nome: validarNome(dados.nome, "da tarefa"),
          descricao: dados.descricao ?? null,
          prazo: dados.prazo,
          periodicidade: dados.periodicidade ?? null,
          diaSemana: dados.periodicidade === "SEMANAL" ? (dados.diaSemana ?? dados.prazo.getUTCDay()) : null,
        diasAntecedencia: dados.diasAntecedencia ?? null,
        status: concluir ? undefined : dados.status,
        horaVisitaMinutos: dados.horaVisitaMinutos,
        responsavelId: dados.responsavelId ?? null,
        responsavelUsuarioId: dados.responsavelUsuarioId ?? null,
        ...camposDoComprovante(dados),
        ...campoDaFotoDeExemplo(dados),
      },
    });

    // Ao trocar a pessoa do cliente, remove a atribuição ligada à conta antiga.
    if (anterior.responsavelId && anterior.responsavelId !== dados.responsavelId) {
      const pessoaAnterior = await tx.pessoaEnvolvida.findUnique({
        where: { id: anterior.responsavelId },
        include: { usuario: true },
      });
      if (pessoaAnterior?.usuario) {
        await tx.atribuicao.deleteMany({
          where: { usuarioId: pessoaAnterior.usuario.id, entidadeTipo: "TAREFA", entidadeId: tarefaId },
        });
      }
    }
    // Ao trocar o responsável interno, remove também a atribuição direta antiga.
    if (anterior.responsavelUsuarioId && anterior.responsavelUsuarioId !== dados.responsavelUsuarioId) {
      await tx.atribuicao.deleteMany({ where: { usuarioId: anterior.responsavelUsuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaId } });
    }
    // Apenas mudanças de responsável geram notificações; uma regravação do mesmo vínculo não.
    const usuariosAtribuidos = new Set<string>();
    if (anterior.responsavelId !== dados.responsavelId) {
      const usuarioResponsavelId = await sincronizarAtribuicaoAutomatica(tx, tarefa.id, dados.responsavelId);
      if (usuarioResponsavelId) usuariosAtribuidos.add(usuarioResponsavelId);
    } else {
      await sincronizarAtribuicaoAutomatica(tx, tarefa.id, dados.responsavelId);
    }
    if (dados.responsavelUsuarioId) {
      await tx.atribuicao.upsert({
        where: { usuarioId_entidadeTipo_entidadeId: { usuarioId: dados.responsavelUsuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id } },
        create: { usuarioId: dados.responsavelUsuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id },
        update: {},
      });
      if (anterior.responsavelUsuarioId !== dados.responsavelUsuarioId) usuariosAtribuidos.add(dados.responsavelUsuarioId);
    }
    // Quando o calendário muda, a próxima data usa os campos salvos, mas as subtarefas mantêm a distância do ciclo anterior.
    const mudouRecorrencia = anterior.periodicidade !== tarefa.periodicidade || anterior.diaSemana !== tarefa.diaSemana;
    const dataDaSerieAnterior = concluir && mudouRecorrencia ? dataDaOcorrenciaAtual(anterior) : null;
    const conclusao = concluir ? await concluirTarefaAdministrativaNaTransacao(tx, ctx, tarefa, pedidoId, dataDaSerieAnterior) : null;
    return { tarefa: conclusao?.tarefa ?? tarefa, conclusao, usuariosAtribuidos };
  });
  for (const usuarioId of resultado.usuariosAtribuidos) {
    void dispararNotificacaoAtribuicaoRecebida(usuarioId, "TAREFA", resultado.tarefa.id);
  }
  return { tarefa: resultado.tarefa, conclusao: resultado.conclusao };
}

/** Atualiza somente o status de uma tarefa administrativa. */
export async function atualizarStatusTarefa(ctx: ContextoUsuario, tarefaId: string, status: StatusTarefa) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.tarefa.update({ where: { id: tarefaId }, data: { status } }));
}

/** Cria subtarefa pela administração ou pelo interno com acesso de escrita no projeto. */
export async function criarSubtarefa(ctx: ContextoUsuario, dados: DadosSubtarefa) {
  if (ctx.perfil === "ADMIN_EXTERNO") throw new Error("Você não tem permissão para criar subtarefas nesta tarefa.");
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO") throw new Error("Ação não disponível para este perfil.");
  const ehAdministrador = ctx.perfil === "ADMIN";
  if (dados.prazo && Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido para a subtarefa.");
  const subtarefa = await comContextoDeUsuario(ctx, async (tx) => {
    const responsavelId = dados.atribuidoAId;
    let responsavelUsuarioId = dados.atribuidoAUsuarioId;
    if (ctx.perfil === "ADMIN_INTERNO") {
      // Interno do projeto (Fase 3b): cria em qualquer tarefa aberta dos projetos dele, sem a liberação por tarefa, e escolhe o
      // responsável entre as pessoas do projeto. Sem escolha, o responsável é ele mesmo (formulário antigo).
      const tarefa = await tx.tarefa.findFirst({ where: { id: dados.tarefaId, ativo: true }, select: { projetoId: true, status: true } });
      const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT interno_atribuido_ao_item_do_comprovante(${dados.tarefaId}, NULL) AS ok`;
      if (!tarefa || !ok) throw new Error("Você não tem permissão para criar subtarefas nesta tarefa.");
      if (tarefa.status === StatusTarefa.CONCLUIDO || tarefa.status === StatusTarefa.CANCELADO) throw new Error("Não é possível criar subtarefa em tarefa concluída ou cancelada.");
      if (!responsavelId && !responsavelUsuarioId) responsavelUsuarioId = ctx.usuarioId;
      await exigirResponsavelDoProjeto(tx, tarefa.projetoId, responsavelUsuarioId ?? null, responsavelId ?? null);
    }
    // Normaliza e cria etiquetas no mesmo contexto transacional da subtarefa.
    const etiquetas = await salvarEtiquetasSubtarefa(tx, dados.etiquetas ?? [], dados.novasEtiquetas ?? []);
    // O interno não lê a tabela de usuários: a função do banco acima já conferiu o responsável.
    if (ctx.perfil !== "ADMIN_INTERNO") await validarResponsavelSubtarefa(tx, dados.tarefaId, responsavelId, responsavelUsuarioId, null, ehAdministrador);
    else if (!responsavelId && !responsavelUsuarioId) throw new Error("Selecione o responsável pela subtarefa.");
    const subtarefa = await tx.subtarefa.create({
      data: {
        tarefaId: dados.tarefaId,
        titulo: validarNome(dados.titulo, "da subtarefa"),
        descricao: dados.descricao?.trim() || null,
        prazo: dados.prazo ?? null,
        status: ehAdministrador ? dados.status ?? undefined : StatusSubtarefa.A_INICIAR,
        etiquetas,
        // Só a administração define a exigência de comprovante; a subtarefa criada por colaborador não exige.
        ...(ehAdministrador ? camposDoComprovante(dados) : {}),
        ...(ehAdministrador ? campoDaFotoDeExemplo(dados) : {}),
        atribuidoAId: responsavelId ?? null,
        atribuidoAUsuarioId: responsavelUsuarioId ?? null,
        criadoPorId: ctx.usuarioId,
      },
    });
    // Resolve a conta destinatária para avisar somente se a atribuição não for do próprio autor.
    // O interno não lê `usuarios`, então a conta da pessoa envolvida com acesso é resolvida pelo servidor.
    const usuarioResponsavelId = ctx.perfil === "ADMIN_INTERNO" && responsavelId
      ? await contaDaPessoaComAcesso(responsavelId)
      : await usuarioDaResponsabilidadeSubtarefa(tx, responsavelId, responsavelUsuarioId);
    if (ctx.perfil === "ADMIN_INTERNO") await tx.$executeRaw`SELECT registrar_historico_item('SUBTAREFA', ${subtarefa.id}, 'CRIADO', NULL, ${subtarefa.titulo}, NULL)`;
    return { subtarefa, usuarioResponsavelId };
  });
  if (subtarefa.usuarioResponsavelId && subtarefa.usuarioResponsavelId !== ctx.usuarioId) {
    void dispararNotificacaoAtribuicaoRecebida(subtarefa.usuarioResponsavelId, "SUBTAREFA", subtarefa.subtarefa.id);
  }
  return subtarefa.subtarefa;
}

/** Atualiza campos da subtarefa e avisa a conta quando a responsabilidade muda. */
export async function atualizarSubtarefa(
  ctx: ContextoUsuario,
  subtarefaId: string,
  dados: Omit<DadosSubtarefa, "tarefaId">,
) {
  exigirAdministrador(ctx);
  if (dados.prazo && Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido para a subtarefa.");
  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const atual = await tx.subtarefa.findUniqueOrThrow({ where: { id: subtarefaId }, select: { tarefaId: true, atribuidoAId: true, atribuidoAUsuarioId: true } });
    // Compara as contas resolvidas, mesmo quando um vínculo é pessoa e o outro é usuário.
    const usuarioResponsavelAnterior = await usuarioDaResponsabilidadeSubtarefa(tx, atual.atribuidoAId, atual.atribuidoAUsuarioId);
    const etiquetas = await salvarEtiquetasSubtarefa(tx, dados.etiquetas ?? [], dados.novasEtiquetas ?? []);
    await validarResponsavelSubtarefa(tx, atual.tarefaId, dados.atribuidoAId, dados.atribuidoAUsuarioId, atual.atribuidoAUsuarioId);
    const subtarefa = await tx.subtarefa.update({
      where: { id: subtarefaId },
      data: {
        titulo: validarNome(dados.titulo, "da subtarefa"),
        descricao: dados.descricao?.trim() || null,
        prazo: dados.prazo ?? null,
        status: dados.status ?? undefined,
        etiquetas,
        atribuidoAId: dados.atribuidoAId ?? null,
        atribuidoAUsuarioId: dados.atribuidoAUsuarioId ?? null,
        ...camposDoComprovante(dados),
        ...campoDaFotoDeExemplo(dados),
      },
    });
    const usuarioResponsavelNovo = await usuarioDaResponsabilidadeSubtarefa(tx, subtarefa.atribuidoAId, subtarefa.atribuidoAUsuarioId);
    return { subtarefa, usuarioResponsavelNovo: usuarioResponsavelAnterior !== usuarioResponsavelNovo ? usuarioResponsavelNovo : null };
  });
  if (resultado.usuarioResponsavelNovo) {
    void dispararNotificacaoAtribuicaoRecebida(resultado.usuarioResponsavelNovo, "SUBTAREFA", resultado.subtarefa.id);
  }
  return resultado.subtarefa;
}

/** Troca somente o responsável de uma subtarefa e notifica a nova conta associada. */
export async function atualizarResponsavelSubtarefa(ctx: ContextoUsuario, subtarefaId: string, atribuidoAId: string | null, atribuidoAUsuarioId: string | null) {
  exigirAdministrador(ctx);
  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const atual = await tx.subtarefa.findUniqueOrThrow({ where: { id: subtarefaId }, select: { tarefaId: true, atribuidoAId: true, atribuidoAUsuarioId: true } });
    const usuarioResponsavelAnterior = await usuarioDaResponsabilidadeSubtarefa(tx, atual.atribuidoAId, atual.atribuidoAUsuarioId);
    await validarResponsavelSubtarefa(tx, atual.tarefaId, atribuidoAId, atribuidoAUsuarioId, atual.atribuidoAUsuarioId);
    const subtarefa = await tx.subtarefa.update({ where: { id: subtarefaId }, data: { atribuidoAId, atribuidoAUsuarioId } });
    const usuarioResponsavelNovo = await usuarioDaResponsabilidadeSubtarefa(tx, subtarefa.atribuidoAId, subtarefa.atribuidoAUsuarioId);
    return { subtarefa, usuarioResponsavelNovo: usuarioResponsavelAnterior !== usuarioResponsavelNovo ? usuarioResponsavelNovo : null };
  });
  if (resultado.usuarioResponsavelNovo) {
    void dispararNotificacaoAtribuicaoRecebida(resultado.usuarioResponsavelNovo, "SUBTAREFA", resultado.subtarefa.id);
  }
  return resultado.subtarefa;
}

/** A operação do banco deriva o cliente e confere a atribuição no momento da inclusão. */
export async function adicionarDocumentoOperacional(ctx: ContextoUsuario, projetoId: string, nome: string, link: string) {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Ação exclusiva do colaborador interno.");
  const titulo = validarNome(nome, "do documento");
  if (Array.from(titulo).length > 200) throw new Error("Informe o nome do documento, com até 200 caracteres.");
  const mensagem = "Informe um link HTTPS do Google Drive ou dos editores Google.";
  const endereco = validarUrlHttp(link, mensagem);
  const url = new URL(endereco);
  if (url.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(url.hostname)
      || url.username || url.password || url.port || /[\\\s]/.test(endereco)) throw new Error(mensagem);
  return comContextoDeUsuario(ctx, async (tx) => {
    const [documento] = await tx.$queryRaw<{ id: string }[]>`SELECT adicionar_documento_operacional(${projetoId}, ${titulo}, ${url.href}) AS id`;
    return documento.id;
  });
}

/** Cadastra link externo HTTP/HTTPS no cliente, em um projeto daquele mesmo cliente ou em uma tarefa desse projeto. */
export async function criarDocumentoProjeto(ctx: ContextoUsuario, dados: DadosDocumentoProjeto) {
  exigirAdministrador(ctx);
  const classificacao = validarClassificacao(dados.classificacao ?? "PENDENTE");
  const nome = validarNome(dados.nome, "do documento");
  const linkInformado = dados.link.trim();
  if (!linkInformado) throw new Error("Informe o link do documento.");
  const link = validarUrlHttp(linkInformado);

  return comContextoDeUsuario(ctx, async (tx) => {
    if (dados.projetoId) {
      // Impede associar um projeto pertencente a outro cliente informado no formulário.
      const projeto = await tx.projeto.findUnique({ where: { id: dados.projetoId }, select: { clienteId: true } });
      if (!projeto || projeto.clienteId !== dados.clienteId) throw new Error("Projeto não encontrado para este cliente.");
    }
    if (dados.tarefaId) {
      // O documento da tarefa leva o cliente e o projeto dela, para as leituras por cliente e por projeto continuarem valendo.
      const tarefa = dados.projetoId ? await tx.tarefa.findFirst({ where: { id: dados.tarefaId, projetoId: dados.projetoId, ativo: true }, select: { id: true } }) : null;
      if (!tarefa) throw new Error("Tarefa não encontrada neste projeto.");
    }
    return tx.documento.create({ data: { clienteId: dados.clienteId, projetoId: dados.projetoId ?? null, tarefaId: dados.tarefaId ?? null, nome, link, classificacao } });
  });
}

/**
 * "Duplicar tarefa" pela administração (05-tarefa, 10/12/2026): a função do banco copia o mesmo que na duplicação do
 * interno (descrição, comprovante exigido e subtarefas não canceladas como "A iniciar"), nunca recorrência, datas e
 * responsáveis das subtarefas, envios nem documentos. O responsável segue a regra da criação pela administração.
 */
export async function duplicarTarefa(ctx: ContextoUsuario, tarefaId: string, dados: DadosDuplicacao) {
  exigirAdministrador(ctx);
  if (!dados.prazo || Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido.");
  const nome = validarNomeDaTarefa(dados.nome);
  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const origem = await tx.tarefa.findFirst({ where: { id: tarefaId, ativo: true }, select: { projetoId: true } });
    if (!origem) throw new Error("Sem permissão para duplicar esta tarefa.");
    await validarResponsavel(tx, origem.projetoId, dados.responsavelId, dados.responsavelUsuarioId);
    const [{ id }] = await tx.$queryRaw<{ id: string }[]>`
      SELECT duplicar_tarefa(${tarefaId}, ${nome}, ${dados.prazo}::timestamp, ${dados.responsavelUsuarioId || null}, ${dados.responsavelId || null}) AS id`;
    const tarefa = await tx.tarefa.findUniqueOrThrow({ where: { id }, select: { id: true, projetoId: true, nome: true } });
    const contas = await tx.$queryRaw<{ usuario_id: string }[]>`SELECT usuario_id FROM sincronizar_atribuicoes_da_tarefa(${id})`;
    return { tarefa, contas: contas.map((conta) => conta.usuario_id) };
  });
  for (const usuarioId of new Set(resultado.contas)) {
    if (usuarioId !== ctx.usuarioId) void dispararNotificacaoAtribuicaoRecebida(usuarioId, "TAREFA", resultado.tarefa.id);
  }
  return resultado.tarefa;
}

/** Aplica o soft delete ou a reativação com as regras de cascata compartilhadas. */
export async function desativarOuReativar(
  ctx: ContextoUsuario,
  entidade: "projeto" | "tarefa" | "subtarefa",
  id: string,
  ativo: boolean,
) {
  exigirAdministrador(ctx);
  return definirAtivo(ctx, entidade, id, ativo);
}

type DatasDaRecorrencia = Pick<Tarefa, "id" | "periodicidade" | "prazo" | "prazoOriginal" | "diaSemana">;

function dataDaOcorrenciaAtual({ prazo, periodicidade, prazoOriginal, diaSemana }: Omit<DatasDaRecorrencia, "id">) {
  return prazo ? dataDaSerieDaOcorrencia(prazo, periodicidade, prazoOriginal ?? prazo, diaSemana) : null;
}

async function concluirTarefaNoBanco(tx: Prisma.TransactionClient, tarefa: DatasDaRecorrencia, dataDaSerieAnterior?: Date | null) {
  const { id, prazo, periodicidade, prazoOriginal, diaSemana } = tarefa;
  const proximoPrazo = prazo ? calcularProximaOcorrencia(prazo, periodicidade, prazoOriginal ?? prazo, diaSemana) : null;
  const dataDaSerie = dataDaSerieAnterior ?? dataDaOcorrenciaAtual(tarefa);
  const [resultado] = await tx.$queryRaw<{ proxima_id: string | null }[]>`
    SELECT proxima_id FROM concluir_tarefa(${id}, CAST(${proximoPrazo} AS timestamp), CAST(${dataDaSerie} AS timestamp))
  `;
  return resultado?.proxima_id ?? null;
}

async function bloquearTarefa(tx: Prisma.TransactionClient, tarefaId: string) {
  await tx.$queryRaw`SELECT "id" FROM "tarefas" WHERE "id" = ${tarefaId} FOR UPDATE`;
}

export class ConflitoConclusaoTarefa extends Error {
  constructor() {
    super("O pedido de conclusão mudou. Recarregue a página antes de salvar.");
  }
}

async function bloquearParaConclusaoAdministrativa(tx: Prisma.TransactionClient, tarefaId: string, pedidoExibidoId?: string | null) {
  const localizarPedido = () => tx.solicitacaoConclusao.findFirst({
    where: { tarefaId, status: StatusSolicitacaoConclusao.PENDENTE }, select: { id: true },
  });
  const pedido = await localizarPedido();
  const pedidoId = pedido?.id ?? null;
  if (pedidoExibidoId !== undefined && pedidoExibidoId !== pedidoId) throw new ConflitoConclusaoTarefa();
  // A decisão também bloqueia o pedido antes da tarefa. Se um pedido chegou durante a espera pela tarefa,
  // pedimos uma nova tentativa em vez de inverter a ordem dos bloqueios ou concluir ignorando o pedido.
  if (pedidoId) await tx.$queryRaw`SELECT "id" FROM "solicitacoes_conclusao" WHERE "id" = ${pedidoId} FOR UPDATE`;
  await bloquearTarefa(tx, tarefaId);
  const pedidoAtual = await localizarPedido();
  if ((pedidoAtual?.id ?? null) !== pedidoId) throw new ConflitoConclusaoTarefa();
  return pedidoId;
}

async function concluirTarefaAdministrativaNaTransacao(
  tx: Prisma.TransactionClient,
  ctx: ContextoUsuario,
  atual: Tarefa,
  pedidoId: string | null,
  dataDaSerieAnterior?: Date | null,
) {
  const concluiu = atual.status !== StatusTarefa.CONCLUIDO;
  if (!concluiu && !pedidoId) return { tarefa: atual, proximaId: null, concluiu, decisao: null };

  const decisao = pedidoId ? await decidirSolicitacaoNaTransacao(tx, ctx, pedidoId, true, null, dataDaSerieAnterior) : null;
  const proximaId = decisao ? decisao.proximaId : await concluirTarefaNoBanco(tx, atual, dataDaSerieAnterior);
  const tarefa = await tx.tarefa.findUniqueOrThrow({ where: { id: atual.id } });
  return { tarefa, proximaId, concluiu, decisao };
}

/** Conclui uma tarefa administrativa, aprovando o pedido pendente se houver. */
export async function concluirTarefa(ctx: ContextoUsuario, tarefaId: string) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const pedidoId = await bloquearParaConclusaoAdministrativa(tx, tarefaId);
    const atual = await tx.tarefa.findUniqueOrThrow({ where: { id: tarefaId } });
    const resultado = await concluirTarefaAdministrativaNaTransacao(tx, ctx, atual, pedidoId);
    const proxima = resultado.proximaId ? await tx.tarefa.findUnique({ where: { id: resultado.proximaId } }) : null;
    return { ...resultado, proxima };
  });
}

/** Conclui diretamente uma subtarefa após conferir o perfil administrativo. */
export async function concluirSubtarefa(ctx: ContextoUsuario, subtarefaId: string) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) =>
    tx.subtarefa.update({ where: { id: subtarefaId }, data: { status: StatusSubtarefa.CONCLUIDO } }),
  );
}

/** Atualiza somente o status da subtarefa no fluxo administrativo. */
export async function atualizarStatusSubtarefa(ctx: ContextoUsuario, subtarefaId: string, status: StatusSubtarefa) {
  if (status === StatusSubtarefa.CONCLUIDO) exigirColaboradorOuAdministrador(ctx);
  else exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.subtarefa.update({ where: { id: subtarefaId }, data: { status } }));
}

/**
 * "Comprovantes para conferir" do Painel do colaborador interno: os pedidos de conclusão pendentes que ele mesmo pode decidir.
 * A RLS limita aos pedidos dos projetos dele, e `pode_decidir_solicitacao_delegada` (a mesma checagem da página do item e da
 * decisão no banco) deixa só os de colaborador externo em projeto ao qual ele está atribuído.
 */
export async function listarConferenciasDoInterno(ctx: ContextoUsuario, projetoId?: string) {
  if (ctx.perfil !== "ADMIN_INTERNO") return [];
  return comContextoDeUsuario(ctx, async (tx) => {
    const projeto = { select: { id: true, nome: true, cliente: { select: { razaoSocial: true } } } } as const;
    const tarefaAberta = {
      ativo: true, status: { notIn: [StatusTarefa.CONCLUIDO, StatusTarefa.CANCELADO] },
      projetoId, projeto: { ativo: true, cliente: { ativo: true } },
    };
    const pendentes = await tx.solicitacaoConclusao.findMany({
      where: {
        status: StatusSolicitacaoConclusao.PENDENTE,
        quantidadeArquivos: { gt: 0 },
        OR: [
          { tarefa: tarefaAberta },
          { subtarefa: { ativo: true, status: { in: [StatusSubtarefa.A_INICIAR, StatusSubtarefa.EM_ANDAMENTO] }, tarefa: tarefaAberta } },
        ],
      },
      orderBy: { solicitadoEm: "asc" },
      select: {
        id: true, solicitadoPorNome: true, solicitadoEm: true, quantidadeArquivos: true, subtarefaId: true,
        tarefa: { select: { id: true, nome: true, projeto } },
        subtarefa: { select: { id: true, titulo: true, tarefa: { select: { id: true, projeto } } } },
      },
    });
    if (pendentes.length === 0) return [];
    const decidiveis = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM unnest(${pendentes.map((p) => p.id)}::text[]) AS id WHERE pode_decidir_solicitacao_delegada(id)`;
    const ids = new Set(decidiveis.map((d) => d.id));
    return pendentes.filter((p) => ids.has(p.id));
  });
}

/**
 * Nome de quem responde por cada subtarefa das tarefas informadas, só com conta ativa, pela função `responsaveis_da_equipe`
 * (a mesma da aba "Da equipe" e da cobrança): o interno recebe nomes apenas nos projetos em que está atribuído.
 */
export async function responsaveisDasSubtarefas(ctx: ContextoUsuario, tarefaIds: string[]) {
  const mapa = new Map<string, { usuarioId: string; nome: string; externo: boolean }>();
  if (tarefaIds.length === 0 || ctx.perfil !== "ADMIN_INTERNO") return mapa;
  const linhas = await comContextoDeUsuario(ctx, (tx) => tx.$queryRaw<{ tipo: string; item_id: string; usuario_id: string; nome: string; externo: boolean }[]>`
    SELECT tipo, item_id, usuario_id, nome, externo FROM responsaveis_da_equipe(${tarefaIds}::text[])`);
  for (const linha of linhas) {
    if (linha.tipo === "SUBTAREFA" && !mapa.has(linha.item_id)) mapa.set(linha.item_id, { usuarioId: linha.usuario_id, nome: linha.nome, externo: linha.externo });
  }
  return mapa;
}
