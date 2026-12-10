/**
 * Situação do acesso do cliente ao portal, mostrada na lista de Clientes (coluna "Portal do cliente"). É derivada dos
 * usuários do perfil CLIENTE ligados ao cadastro, com a mesma regra do status de acesso de Usuários: "pendente" é o
 * convite sem senha definida, usuário desativado não conta como acesso e, sem nenhum ativo, o acesso é "bloqueado".
 */
export type StatusPortalCliente = "ATIVO" | "PENDENTE" | "BLOQUEADO" | "SEM_ACESSO";

export const ROTULO_STATUS_PORTAL: Record<StatusPortalCliente, string> = {
  ATIVO: "Ativo",
  PENDENTE: "Convite pendente",
  BLOQUEADO: "Bloqueado",
  SEM_ACESSO: "Sem acesso",
};

export function statusPortalDoCliente(usuarios: ReadonlyArray<{ ativo: boolean; senhaHash: string | null }>): StatusPortalCliente {
  const ativos = usuarios.filter((usuario) => usuario.ativo);
  if (ativos.some((usuario) => usuario.senhaHash)) return "ATIVO";
  if (ativos.length > 0) return "PENDENTE";
  // Há acesso criado, mas todo inativo: bloqueado à mão na ficha ou junto com a desativação do cliente.
  return usuarios.length > 0 ? "BLOQUEADO" : "SEM_ACESSO";
}
