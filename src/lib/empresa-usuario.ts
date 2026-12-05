/**
 * Regras puras da empresa no cadastro de usuário (Fase 4, análise em docs/analises/fase4-empresa-antes-do-perfil.md). Sem acesso a
 * banco: o que a empresa escolhida permite de perfil, como o formulário envia a escolha e se um externo pode atuar num projeto.
 *
 * A empresa do colaborador externo é o cliente da pessoa envolvida ligada a ele (ADR-007) ou um prestador de serviço que atende
 * vários clientes (docs/analises/externo-prestador-de-servico.md); a da equipe é a Múltiplus.
 */
import type { Perfil } from "@prisma/client";

/** Valor do campo Empresa para a equipe da Múltiplus. Com o prefixo de prestador, é um prestador; qualquer outro valor é o id de um cliente. */
export const EMPRESA_EQUIPE = "EQUIPE";
/** Prefixo do valor do campo Empresa quando a escolha é um prestador de serviço ("PRESTADOR:<id>"). */
export const PREFIXO_PRESTADOR = "PRESTADOR:";
/** Valor do campo Empresa que abre o cadastro de um prestador novo no próprio formulário (decisão 3a). */
export const NOVO_PRESTADOR = "NOVO_PRESTADOR";
/** Valor do campo Empresa na edição de um externo antigo que ainda não tem empresa (decisão 3a). */
export const SEM_EMPRESA = "SEM_EMPRESA";

export type EscolhaEmpresa =
  | { tipo: "EQUIPE" }
  | { tipo: "CLIENTE"; clienteId: string }
  | { tipo: "PRESTADOR"; prestadorId: string }
  | { tipo: "NOVO_PRESTADOR" }
  | { tipo: "SEM_EMPRESA" };

/** Valor do campo Empresa para um prestador. */
export function valorEmpresaPrestador(prestadorId: string): string {
  return `${PREFIXO_PRESTADOR}${prestadorId}`;
}

/** Lê o campo Empresa do formulário. Vazio não é escolha. */
export function lerEscolhaEmpresa(valor: unknown): EscolhaEmpresa | null {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (!texto) return null;
  if (texto === EMPRESA_EQUIPE) return { tipo: "EQUIPE" };
  if (texto === SEM_EMPRESA) return { tipo: "SEM_EMPRESA" };
  if (texto === NOVO_PRESTADOR) return { tipo: "NOVO_PRESTADOR" };
  if (texto.startsWith(PREFIXO_PRESTADOR)) {
    const prestadorId = texto.slice(PREFIXO_PRESTADOR.length).trim();
    return prestadorId ? { tipo: "PRESTADOR", prestadorId } : null;
  }
  return { tipo: "CLIENTE", clienteId: texto };
}

/** Perfis que cada empresa permite. O perfil Cliente é criado na ficha do cliente (decisão 4a), mas aparece como opção. */
export function perfisDaEmpresa(tipo: EscolhaEmpresa["tipo"]): Perfil[] {
  if (tipo === "EQUIPE") return ["ADMIN", "ADMIN_INTERNO"];
  if (tipo === "CLIENTE") return ["ADMIN_EXTERNO", "CLIENTE"];
  // Prestador (existente ou novo) e "Sem empresa": só colaborador externo.
  return ["ADMIN_EXTERNO"];
}

/** O perfil é aceito para a empresa escolhida. */
export function perfilPermitidoNaEmpresa(perfil: Perfil, escolha: EscolhaEmpresa): boolean {
  return perfisDaEmpresa(escolha.tipo).includes(perfil);
}

export type SituacaoDoExterno = "ok" | "sem_empresa" | "outra_empresa" | "prestador_inativo";

/**
 * Se o externo pode atuar num projeto do cliente informado. `empresaDoExterno` é o cliente da pessoa envolvida dele; `prestador`, o
 * prestador de serviço dele, que atende qualquer cliente enquanto estiver ativo (decisões 2a e 4a).
 */
export function situacaoDoExterno(
  empresaDoExterno: string | null | undefined,
  clienteDoProjeto: string,
  prestador?: { ativo: boolean } | null,
): SituacaoDoExterno {
  if (prestador) return prestador.ativo ? "ok" : "prestador_inativo";
  if (!empresaDoExterno) return "sem_empresa";
  return empresaDoExterno === clienteDoProjeto ? "ok" : "outra_empresa";
}

export const MENSAGEM_OUTRA_EMPRESA = "Este colaborador externo é de outra empresa.";
export const MENSAGEM_SEM_EMPRESA = "Defina a empresa deste colaborador externo antes de atribuir tarefas a ele.";
export const MENSAGEM_PRESTADOR_INATIVO = "O prestador de serviço deste colaborador externo está desativado.";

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
