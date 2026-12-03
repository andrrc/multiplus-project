/**
 * Fase 7, botão "Começar" (docs/analises/fase7-subtarefa-a-iniciar.md, decisão 1a). Quem pode começar e o que muda são regras
 * da função `comecar_subtarefa` do banco: o responsável pela subtarefa, o interno do projeto ou a administração, só de
 * "A iniciar" para "Em andamento". Aqui só se recusa cedo o perfil Cliente e se traduz a mensagem do banco.
 */
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { mensagemDaRegra } from "@/lib/escrita-do-interno";

export const MENSAGEM_SEM_PERMISSAO_COMECAR = "Sem permissão para começar esta subtarefa.";

export async function comecarSubtarefa(ctx: ContextoUsuario, subtarefaId: string): Promise<{ tarefaId: string }> {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") {
    throw new Error(MENSAGEM_SEM_PERMISSAO_COMECAR);
  }
  return comContextoDeUsuario(ctx, async (tx) => {
    await tx.$executeRaw`SELECT comecar_subtarefa(${subtarefaId})`;
    const subtarefa = await tx.subtarefa.findUniqueOrThrow({ where: { id: subtarefaId }, select: { tarefaId: true } });
    return { tarefaId: subtarefa.tarefaId };
  }).catch((erro) => { throw mensagemDaRegra(erro); });
}
