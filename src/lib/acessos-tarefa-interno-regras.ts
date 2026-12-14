import type { Perfil } from "@prisma/client";

export type AcessoATarefa = {
  nome: string;
  perfil: Perfil;
  voce: boolean;
  alcance: "ADMINISTRACAO" | "PROJETO" | "TAREFA" | "SUBTAREFAS" | "PORTAL";
  subtarefas: number;
};

const PAPEL: Record<Perfil, string> = {
  ADMIN: "Administração",
  ADMIN_INTERNO: "Colaborador interno",
  ADMIN_EXTERNO: "Colaborador externo",
  CLIENTE: "Portal do cliente",
};

export function descreverAcessoATarefa({ perfil, alcance, subtarefas }: AcessoATarefa): string {
  const papel = PAPEL[perfil];
  switch (alcance) {
    case "ADMINISTRACAO": return papel;
    case "PROJETO": return `${papel} · Pelo projeto`;
    case "TAREFA": return `${papel} · Só esta tarefa`;
    case "SUBTAREFAS": return `${papel} · ${subtarefas} ${subtarefas === 1 ? "subtarefa" : "subtarefas"}`;
    case "PORTAL": return `${papel} · Visão resumida`;
  }
}
