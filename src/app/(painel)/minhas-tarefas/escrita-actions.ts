"use server";
/**
 * Actions de escrita do colaborador interno em tarefas (Fase 3b). Montam os campos um a um (nada do formulário é repassado
 * inteiro), obtêm o contexto da sessão e deixam as regras para `src/lib/escrita-do-interno.ts` e para o banco.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { obterContexto } from "@/server/auth/contexto";
import { alterarStatusDoInterno, cancelarItemDoInterno, criarTarefaDoInterno, duplicarTarefaDoInterno, editarSubtarefaDoInterno, editarTarefaDoInterno } from "@/lib/escrita-do-interno";
import { comecarSubtarefa } from "@/lib/comecar-subtarefa";
import { horaVisitaDoFormulario } from "@/lib/horario-visita";
import { revalidarTrabalhoDoInterno } from "./revalidar-trabalho";

const texto = (formData: FormData, campo: string) => String(formData.get(campo) ?? "").trim();

/** O seletor envia `usuario:<id>` (quem tem conta), o id da pessoa envolvida ou vazio (sem responsável). */
function responsavelDoFormulario(formData: FormData) {
  const valor = texto(formData, "responsavelId");
  if (valor.startsWith("usuario:")) return { responsavelId: null, responsavelUsuarioId: valor.slice("usuario:".length) || null };
  return { responsavelId: valor || null, responsavelUsuarioId: null };
}

function prazoObrigatorio(formData: FormData): Date {
  const valor = texto(formData, "prazo");
  const data = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(`${valor}T00:00:00.000Z`) : new Date(NaN);
  if (Number.isNaN(data.getTime())) throw new Error("Informe um prazo válido.");
  return data;
}

export async function criarTarefaDoInternoAction(formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const tarefa = await criarTarefaDoInterno(ctx, {
    projetoId: texto(formData, "projetoId"),
    nome: texto(formData, "nome"),
    descricao: texto(formData, "descricao") || null,
    prazo: prazoObrigatorio(formData),
    status: texto(formData, "status") || null,
    horaVisitaMinutos: horaVisitaDoFormulario(formData.get("horaVisita")),
    ...responsavelDoFormulario(formData),
  });
  revalidarTrabalhoDoInterno();
  revalidatePath(`/meus-projetos/${tarefa.projetoId}`);
  redirect(`/minhas-tarefas/${tarefa.id}`);
}

export async function duplicarTarefaDoInternoAction(tarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const tarefa = await duplicarTarefaDoInterno(ctx, tarefaId, {
    nome: texto(formData, "nome"),
    prazo: prazoObrigatorio(formData),
    ...responsavelDoFormulario(formData),
  });
  revalidarTrabalhoDoInterno();
  revalidatePath(`/meus-projetos/${tarefa.projetoId}`);
  redirect(`/minhas-tarefas/${tarefa.id}`);
}

export async function editarTarefaDoInternoAction(tarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  await editarTarefaDoInterno(ctx, tarefaId, {
    nome: texto(formData, "nome"),
    descricao: texto(formData, "descricao") || null,
    prazo: prazoObrigatorio(formData),
    horaVisitaMinutos: horaVisitaDoFormulario(formData.get("horaVisita")),
    ...responsavelDoFormulario(formData),
  });
  revalidarTrabalhoDoInterno();
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
  redirect(`/minhas-tarefas/${tarefaId}`);
}

/** Fase 7: "Começar" a subtarefa (responsável, interno do projeto ou administração; o banco confere quem pode). */
export async function comecarSubtarefaAction(subtarefaId: string): Promise<void> {
  const ctx = await obterContexto();
  const { tarefaId } = await comecarSubtarefa(ctx, subtarefaId);
  revalidarTrabalhoDoInterno();
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath("/subtarefas");
}

export async function alterarStatusDoInternoAction(tarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  await alterarStatusDoInterno(ctx, tarefaId, texto(formData, "status"));
  revalidarTrabalhoDoInterno();
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
}

export async function editarSubtarefaDoInternoAction(subtarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const prazo = texto(formData, "prazo");
  const responsavel = responsavelDoFormulario(formData);
  const { tarefaId } = await editarSubtarefaDoInterno(ctx, subtarefaId, {
    titulo: texto(formData, "titulo"),
    descricao: texto(formData, "descricao") || null,
    prazo: prazo ? prazoObrigatorio(formData) : null,
    atribuidoAId: responsavel.responsavelId,
    atribuidoAUsuarioId: responsavel.responsavelUsuarioId,
  });
  revalidarTrabalhoDoInterno();
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
  redirect(`/minhas-tarefas/${tarefaId}?subtarefa=${subtarefaId}`);
}

export async function cancelarTarefaDoInternoAction(tarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  await cancelarItemDoInterno(ctx, "TAREFA", tarefaId, texto(formData, "motivo"));
  revalidarTrabalhoDoInterno();
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
  redirect(`/minhas-tarefas/${tarefaId}`);
}

export async function cancelarSubtarefaDoInternoAction(subtarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const { tarefaId } = await cancelarItemDoInterno(ctx, "SUBTAREFA", subtarefaId, texto(formData, "motivo"));
  revalidarTrabalhoDoInterno();
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
  redirect(`/minhas-tarefas/${tarefaId}`);
}
