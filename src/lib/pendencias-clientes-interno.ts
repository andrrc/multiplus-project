import type { Prisma } from "@prisma/client";
import { agruparContasPorItem, type LinhaResponsavel } from "@/lib/itens-da-equipe";
import { contarMinhasPendencias } from "@/lib/lista-meus-projetos";
import { proximoPrazoDoCliente } from "@/lib/pendencias-clientes-regras";
import { emConferenciaDesde, PEDIDO_PENDENTE_PARA_PRAZO } from "@/lib/prazo-em-conferencia";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { categoriaDePendencia, pendenciasDoProjetoInterno } from "@/lib/projeto-detalhe-regras";

const PROJETO_EM_ABERTO = {
  ativo: true,
  status: { in: ["A_INICIAR", "EM_ANDAMENTO"] },
  cliente: { ativo: true },
} satisfies Prisma.ProjetoWhereInput;

const TAREFA_EM_ABERTO = { ativo: true, status: { notIn: ["CONCLUIDO", "CANCELADO"] } } satisfies Prisma.TarefaWhereInput;
const ITEM = { ativo: true, status: true, prazo: true, solicitacoesConclusao: PEDIDO_PENDENTE_PARA_PRAZO } as const;
export const SEM_PENDENCIAS_PESSOAIS = { pendencias: 0, atrasadas: 0 };

async function vinculoDaSessao(tx: Prisma.TransactionClient, usuarioId: string) {
  return tx.usuario.findUnique({
    where: { id: usuarioId, ativo: true, perfil: "ADMIN_INTERNO" },
    select: { pessoaEnvolvidaId: true },
  });
}

/** Consulta em lote só os itens próprios dos clientes já selecionados, na transação restrita do interno. */
export async function pendenciasPessoaisPorCliente(
  tx: Prisma.TransactionClient,
  usuarioId: string,
  clienteIds: string[],
  agora = new Date(),
) {
  const porCliente = new Map<string, ReturnType<typeof contarMinhasPendencias>>();
  if (!clienteIds.length) return porCliente;
  const eu = await vinculoDaSessao(tx, usuarioId);
  if (!eu) return porCliente;

  const projeto = { ...PROJETO_EM_ABERTO, clienteId: { in: clienteIds } };
  const pessoa = eu.pessoaEnvolvidaId;
  const [tarefas, subtarefas] = await Promise.all([
    tx.tarefa.findMany({
      where: { ...TAREFA_EM_ABERTO, projeto, OR: [{ responsavelUsuarioId: usuarioId }, ...(pessoa ? [{ responsavelId: pessoa }] : [])] },
      select: { ...ITEM, projeto: { select: { clienteId: true } } },
    }),
    tx.subtarefa.findMany({
      where: {
        ativo: true, status: { in: ["A_INICIAR", "EM_ANDAMENTO"] }, tarefa: { ativo: true, projeto },
        OR: [{ atribuidoAUsuarioId: usuarioId }, ...(pessoa ? [{ atribuidoAId: pessoa }] : [])],
      },
      select: { ...ITEM, tarefa: { select: { projeto: { select: { clienteId: true } } } } },
    }),
  ]);
  type Item = { ativo: boolean; status: string; prazo: Date | null; emConferenciaDesde: Date | null };
  const itensPorCliente = new Map<string, { tarefas: Item[]; subtarefas: Item[] }>();
  function itensDoCliente(id: string) {
    const itens = itensPorCliente.get(id) ?? { tarefas: [], subtarefas: [] };
    itensPorCliente.set(id, itens);
    return itens;
  }
  for (const { projeto, solicitacoesConclusao, ...item } of tarefas) {
    itensDoCliente(projeto.clienteId).tarefas.push({ ...item, emConferenciaDesde: emConferenciaDesde(solicitacoesConclusao) });
  }
  // A subtarefa própria aberta segue contando mesmo quando a tarefa-mãe ativa está encerrada.
  for (const { tarefa, solicitacoesConclusao, ...item } of subtarefas) {
    itensDoCliente(tarefa.projeto.clienteId).subtarefas.push({ ...item, emConferenciaDesde: emConferenciaDesde(solicitacoesConclusao) });
  }
  for (const [id, itens] of itensPorCliente) {
    porCliente.set(id, contarMinhasPendencias(itens.tarefas, itens.subtarefas, agora));
  }
  return porCliente;
}

