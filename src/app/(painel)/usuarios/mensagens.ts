/**
 * Mensagens das recusas do cadastro e da edição de usuário, compartilhadas pelas duas actions. O erro que tem campo volta marcado
 * nele, para a tela não perder o resto do formulário preenchido (estado A2 do PDD).
 */
import type { MotivoRecusaUsuario } from "@/lib/usuarios";
import { MENSAGEM_OUTRA_EMPRESA, MENSAGEM_PRESTADOR_INATIVO, MENSAGEM_SEM_EMPRESA } from "@/lib/empresa-usuario";
import { MENSAGENS_PRESTADOR } from "@/lib/prestadores-regras";
import type { EstadoFormularioUsuario } from "./usuario-form";

export const MENSAGENS_RECUSA_USUARIO: Record<MotivoRecusaUsuario, EstadoFormularioUsuario> = {
  sem_permissao: { erro: "Ação restrita ao Administrador." },
  nao_encontrado: { erro: "Usuário não encontrado." },
  nome_obrigatorio: { erro: "Informe o nome.", campo: "nome" },
  email_invalido: { erro: "E-mail inválido.", campo: "email" },
  email_duplicado: { erro: "Já existe um usuário com esse e-mail.", campo: "email" },
  perfil_invalido: { erro: "Escolha um perfil de acesso." },
  atribuicao_incompativel: { erro: "As atribuições não correspondem à granularidade do perfil escolhido." },
  cpf_invalido: { erro: "CPF inválido.", campo: "cpf" },
  cnpj_invalido: { erro: "CNPJ inválido.", campo: "cnpj" },
  cpf_e_cnpj: { erro: "Informe CPF ou CNPJ, não os dois — a pessoa é física ou jurídica.", campo: "cpf" },
  telefone_invalido: { erro: "O celular deve ter DDD e 9 dígitos.", campo: "telefone" },
  empresa_invalida: { erro: "Escolha uma empresa ativa.", campo: "empresa" },
  perfil_fora_da_empresa: { erro: "Este perfil não é permitido para a empresa escolhida.", campo: "empresa" },
  atribuicao_de_outra_empresa: { erro: "O colaborador externo só recebe tarefas da própria empresa." },
  pessoa_invalida: { erro: "Esta pessoa não está disponível para receber acesso (já tem acesso ou foi desativada)." },
  responsavel_em_outra_empresa: {
    erro: "Esta pessoa é responsável por tarefas ou subtarefas de outra empresa. Troque o responsável desses itens antes de mudar a empresa.",
    campo: "empresa",
  },
  prestador_invalido: { erro: "Escolha um prestador de serviço ativo.", campo: "empresa" },
  prestador_nome_obrigatorio: { erro: MENSAGENS_PRESTADOR.nome_obrigatorio, campo: "prestadorNome" },
  prestador_cnpj_invalido: { erro: MENSAGENS_PRESTADOR.cnpj_invalido, campo: "prestadorCnpj" },
  prestador_nome_duplicado: { erro: `${MENSAGENS_PRESTADOR.nome_duplicado} Escolha-o na lista.`, campo: "prestadorNome" },
  prestador_cnpj_duplicado: { erro: `${MENSAGENS_PRESTADOR.cnpj_duplicado} Escolha-o na lista.`, campo: "prestadorCnpj" },
};

/** Recusas da atribuição avulsa da empresa do externo (Tela A3 e lista). */
export const MENSAGENS_EMPRESA_DO_EXTERNO = {
  sem_empresa: MENSAGEM_SEM_EMPRESA,
  outra_empresa: MENSAGEM_OUTRA_EMPRESA,
  prestador_inativo: MENSAGEM_PRESTADOR_INATIVO,
} as const;
