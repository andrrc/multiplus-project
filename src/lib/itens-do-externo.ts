import type { Periodicidade, Prisma } from "@prisma/client";
import { situacaoDoEnvio, type SituacaoDoEnvio } from "@/lib/comprovantes-arquivos";
import { emConferenciaDesde, type PedidoParaPrazo } from "@/lib/prazo-em-conferencia";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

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

/** Cada linha pertence ao externo por um vínculo com o próprio item, sob a RLS da sessão. */
export async function listarItensDoExterno(ctx: ContextoUsuario): Promise<ItemDoExterno[]> {
  if (ctx.perfil !== "ADMIN_EXTERNO") throw new Error("Visão exclusiva do colaborador externo.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const [usuario, atribuicoes] = await Promise.all([
      tx.usuario.findFirst({ where: { id: ctx.usuarioId, ativo: true, perfil: "ADMIN_EXTERNO" }, select: { pessoaEnvolvidaId: true } }),
      tx.atribuicao.findMany({ where: { usuarioId: ctx.usuarioId, entidadeTipo: "TAREFA" }, select: { entidadeId: true } }),
    ]);
    if (!usuario) return [];
    const pessoaId = usuario.pessoaEnvolvidaId;
    const tarefaAtiva = { ativo: true, projeto: { ativo: true, cliente: { ativo: true } } };
    const [tarefas, subtarefas] = await Promise.all([
      tx.tarefa.findMany({
        where: { ...tarefaAtiva, OR: [
          { id: { in: atribuicoes.map((atribuicao) => atribuicao.entidadeId) } },
          { responsavelUsuarioId: ctx.usuarioId },
          ...(pessoaId ? [{ responsavelId: pessoaId }] : []),
        ] },
        select: { ...CAMPOS_DO_ITEM, nome: true, periodicidade: true, projeto: { select: { nome: true } } },
      }),
      tx.subtarefa.findMany({
        where: { ativo: true, tarefa: tarefaAtiva, OR: [
          { atribuidoAUsuarioId: ctx.usuarioId },
          ...(pessoaId ? [{ atribuidoAId: pessoaId }] : []),
        ] },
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
