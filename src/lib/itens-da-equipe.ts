/**
 * Aba "Da equipe" de Minhas tarefas (protótipo colaborador-interno/02-minhas-tarefas): tudo o que está nos projetos atribuídos ao
 * colaborador interno, de todos os responsáveis, só para leitura. A consulta roda com o contexto dele, então a RLS limita aos
 * projetos dele (e esconde projeto, tarefa e cliente desativados). O que a RLS não entrega, o nome de quem é responsável, vem
 * da função `responsaveis_da_equipe`, que devolve só o nome, se é externo e o vínculo com a pessoa envolvida. Nenhum valor
 * financeiro, proposta, laudo, e-mail ou telefone entra aqui: os `select` abaixo são explícitos.
 */
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { emConferenciaDesde, PEDIDO_PENDENTE_PARA_PRAZO } from "@/lib/prazo-em-conferencia";

export type ResponsavelDoItem = {
  /** Valor do filtro por responsável: `usuario:<id>` (tem conta) ou `pessoa:<id>` (pessoa envolvida do cliente, sem conta). */
  valor: string;
  nome: string;
  externo: boolean;
  /** O próprio colaborador que está olhando a lista (aparece como "Você"). */
  voce: boolean;
};

export type LinhaResponsavel = {
  tipo: "TAREFA" | "SUBTAREFA";
  item_id: string;
  usuario_id: string;
  nome: string;
  externo: boolean;
  pessoa_envolvida_id: string | null;
};

/**
 * Junta quem tem conta (função do banco) com a pessoa envolvida do cliente que é responsável, sem repetir a pessoa que tem
 * os dois vínculos: a conta vinculada a ela já a representa.
 */
export function montarResponsaveis(
  eu: string,
  contas: readonly LinhaResponsavel[],
  pessoa: { id: string; nome: string } | null,
): ResponsavelDoItem[] {
  const lista = new Map<string, ResponsavelDoItem>();
  for (const conta of contas) {
    lista.set(`usuario:${conta.usuario_id}`, { valor: `usuario:${conta.usuario_id}`, nome: conta.nome, externo: conta.externo, voce: conta.usuario_id === eu });
  }
  if (pessoa && !contas.some((conta) => conta.pessoa_envolvida_id === pessoa.id)) {
    lista.set(`pessoa:${pessoa.id}`, { valor: `pessoa:${pessoa.id}`, nome: pessoa.nome, externo: false, voce: false });
  }
  return [...lista.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Conferir comprovante: o item está em conferência e quem o responde é colaborador externo (a decisão é do interno do projeto). */
export function podeConferirNaEquipe(item: { emConferenciaDesde: Date | null; responsaveis: readonly ResponsavelDoItem[] }): boolean {
  return item.emConferenciaDesde !== null && item.responsaveis.some((responsavel) => responsavel.externo);
}

const projetoDoItem = {
  select: { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } },
} as const;

export async function listarItensDaEquipe(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Visão exclusiva do colaborador interno.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const tarefas = await tx.tarefa.findMany({
      where: { ativo: true, projeto: { ativo: true } },
      select: {
        id: true,
        numeroLocal: true,
        nome: true,
        prazo: true,
        status: true,
        comprovanteExigido: true,
        responsavel: { select: { id: true, nome: true } },
        projeto: projetoDoItem,
        solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
        subtarefas: {
          where: { ativo: true },
          select: {
            id: true,
            numeroLocal: true,
            titulo: true,
            prazo: true,
            status: true,
            comprovanteExigido: true,
            atribuidoA: { select: { id: true, nome: true } },
            solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO,
          },
        },
      },
      orderBy: [{ prazo: { sort: "asc", nulls: "last" } }, { nome: "asc" }],
    });
    const contas = tarefas.length
      ? await tx.$queryRaw<LinhaResponsavel[]>`SELECT tipo, item_id, usuario_id, nome, externo, pessoa_envolvida_id FROM responsaveis_da_equipe(${tarefas.map((t) => t.id)}::text[])`
      : [];
    const contasDoItem = (tipo: LinhaResponsavel["tipo"], id: string) => contas.filter((c) => c.tipo === tipo && c.item_id === id);

    return tarefas.flatMap((tarefa) => {
      const daTarefa = montarResponsaveis(ctx.usuarioId, contasDoItem("TAREFA", tarefa.id), tarefa.responsavel);
      const linhaDaTarefa = {
        chave: `tarefa:${tarefa.id}`,
        tipo: "tarefa" as const,
        id: tarefa.id,
        tarefaId: tarefa.id,
        titulo: tarefa.nome,
        numeroLocal: tarefa.numeroLocal,
        tarefaNumeroLocal: tarefa.numeroLocal,
        tarefaNome: null as string | null,
        projeto: { id: tarefa.projeto.id, nome: tarefa.projeto.nome, numeroLocal: tarefa.projeto.numeroLocal },
        cliente: tarefa.projeto.cliente,
        prazo: tarefa.prazo,
        status: tarefa.status as string,
        emConferenciaDesde: emConferenciaDesde(tarefa.solicitacoesConclusao),
        responsaveis: daTarefa,
      };
      const subtarefas = tarefa.subtarefas.map((sub) => ({
        chave: `subtarefa:${sub.id}`,
        tipo: "subtarefa" as const,
        id: sub.id,
        tarefaId: tarefa.id,
        titulo: sub.titulo,
        numeroLocal: sub.numeroLocal,
        tarefaNumeroLocal: tarefa.numeroLocal,
        tarefaNome: tarefa.nome as string | null,
        projeto: linhaDaTarefa.projeto,
        cliente: tarefa.projeto.cliente,
        prazo: sub.prazo,
        status: sub.status as string,
        emConferenciaDesde: emConferenciaDesde(sub.solicitacoesConclusao),
        responsaveis: montarResponsaveis(ctx.usuarioId, contasDoItem("SUBTAREFA", sub.id), sub.atribuidoA),
      }));
      return [linhaDaTarefa, ...subtarefas];
    });
  });
}

export type ItemDaEquipe = Awaited<ReturnType<typeof listarItensDaEquipe>>[number];
