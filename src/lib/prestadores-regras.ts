/**
 * Regras puras do cadastro de prestadores de serviço (docs/analises/externo-prestador-de-servico.md). Sem banco: limpeza e
 * validação de nome e CNPJ, usadas pela tela de Configurações e pelo "+ Novo prestador" do cadastro de usuário.
 */
import { normalizarCnpj, validarCnpj } from "@/lib/cnpj";

export type DadosPrestador = { nome: string; cnpj?: string | null };

export type MotivoRecusaPrestador =
  | "sem_permissao"
  | "nome_obrigatorio"
  | "nome_longo"
  | "cnpj_invalido"
  | "nome_duplicado"
  | "cnpj_duplicado"
  | "nao_encontrado";

export const MENSAGENS_PRESTADOR: Record<MotivoRecusaPrestador, string> = {
  sem_permissao: "Ação restrita ao Administrador.",
  nome_obrigatorio: "Informe o nome do prestador.",
  nome_longo: "O nome do prestador pode ter até 200 caracteres.",
  cnpj_invalido: "CNPJ do prestador inválido.",
  nome_duplicado: "Já existe um prestador com este nome.",
  cnpj_duplicado: "Já existe um prestador com este CNPJ.",
  nao_encontrado: "Prestador não encontrado.",
};

/** Nome sem espaços sobrando e CNPJ normalizado; CNPJ em branco vira `null`. */
export function limparDadosPrestador(dados: DadosPrestador): { nome: string; cnpj: string | null } {
  const cnpj = dados.cnpj?.trim();
  return { nome: dados.nome.trim().replace(/\s+/g, " "), cnpj: cnpj ? normalizarCnpj(cnpj) : null };
}

/** O que não depende do banco. A duplicidade de nome e CNPJ é conferida depois, com o cadastro. */
export function validarDadosPrestador(dados: DadosPrestador): MotivoRecusaPrestador | null {
  const { nome } = limparDadosPrestador(dados);
  if (!nome) return "nome_obrigatorio";
  if (nome.length > 200) return "nome_longo";
  const cnpj = dados.cnpj?.trim();
  if (cnpj && !validarCnpj(cnpj)) return "cnpj_invalido";
  return null;
}

/** Chave de comparação do nome: o mesmo laboratório escrito com outra caixa ou outros espaços é o mesmo prestador. */
export function chaveDoNome(nome: string): string {
  return nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}
