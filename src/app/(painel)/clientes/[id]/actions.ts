"use server";
/**
 * Actions do módulo `src/app/(painel)/clientes/[id]`. Recebem dados enviados pela interface, obtêm o contexto autenticado, validam as entradas no servidor e encaminham operações às funções de domínio; a interface não é a barreira de autorização.
 */

import { revalidatePath } from "next/cache";
import { obterContexto, exigirAdmin } from "@/server/auth/contexto";
import {
  adicionarDocumento,
  classificarDocumentos,
  criarAcessoCliente,
  definirAcessoClienteAtivo,
  reenviarConviteAcessoCliente,
} from "@/lib/clientes";
import {
  adicionarPessoaEnvolvida,
  criarAcessoPessoaEnvolvida,
  validarPessoaEnvolvida,
} from "@/lib/pessoas-envolvidas";
import { definirAtivo, exigirClienteAtivo, type EntidadeDesativavel } from "@/lib/desativacao";
import type { PessoaEnvolvidaInput } from "@/lib/clientes";
import type { ContextoUsuario } from "@/lib/prisma-app";

/**
 * RF-039 — converte o `throw` de `exigirClienteAtivo` em erro de formulário. Devolve
 * `null` quando o cliente está ativo e pode seguir.
 *
 * Não é exportada: num arquivo "use server" toda export vira Server Action, e esta é uma
 * guarda interna, não um endpoint.
 */
async function barrarClienteDesativado(
  ctx: ContextoUsuario,
  clienteId: string,
  acao: string,
): Promise<{ erro: string } | null> {
  try {
    await exigirClienteAtivo(ctx, clienteId, acao);
    return null;
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : "Cliente indisponível." };
  }
}

export type EstadoAdicionarPessoaEnvolvida = { erro?: string; sucessoEm?: number };

export async function adicionarPessoaEnvolvidaAction(
  clienteId: string,
  _estadoAnterior: EstadoAdicionarPessoaEnvolvida,
  formData: FormData,
): Promise<EstadoAdicionarPessoaEnvolvida> {
  const ctx = await obterContexto();
  if (ctx.perfil !== "ADMIN") return { erro: "Ação restrita ao Administrador." };

  const dados: PessoaEnvolvidaInput = {
    tipo: formData.get("tipo") === "EMPRESA" ? "EMPRESA" : "PESSOA",
    nome: String(formData.get("nome") ?? "").trim(),
    cpf: String(formData.get("cpf") ?? "").trim() || undefined,
    cnpj: String(formData.get("cnpj") ?? "").trim() || undefined,
    telefone: String(formData.get("telefone") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
    temAcesso: formData.get("temAcesso") === "on",
  };

  const erro = validarPessoaEnvolvida(dados);
  if (erro) return { erro };

  const pessoa = await adicionarPessoaEnvolvida(ctx, clienteId, dados);
  if (dados.temAcesso) await criarAcessoPessoaEnvolvida(pessoa.id);

  revalidatePath(`/clientes/${clienteId}`);
  return { sucessoEm: Date.now() };
}

export type EstadoAdicionarDocumento = { erro?: string; sucessoEm?: number };

export async function adicionarDocumentoAction(
  clienteId: string,
  _estadoAnterior: EstadoAdicionarDocumento,
  formData: FormData,
): Promise<EstadoAdicionarDocumento> {
  const ctx = await obterContexto();
  if (ctx.perfil !== "ADMIN") return { erro: "Ação restrita ao Administrador." };

  const nome = String(formData.get("nome") ?? "").trim();
  const link = String(formData.get("link") ?? "").trim();
  if (!nome || !link) return { erro: "Preencha o nome e o link do documento." };

  await adicionarDocumento(ctx, clienteId, nome, link, String(formData.get("classificacao") ?? "PENDENTE"));
  revalidatePath(`/clientes/${clienteId}`);
  return { sucessoEm: Date.now() };
}

export async function classificarDocumentosAction(clienteId: string, _estado: { aviso?: string; erro?: string }, formData: FormData): Promise<{ aviso?: string; erro?: string }> {
  const ctx = await exigirAdmin();
  try {
    const quantidade = await classificarDocumentos(ctx, clienteId, formData.getAll("documento").map(String), String(formData.get("classificacao")));
    revalidatePath(`/clientes/${clienteId}`);
    return { aviso: quantidade === 1 ? "1 documento classificado." : `${quantidade} documentos classificados.` };
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : "Não foi possível classificar os documentos." };
  }
}

