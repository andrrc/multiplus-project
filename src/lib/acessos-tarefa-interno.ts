import type { AcessoATarefa } from "@/lib/acessos-tarefa-interno-regras";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

export function listarAcessosDaTarefaParaInterno(ctx: ContextoUsuario, tarefaId: string): Promise<AcessoATarefa[]> {
  if (ctx.perfil !== "ADMIN_INTERNO") return Promise.resolve([]);
  return comContextoDeUsuario(ctx, (tx) => tx.$queryRaw<AcessoATarefa[]>`
    SELECT nome, perfil, voce, alcance, subtarefas FROM acessos_da_tarefa_para_interno(${tarefaId})
  `);
}
