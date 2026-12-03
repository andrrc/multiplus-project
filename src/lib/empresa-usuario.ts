/**
 * Regras puras da empresa no cadastro de usuário (Fase 4, análise em docs/analises/fase4-empresa-antes-do-perfil.md). Sem acesso a
 * banco: o que a empresa escolhida permite de perfil, como o formulário envia a escolha e se um externo pode atuar num projeto.
 *
 * A empresa do colaborador externo é o cliente da pessoa envolvida ligada a ele (ADR-007); a da equipe é a Múltiplus.
 */
import type { Perfil } from "@prisma/client";

/** Valor do campo Empresa para a equipe da Múltiplus. Qualquer outro valor é o id de um cliente. */
export const EMPRESA_EQUIPE = "EQUIPE";
/** Valor do campo Empresa na edição de um externo antigo que ainda não tem empresa (decisão 3a). */
export const SEM_EMPRESA = "SEM_EMPRESA";

export type EscolhaEmpresa =
  | { tipo: "EQUIPE" }
  | { tipo: "CLIENTE"; clienteId: string }
  | { tipo: "SEM_EMPRESA" };

/** Lê o campo Empresa do formulário. Vazio não é escolha. */
export function lerEscolhaEmpresa(valor: unknown): EscolhaEmpresa | null {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (!texto) return null;
  if (texto === EMPRESA_EQUIPE) return { tipo: "EQUIPE" };
  if (texto === SEM_EMPRESA) return { tipo: "SEM_EMPRESA" };
  return { tipo: "CLIENTE", clienteId: texto };
}

/** Perfis que cada empresa permite. O perfil Cliente é criado na ficha do cliente (decisão 4a), mas aparece como opção. */
export function perfisDaEmpresa(tipo: EscolhaEmpresa["tipo"]): Perfil[] {
  if (tipo === "EQUIPE") return ["ADMIN", "ADMIN_INTERNO"];
  if (tipo === "CLIENTE") return ["ADMIN_EXTERNO", "CLIENTE"];
  return ["ADMIN_EXTERNO"];
}

/** O perfil é aceito para a empresa escolhida. */
export function perfilPermitidoNaEmpresa(perfil: Perfil, escolha: EscolhaEmpresa): boolean {
  return perfisDaEmpresa(escolha.tipo).includes(perfil);
}

export type SituacaoDoExterno = "ok" | "sem_empresa" | "outra_empresa";

/** Se o externo pode atuar num projeto do cliente informado. `empresaDoExterno` é o cliente da pessoa envolvida dele. */
export function situacaoDoExterno(empresaDoExterno: string | null | undefined, clienteDoProjeto: string): SituacaoDoExterno {
  if (!empresaDoExterno) return "sem_empresa";
  return empresaDoExterno === clienteDoProjeto ? "ok" : "outra_empresa";
}

export const MENSAGEM_OUTRA_EMPRESA = "Este colaborador externo é de outra empresa.";
export const MENSAGEM_SEM_EMPRESA = "Defina a empresa deste colaborador externo antes de atribuir tarefas a ele.";

/** Texto do rodapé do cadastro ("Carlos Souza verá 1 tarefa de Indústria Alfa Ltda"). */
export function resumoDoCadastro(dados: { nome: string; perfil: Perfil; empresa: string | null; quantidade: number }): string {
  const quem = dados.nome.trim() || "Esta pessoa";
  const n = dados.quantidade;
  switch (dados.perfil) {
    case "ADMIN":
      return `${quem} terá acesso total ao sistema.`;
    case "ADMIN_INTERNO":
      return `${quem} verá ${n} ${n === 1 ? "projeto" : "projetos"} por completo.`;
    case "ADMIN_EXTERNO":
      return `${quem} verá ${n} ${n === 1 ? "tarefa" : "tarefas"}${dados.empresa ? ` de ${dados.empresa}` : ""}.`;
    case "CLIENTE":
      return `${quem} verá o painel resumido${dados.empresa ? ` de ${dados.empresa}` : ""}.`;
  }
}
