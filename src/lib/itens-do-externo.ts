import type { Periodicidade, Prisma } from "@prisma/client";
import { situacaoDoEnvio, type SituacaoDoEnvio } from "@/lib/comprovantes-arquivos";
import { selecionarOcorrenciasAtribuidas } from "@/lib/itens-do-externo-regras";
import { emConferenciaDesde, type PedidoParaPrazo } from "@/lib/prazo-em-conferencia";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { SITUACOES_ABERTAS_SUBTAREFA } from "@/lib/situacao-subtarefa";

export type ItemDoExterno = {
  id: string;
  tarefaId: string;
  tipo: "TAREFA" | "SUBTAREFA";
  nome: string;
  contexto: string;
  prazo: Date | null;
  status: string;
  periodicidade: Periodicidade | null;
  comprovanteExigido: boolean;
  comprovanteQuantidade: number | null;
  situacaoEnvio: SituacaoDoEnvio;
  emConferenciaDesde: Date | null;
  quantidadeEnviada: number;
  motivoDevolucao: string | null;
};

const CAMPOS_DO_ITEM = {
  id: true, prazo: true, status: true, comprovanteExigido: true, comprovanteQuantidade: true,
  solicitacoesConclusao: {
    orderBy: [{ solicitadoEm: "desc" }, { id: "desc" }], take: 1,
    select: { status: true, solicitadoEm: true, quantidadeArquivos: true, solicitadoPorId: true, comentarioDecisao: true },
  },
} satisfies Prisma.TarefaSelect & Prisma.SubtarefaSelect;

type PedidoDoItem = PedidoParaPrazo & { solicitadoPorId: string | null; comentarioDecisao: string | null };

function situacaoDoItem(status: string, pedidos: PedidoDoItem[], usuarioId: string) {
  const pedido = pedidos[0];
  // Um pedido pendente impede novo envio no item. O motivo de uma devolução pertence a quem enviou.
  const pedidoDoItem = pedido && (pedido.status === "PENDENTE" || pedido.solicitadoPorId === usuarioId) ? pedido : null;
  return {
    situacaoEnvio: situacaoDoEnvio({ status }, pedidoDoItem),
    emConferenciaDesde: emConferenciaDesde(pedidos),
    quantidadeEnviada: pedidoDoItem?.status === "PENDENTE" ? pedidoDoItem.quantidadeArquivos : 0,
    motivoDevolucao: pedidoDoItem?.status === "REJEITADA" ? pedidoDoItem.comentarioDecisao : null,
  };
}

const porNome = new Intl.Collator("pt-BR");

type EscopoDosItens = { tarefas: Prisma.TarefaWhereInput; subtarefas: Prisma.SubtarefaWhereInput };

/** Minhas tarefas e Meu perfil usam os mesmos vínculos com o próprio item, sob a RLS da sessão. */
async function consultarItensDoExterno<T>(
  ctx: ContextoUsuario, consultar: (tx: Prisma.TransactionClient, escopo: EscopoDosItens) => Promise<T[]>,
): Promise<T[]> {
  if (ctx.perfil !== "ADMIN_EXTERNO") throw new Error("Visão exclusiva do colaborador externo.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const [usuario, atribuicoes] = await Promise.all([
      tx.usuario.findFirst({ where: { id: ctx.usuarioId, ativo: true, perfil: "ADMIN_EXTERNO" }, select: { pessoaEnvolvidaId: true } }),
      tx.atribuicao.findMany({ where: { usuarioId: ctx.usuarioId, entidadeTipo: "TAREFA" }, select: { entidadeId: true } }),
    ]);
    if (!usuario) return [];
    const pessoaId = usuario.pessoaEnvolvidaId;
    const tarefaAtiva = { ativo: true, projeto: { ativo: true, cliente: { ativo: true } } };
    return consultar(tx, {
      tarefas: { ...tarefaAtiva, OR: [
        { id: { in: atribuicoes.map((atribuicao) => atribuicao.entidadeId) } },
        { responsavelUsuarioId: ctx.usuarioId },
        ...(pessoaId ? [{ responsavelId: pessoaId }] : []),
      ] },
      subtarefas: { ativo: true, tarefa: tarefaAtiva, OR: [
        { atribuidoAUsuarioId: ctx.usuarioId },
        ...(pessoaId ? [{ atribuidoAId: pessoaId }] : []),
      ] },
    });
  });
}

