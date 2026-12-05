"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { EntidadeTipo, Perfil } from "@prisma/client";
import { exigirAdmin } from "@/server/auth/contexto";
import { criarUsuarioInterno, type AtribuicaoInput } from "@/lib/usuarios";
import { lerEscolhaEmpresa } from "@/lib/empresa-usuario";
import { MENSAGENS_RECUSA_USUARIO } from "../mensagens";
import type { EstadoFormularioUsuario } from "../usuario-form";

const PERFIS_VALIDOS: Perfil[] = ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"];

/**
 * Os checkboxes vêm como "PROJETO:id" / "TAREFA:id" — um campo só para os dois tipos.
 * Não é exportada: num arquivo "use server" toda export vira Server Action e precisa ser
 * async, e esta é só uma leitura de FormData.
 */
function lerAtribuicoes(formData: FormData): AtribuicaoInput[] {
  return formData
    .getAll("atribuicoes")
    .map((valor) => String(valor).split(":"))
    .filter(([tipo, id]) => (tipo === "PROJETO" || tipo === "TAREFA") && id)
    .map(([tipo, id]) => ({ entidadeTipo: tipo as EntidadeTipo, entidadeId: id }));
}

export async function criarUsuarioAction(
  _estadoAnterior: EstadoFormularioUsuario,
  formData: FormData,
): Promise<EstadoFormularioUsuario> {
  const ctx = await exigirAdmin();

  // A empresa vem antes do perfil (Fase 4). O servidor confere a combinação e se o cliente existe e está ativo.
  const empresa = lerEscolhaEmpresa(formData.get("empresa"));
  if (!empresa) return { erro: "Escolha a empresa.", campo: "empresa" };

  const perfil = PERFIS_VALIDOS.find((p) => p === formData.get("perfil"));
  if (!perfil) return { erro: "Escolha um perfil de acesso." };

  const pessoaEnvolvidaId = String(formData.get("pessoaEnvolvidaId") ?? "").trim();

  const resultado = await criarUsuarioInterno(ctx, {
    nome: String(formData.get("nome") ?? ""),
    email: String(formData.get("email") ?? ""),
    perfil,
    empresa,
    // "+ Novo prestador" (decisão 3a): o servidor valida nome e CNPJ e grava o prestador junto com a conta.
    ...(empresa.tipo === "NOVO_PRESTADOR"
      ? { novoPrestador: { nome: String(formData.get("prestadorNome") ?? ""), cnpj: String(formData.get("prestadorCnpj") ?? "") } }
      : {}),
    ...(pessoaEnvolvidaId ? { pessoaEnvolvidaId } : {}),
    cargo: String(formData.get("cargo") ?? ""),
    telefone: String(formData.get("telefone") ?? ""),
    // O formulário só envia o documento do tipo escolhido; o outro vem vazio e é
    // descartado na normalização.
    cpf: String(formData.get("cpf") ?? ""),
    cnpj: String(formData.get("cnpj") ?? ""),
    observacoes: String(formData.get("observacoes") ?? ""),
    atribuicoes: lerAtribuicoes(formData),
  });

  if (!resultado.sucesso) return MENSAGENS_RECUSA_USUARIO[resultado.motivo];

  revalidatePath("/usuarios");
  if (empresa.tipo === "CLIENTE") revalidatePath(`/clientes/${empresa.clienteId}`);

  // RF-040 — falha no envio do convite não desfaz a criação: o usuário existe e a Tela A1
  // oferece "Reenviar convite". A listagem mostra o status "Pendente de ativação" de
  // qualquer forma, então o aviso vai junto do destino.
  redirect(
    resultado.convite === "enviado"
      ? "/usuarios?convite=enviado"
      : resultado.convite === "nao_configurado"
        ? "/usuarios?convite=manual"
        : "/usuarios?convite=falhou",
  );
}
