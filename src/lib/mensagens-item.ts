import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { validarTextoMensagem } from "@/lib/mensagens-item-regras";

export type AlvoMensagem = { tipo: "TAREFA" | "SUBTAREFA"; id: string };
export type MensagemDaConversa = { id: string; autorNome: string; texto: string; criadoEm: Date; doExterno: boolean };
export type ConversaDoItem = {
  externoId: string;
  externoNome: string;
  /** Ainda é o responsável pelo item. Depois de uma troca de responsável, a equipe só lê a conversa antiga. */
  responsavel: boolean;
  /** O externo não escreve com o item fechado; a equipe escreve ao responsável atual. */
  podeEscrever: boolean;
  itemFechado: boolean;
  mensagens: MensagemDaConversa[];
};

const dadosDoItem = {
  tarefa: { select: { id: true, nome: true, projetoId: true } },
  subtarefa: { select: { id: true, titulo: true, tarefa: { select: { id: true, projetoId: true } } } },
} satisfies Prisma.MensagemItemInclude;

export type MensagemComItem = Prisma.MensagemItemGetPayload<{ include: typeof dadosDoItem }>;

export function dadosDoItemDaMensagem(mensagem: MensagemComItem) {
  const tarefa = mensagem.tarefa ?? mensagem.subtarefa?.tarefa;
  if (!tarefa) throw new Error("Item da mensagem indisponível.");
  return {
    tarefaId: tarefa.id,
    subtarefaId: mensagem.subtarefaId,
    projetoId: tarefa.projetoId,
    titulo: mensagem.tarefa?.nome ?? mensagem.subtarefa?.titulo ?? "Item",
  };
}

function valoresDosAlvos(tarefaId: string, subtarefas: readonly string[]) {
  return Prisma.join([
    Prisma.sql`('TAREFA', ${tarefaId})`,
    ...subtarefas.map((id) => Prisma.sql`('SUBTAREFA', ${id})`),
  ]);
}

/**
 * Conversas da tarefa e das subtarefas dela para a tela, por item. O banco decide o que cada perfil vê:
 * a administração e o interno atribuído leem todas as conversas, o externo só a dele e só enquanto for o responsável.
 */
export function carregarMensagens(ctx: ContextoUsuario, tarefaId: string, subtarefas: readonly string[]) {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") {
    return Promise.resolve(new Map<string, ConversaDoItem[]>());
  }
  return comContextoDeUsuario(ctx, async (tx) => {
    const mensagens = await tx.mensagemItem.findMany({
      where: { OR: [{ tarefaId }, { subtarefaId: { in: [...subtarefas] } }] },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    });
    const alvos = valoresDosAlvos(tarefaId, subtarefas);
    const itensDaPagina = [tarefaId, ...subtarefas];
    const resultado = new Map<string, ConversaDoItem[]>(itensDaPagina.map((id) => [id, []]));
    const doItem = (itemId: string) => mensagens.filter((m) => (m.tarefaId ?? m.subtarefaId) === itemId);
    const converter = (m: (typeof mensagens)[number]): MensagemDaConversa => ({
      id: m.id, autorNome: m.autorNome, texto: m.texto, criadoEm: m.criadoEm, doExterno: m.autorId === m.externoId,
    });

    if (ctx.perfil === "ADMIN_EXTERNO") {
      // Só vem linha para os itens de que ele é o responsável.
      const estados = await tx.$queryRaw<{ itemId: string; fechado: boolean }[]>`
        SELECT alvo.id AS "itemId", estado.fechado
        FROM (VALUES ${alvos}) AS alvo(tipo, id)
        CROSS JOIN LATERAL estado_pedido_prazo(alvo.tipo, alvo.id) AS estado
      `;
      for (const { itemId, fechado } of estados) {
        resultado.set(itemId, [{
          externoId: ctx.usuarioId, externoNome: "Você", responsavel: true, podeEscrever: !fechado, itemFechado: fechado,
          mensagens: doItem(itemId).filter((m) => m.externoId === ctx.usuarioId).map(converter),
        }]);
      }
      return resultado;
    }

    const responsaveis = await tx.$queryRaw<{ itemId: string; externoId: string; nome: string }[]>`
      SELECT alvo.id AS "itemId", r.id AS "externoId", r.nome
      FROM (VALUES ${alvos}) AS alvo(tipo, id)
      CROSS JOIN LATERAL externos_responsaveis_do_item(alvo.tipo, alvo.id) AS r
    `;
    // Dono de conversa antiga que já não é o responsável: o nome vem da role de serviço, como na lista de menções.
    const idsDeConversa = [...new Set(mensagens.map((m) => m.externoId))];
    const nomes = new Map(
      idsDeConversa.length
        ? (await prisma.usuario.findMany({ where: { id: { in: idsDeConversa } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome])
        : [],
    );
    for (const itemId of itensDaPagina) {
      const daConversa = doItem(itemId);
      const donos = new Map<string, { nome: string; responsavel: boolean }>();
      for (const r of responsaveis.filter((r) => r.itemId === itemId)) donos.set(r.externoId, { nome: r.nome, responsavel: true });
      for (const m of daConversa) {
        if (!donos.has(m.externoId)) donos.set(m.externoId, { nome: nomes.get(m.externoId) ?? "Colaborador externo", responsavel: false });
      }
      resultado.set(itemId, [...donos].map(([externoId, { nome, responsavel }]) => ({
        externoId, externoNome: nome, responsavel, podeEscrever: responsavel, itemFechado: false,
        mensagens: daConversa.filter((m) => m.externoId === externoId).map(converter),
      })));
    }
    return resultado;
  });
}

/**
 * Envia uma mensagem. O externo escreve a própria conversa (`externoId` é ignorado ou tem de ser ele); a equipe diz a qual
 * externo responsável escreve. Toda a autorização é da função `enviar_mensagem_item`, no banco.
 */
export async function enviarMensagemItem(
  ctx: ContextoUsuario, alvo: AlvoMensagem, externoId: string | null, texto: string,
): Promise<MensagemComItem> {
  const conteudo = validarTextoMensagem(texto);
  return comContextoDeUsuario(ctx, async (tx) => {
    const [criada] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM enviar_mensagem_item(${alvo.tipo}, ${alvo.id}, CAST(${externoId} AS text), ${conteudo})
    `;
    return tx.mensagemItem.findUniqueOrThrow({ where: { id: criada.id }, include: dadosDoItem });
  });
}