export async function listarItensDoExterno(ctx: ContextoUsuario): Promise<ItemDoExterno[]> {
  return consultarItensDoExterno(ctx, async (tx, escopo) => {
    const [tarefas, subtarefas] = await Promise.all([
      tx.tarefa.findMany({
        where: escopo.tarefas,
        select: { ...CAMPOS_DO_ITEM, nome: true, periodicidade: true, projeto: { select: { nome: true } } },
      }),
      tx.subtarefa.findMany({
        where: escopo.subtarefas,
        select: { ...CAMPOS_DO_ITEM, titulo: true, tarefaId: true, tarefa: { select: { nome: true } } },
      }),
    ]);
    const itens: ItemDoExterno[] = [
      ...tarefas.map(({ projeto, solicitacoesConclusao, ...tarefa }) => ({
        ...tarefa, tarefaId: tarefa.id, tipo: "TAREFA" as const, contexto: projeto.nome,
        ...situacaoDoItem(tarefa.status, solicitacoesConclusao, ctx.usuarioId),
      })),
      ...subtarefas.map(({ tarefa, solicitacoesConclusao, titulo, ...subtarefa }) => ({
        ...subtarefa, tipo: "SUBTAREFA" as const, nome: titulo, contexto: tarefa.nome, periodicidade: null,
        ...situacaoDoItem(subtarefa.status, solicitacoesConclusao, ctx.usuarioId),
      })),
    ];
    const prazoOrdenavel = (prazo: Date | null) => prazo?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return itens.sort((a, b) => prazoOrdenavel(a.prazo) - prazoOrdenavel(b.prazo) || porNome.compare(a.nome, b.nome) || a.id.localeCompare(b.id));
  });
}

const FREQUENCIAS_DO_PERFIL: Record<Periodicidade, string> = {
  SEMANAL: "Toda semana",
  MENSAL: "Todo mês",
  TRIMESTRAL: "A cada trimestre",
  SEMESTRAL: "A cada semestre",
  ANUAL: "Todo ano",
};

/** O quadro do perfil lê só o contexto e a recorrência dos itens em aberto. */
export async function listarItensAtribuidosDoExterno(ctx: ContextoUsuario) {
  return consultarItensDoExterno(ctx, async (tx, escopo) => {
    const [tarefas, subtarefas] = await Promise.all([
      tx.tarefa.findMany({
        where: { ...escopo.tarefas, status: { notIn: ["CONCLUIDO", "CANCELADO"] } },
        select: { id: true, nome: true, prazo: true, periodicidade: true, serieId: true, serieEncerradaEm: true, projeto: { select: { nome: true } } },
      }),
      tx.subtarefa.findMany({
        where: { ...escopo.subtarefas, status: { in: [...SITUACOES_ABERTAS_SUBTAREFA] } },
        select: { id: true, titulo: true, prazo: true, tarefaId: true, tarefa: { select: { nome: true } } },
      }),
    ]);

    return selecionarOcorrenciasAtribuidas([
      ...tarefas.map((tarefa) => ({
        id: tarefa.id, tarefaId: tarefa.id, tipo: "TAREFA" as const, nome: tarefa.nome, contexto: tarefa.projeto.nome,
        prazo: tarefa.prazo, serieId: tarefa.serieId,
        rotulo: tarefa.serieEncerradaEm ? "Série encerrada" : tarefa.periodicidade ? FREQUENCIAS_DO_PERFIL[tarefa.periodicidade] : "Avulsa",
      })),
      ...subtarefas.map((subtarefa) => ({
        id: subtarefa.id, tarefaId: subtarefa.tarefaId, tipo: "SUBTAREFA" as const, nome: subtarefa.titulo, contexto: subtarefa.tarefa.nome,
        prazo: subtarefa.prazo, serieId: null, rotulo: "Subtarefa",
      })),
    ]);
  });
}
