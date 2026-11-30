"use server";

import { revalidatePath } from "next/cache";
import { atualizarConfiguracaoInstrucoes, cadastrarModeloInstrucao, desativarModeloInstrucao } from "@/lib/instrucoes";
import { ErroValidacaoInstrucoes } from "@/lib/instrucoes-regras";
import { exigirAdmin } from "@/server/auth/contexto";

export type EstadoInstrucoes = { sucesso: boolean; mensagem: string } | null;

function lerTexto(form: FormData, campo: string): string {
  const valor = form.get(campo);
  if (valor === null) return "";
  if (typeof valor !== "string") throw new ErroValidacaoInstrucoes("Confira os campos preenchidos.");
  return valor;
}

function revalidarInstrucoes(): void {
  revalidatePath("/configuracoes");
  revalidatePath("/instrucoes");
}

export async function salvarInstrucoesAction(_estado: EstadoInstrucoes, form: FormData): Promise<EstadoInstrucoes> {
  const ctx = await exigirAdmin();
  try {
    await atualizarConfiguracaoInstrucoes(ctx, {
      videoUrl: lerTexto(form, "videoUrl"),
      contatoGeralNome: lerTexto(form, "contatoGeralNome"),
      contatoGeralTelefone: lerTexto(form, "contatoGeralTelefone"),
      contatoGeralEmail: lerTexto(form, "contatoGeralEmail"),
      politicaPrivacidadeUrl: lerTexto(form, "politicaPrivacidadeUrl"),
    });
  } catch (erro) {
    return {
      sucesso: false,
      mensagem: erro instanceof ErroValidacaoInstrucoes ? erro.message : "Não foi possível salvar as Instruções. Tente novamente.",
    };
  }
  revalidarInstrucoes();
  return { sucesso: true, mensagem: "Configuração salva." };
}

export async function cadastrarModeloAction(_estado: EstadoInstrucoes, form: FormData): Promise<EstadoInstrucoes> {
  const ctx = await exigirAdmin();
  try {
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File) || !arquivo.name) throw new ErroValidacaoInstrucoes("Selecione um arquivo.");
    await cadastrarModeloInstrucao(ctx, lerTexto(form, "titulo"), arquivo);
  } catch (erro) {
    return {
      sucesso: false,
      mensagem: erro instanceof ErroValidacaoInstrucoes ? erro.message : "Não foi possível cadastrar o modelo. Tente novamente.",
    };
  }
  revalidarInstrucoes();
  return { sucesso: true, mensagem: "Modelo cadastrado." };
}

export async function desativarModeloAction(_estado: EstadoInstrucoes, form: FormData): Promise<EstadoInstrucoes> {
  const ctx = await exigirAdmin();
  try {
    const id = lerTexto(form, "id");
    if (!id) throw new ErroValidacaoInstrucoes("Selecione um modelo.");
    await desativarModeloInstrucao(ctx, id);
  } catch (erro) {
    return {
      sucesso: false,
      mensagem: erro instanceof ErroValidacaoInstrucoes ? erro.message : "Não foi possível desativar o modelo. Tente novamente.",
    };
  }
  revalidarInstrucoes();
  return { sucesso: true, mensagem: "Modelo desativado." };
}
