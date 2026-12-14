import type { Perfil } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

type AcessoAoProjeto = { nome: string; perfil: Perfil; voce: boolean; projetoInteiro: boolean; tarefas: number; subtarefas: number };

export function listarAcessosDoProjetoParaInterno(ctx: ContextoUsuario, projetoId: string): Promise<AcessoAoProjeto[]> {
  return comContextoDeUsuario(ctx, (tx) => tx.$queryRaw<AcessoAoProjeto[]>`
    SELECT nome, perfil, voce, "projetoInteiro", tarefas, subtarefas FROM acessos_do_projeto_para_interno(${projetoId})
  `);
}

export function descreverAcessoAoProjeto(pessoa: AcessoAoProjeto): string {
  if (pessoa.perfil === "CLIENTE") return "Portal do cliente · visão resumida";
  const papel = { ADMIN: "Administração", ADMIN_INTERNO: "Colaborador interno", ADMIN_EXTERNO: "Colaborador externo" }[pessoa.perfil];
  if (pessoa.projetoInteiro) return `${papel} · projeto inteiro`;
  return [
    papel,
    pessoa.tarefas > 0 && `${pessoa.tarefas} ${pessoa.tarefas === 1 ? "tarefa" : "tarefas"}`,
    pessoa.subtarefas > 0 && `${pessoa.subtarefas} ${pessoa.subtarefas === 1 ? "subtarefa" : "subtarefas"}`,
  ].filter(Boolean).join(" · ");
}