export async function buscarResumoClienteDoInterno(ctx: ContextoUsuario, clienteId: string, agora = new Date()) {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Visão exclusiva do colaborador interno.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const [eu, projetos, pessoais] = await Promise.all([
      vinculoDaSessao(tx, ctx.usuarioId),
      tx.projeto.findMany({
        where: { ...PROJETO_EM_ABERTO, clienteId },
        select: { id: true, tarefas: {
          where: TAREFA_EM_ABERTO,
          orderBy: [{ prazo: "asc" }, { nome: "asc" }, { id: "asc" }],
          select: {
            id: true, nome: true, ...ITEM, responsavelId: true, responsavelUsuarioId: true,
            subtarefas: { where: { ativo: true }, select: {
              id: true, ...ITEM, atribuidoAId: true, atribuidoAUsuarioId: true,
            } },
          },
        } },
        orderBy: { id: "asc" },
      }),
      pendenciasPessoaisPorCliente(tx, ctx.usuarioId, [clienteId], agora),
    ]);
    const abertas = eu ? projetos.flatMap((projeto) => projeto.tarefas) : [];
    const tarefaIds = abertas.map((tarefa) => tarefa.id);
    const [contas, atribuicoes] = tarefaIds.length ? await Promise.all([
      tx.$queryRaw<LinhaResponsavel[]>`SELECT tipo, item_id, usuario_id, nome, externo, pessoa_envolvida_id
        FROM responsaveis_da_equipe(${tarefaIds}::text[])`,
      tx.atribuicao.findMany({
        where: { usuarioId: ctx.usuarioId, entidadeTipo: "TAREFA", entidadeId: { in: tarefaIds } },
        select: { entidadeId: true },
      }),
    ]) : [[], []];
    const contasPorItem = agruparContasPorItem(contas);
    const atribuidasAMim = new Set(atribuicoes.map((atribuicao) => atribuicao.entidadeId));
    const souResponsavel = (usuarioId: string | null, pessoaId: string | null) =>
      usuarioId === ctx.usuarioId || (pessoaId !== null && pessoaId === eu?.pessoaEnvolvidaId);

    const tarefas = abertas.map((tarefa) => {
      const contasDaTarefa = contasPorItem.get(`TAREFA:${tarefa.id}`) ?? [];
      const minha = souResponsavel(tarefa.responsavelUsuarioId, tarefa.responsavelId)
        || atribuidasAMim.has(tarefa.id) || contasDaTarefa.some((conta) => conta.usuario_id === ctx.usuarioId);
      return {
        id: tarefa.id, nome: tarefa.nome, prazo: tarefa.prazo, status: tarefa.status, ativo: tarefa.ativo,
        emConferenciaDesde: emConferenciaDesde(tarefa.solicitacoesConclusao),
        categoria: categoriaDePendencia(minha, contasDaTarefa),
        subtarefas: tarefa.subtarefas.map((subtarefa) => ({
          ativo: subtarefa.ativo, status: subtarefa.status, prazo: subtarefa.prazo,
          emConferenciaDesde: emConferenciaDesde(subtarefa.solicitacoesConclusao),
          categoria: categoriaDePendencia(
            souResponsavel(subtarefa.atribuidoAUsuarioId, subtarefa.atribuidoAId),
            contasPorItem.get(`SUBTAREFA:${subtarefa.id}`) ?? [],
          ),
        })),
      };
    });
    const proximo = proximoPrazoDoCliente(tarefas, agora);
    const tarefa = proximo.tarefa;
    return {
      projetosAtivos: eu ? projetos.length : 0,
      pendencias: pendenciasDoProjetoInterno(tarefas, agora),
      minhas: pessoais.get(clienteId) ?? SEM_PENDENCIAS_PESSOAIS,
      proximo: tarefa
        ? { tarefa: { id: tarefa.id, nome: tarefa.nome, prazo: tarefa.prazo, status: tarefa.status }, descricao: null }
        : { tarefa: null, descricao: proximo.descricao },
    };
  });
}