export type EstadoCriarAcesso = {
  erro?: string;
  convite?: "enviado" | "nao_configurado" | "falha_no_envio";
  link?: string;
};

export async function criarAcessoAction(clienteId: string): Promise<EstadoCriarAcesso> {
  const ctx = await exigirAdmin();

  // RF-039 — segunda camada: `criarAcessoCliente` já recusa cliente desativado, mas ela roda
  // na role dona. Esta guarda passa pela RLS, então cobre também o caso de o cliente nem ser
  // visível para quem chamou.
  const barrado = await barrarClienteDesativado(ctx, clienteId, "criar o acesso");
  if (barrado) return barrado;

  const resultado = await criarAcessoCliente(clienteId);
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      sem_email: "Cadastre o Ponto de Contato antes de criar o acesso.",
      ja_existe: "Já existe um usuário cadastrado com esse e-mail.",
      cliente_desativado:
        "Este cliente está desativado. Reative-o antes de criar o acesso.",
    };
    return { erro: mensagens[resultado.motivo] };
  }

  return { convite: resultado.convite, link: resultado.link };
}

export type EstadoReenviarConviteCliente = {
  erro?: string;
  convite?: "enviado" | "nao_configurado" | "falha_no_envio";
  link?: string;
  destinatario?: string;
};

/** RF-031 — reenvia convite só para a conta CLIENTE pendente da ficha informada. */
export async function reenviarConviteClienteAction(
  clienteId: string,
): Promise<EstadoReenviarConviteCliente> {
  const ctx = await exigirAdmin();

  // A action também confere o vínculo sob RLS; o serviço repete a guarda porque usa role dona.
  const barrado = await barrarClienteDesativado(ctx, clienteId, "reenviar o convite");
  if (barrado) return barrado;

  const resultado = await reenviarConviteAcessoCliente(ctx, clienteId);
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      sem_permissao: "Ação restrita ao Administrador.",
      cliente_nao_encontrado: "Cliente não encontrado.",
      cliente_desativado: "Reative o cadastro do cliente antes de reenviar o convite.",
      acesso_nao_encontrado: "Este cliente ainda não tem acesso ao portal para reenviar.",
      acesso_bloqueado: "Desbloqueie o acesso do cliente antes de reenviar o convite.",
      ja_ativado: "A conta já foi ativada. O cliente deve usar “Esqueci minha senha” na tela de login.",
    };
    return { erro: mensagens[resultado.motivo] };
  }

  return {
    convite: resultado.convite,
    link: resultado.link,
    destinatario: resultado.destinatario,
  };
}

export async function definirAcessoAtivoAction(
  clienteId: string,
  usuarioId: string,
  ativo: boolean,
): Promise<{ erro?: string }> {
  await exigirAdmin();
  const resultado = await definirAcessoClienteAtivo(clienteId, usuarioId, ativo);
  if (!resultado.sucesso) {
    return {
      erro: resultado.motivo === "cliente_desativado"
        ? "Reative o cadastro do cliente antes de desbloquear o acesso."
        : "Acesso não encontrado.",
    };
  }
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/clientes");
  return {};
}

/**
 * RF-039 — desativação/reativação a partir da tela de detalhe: o próprio cliente, uma
 * pessoa envolvida ou um documento. A mesma action serve às três porque a regra é a mesma
 * (RN-007, só Administrador) e o serviço é um só.
 */
export async function definirAtivoAction(
  clienteId: string,
  entidade: EntidadeDesativavel,
  id: string,
  ativo: boolean,
  /** Só para o cliente: bloquear (ao desativar) ou devolver (ao reativar) os acessos da empresa. */
  acessosDaEmpresa = false,
): Promise<EstadoCriarAcesso> {
  const ctx = await exigirAdmin();

  const resultado = await definirAtivo(ctx, entidade, id, ativo, { acessosDaEmpresa: entidade === "cliente" && acessosDaEmpresa });
  if (!resultado.sucesso) {
    const mensagens: Record<typeof resultado.motivo, string> = {
      sem_permissao: "Ação restrita ao Administrador.",
      auto_desativacao: "Você não pode desativar o próprio acesso.",
      nao_encontrado: "Registro não encontrado.",
      cliente_desativado: "Reative o cadastro do cliente antes de desbloquear o acesso.",
    };
    return { erro: mensagens[resultado.motivo] };
  }

  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/clientes");
  return {};
}

