export type PessoaDaEmpresa = {
  nome: string;
  cargo: string | null;
  acesso: "SEM_ACESSO" | "BLOQUEADO" | "PENDENTE" | "EXTERNO" | "PORTAL";
  tarefas: number;
  subtarefas: number;
};

export type PontoDeContatoDoInterno = { nome: string | null; cargo: string | null; email: string | null };

const ROTULOS: Record<PessoaDaEmpresa["acesso"], string> = {
  SEM_ACESSO: "Sem acesso",
  BLOQUEADO: "Acesso bloqueado",
  PENDENTE: "Convite pendente",
  EXTERNO: "Colaborador externo",
  PORTAL: "Portal do cliente",
};

export function descreverAcessoDaPessoa({ acesso, tarefas, subtarefas }: PessoaDaEmpresa): string {
  return [
    ROTULOS[acesso],
    tarefas > 0 && `${tarefas} ${tarefas === 1 ? "tarefa" : "tarefas"}`,
    subtarefas > 0 && `${subtarefas} ${subtarefas === 1 ? "subtarefa" : "subtarefas"}`,
  ].filter(Boolean).join(" · ");
}
