/**
 * "Cobrar responsável" (Fase 4b-1). Toda a autorização, o estado do item e o limite de uma cobrança por item a cada 24 horas são da
 * função `cobrar_responsavel`, no banco, com o perfil e o usuário da sessão: o que chega do navegador só diz qual item cobrar.
 * Depois da transação, a aplicação avisa os cobrados (sistema e e-mail). Análise: docs/analises/fase4-cobrar-responsavel.md.
 */
import { EventoNotificacao } from "@prisma/client";
import { rotaDaCobranca, textoDoAvisoDeCobranca, type TipoItemCobravel } from "@/lib/cobranca-regras";
import { alvoDoItem } from "@/lib/avisos-contexto";
import { dispararEventoNotificacao } from "@/lib/notificacoes";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

export type CobradoPelaFuncao = {
  destinatario_id: string;
  destinatario_nome: string;
  destinatario_perfil: "ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO" | "CLIENTE";
  titulo_do_item: string;
  tarefa_id: string;
  subtarefa_id: string | null;
  prazo_do_item: Date | null;
  autor_nome: string;
};

/** Cobra os responsáveis com conta do item e devolve quem foi cobrado. O evento COBRANCA já está no histórico ao voltar. */
export async function cobrarResponsavel(ctx: ContextoUsuario, tipo: TipoItemCobravel, itemId: string): Promise<CobradoPelaFuncao[]> {
  if ((tipo !== "TAREFA" && tipo !== "SUBTAREFA") || typeof itemId !== "string" || !itemId) throw new Error("Informe um item válido.");
  return comContextoDeUsuario(ctx, (tx) => tx.$queryRaw<CobradoPelaFuncao[]>`SELECT * FROM cobrar_responsavel(${tipo}, ${itemId})`);
}

/**
 * Avisa quem foi cobrado, no sistema e por e-mail conforme a preferência de cada um. O aviso sai depois da transação e uma falha
 * dele não desfaz a cobrança já registrada. A administração abre o item em `/tarefas`; os demais, em `/minhas-tarefas`.
 */
export async function avisarCobranca(cobrados: readonly CobradoPelaFuncao[], itemId: string): Promise<void> {
  const primeiro = cobrados[0];
  if (!primeiro) return;
  const texto = textoDoAvisoDeCobranca({ tituloDoItem: primeiro.titulo_do_item, autorNome: primeiro.autor_nome, prazo: primeiro.prazo_do_item });
  const grupos = [
    { perfil: "ADMIN" as const, ids: cobrados.filter((c) => c.destinatario_perfil === "ADMIN").map((c) => c.destinatario_id) },
    { perfil: "ADMIN_INTERNO" as const, ids: cobrados.filter((c) => c.destinatario_perfil !== "ADMIN").map((c) => c.destinatario_id) },
  ];
  await Promise.all(grupos.filter((g) => g.ids.length > 0).map((g) => dispararEventoNotificacao(EventoNotificacao.COBRANCA, {
    ...texto,
    url: rotaDaCobranca(g.perfil, primeiro.tarefa_id, primeiro.subtarefa_id),
    entidadeId: itemId,
    alvo: alvoDoItem(primeiro.tarefa_id, primeiro.subtarefa_id),
    usuarioIds: g.ids,
  })));
}

export async function cobrarResponsavelPorAviso(ctx: ContextoUsuario, avisoId: string): Promise<CobradoPelaFuncao[]> {
  return comContextoDeUsuario(ctx, (tx) => tx.$queryRaw<CobradoPelaFuncao[]>`SELECT * FROM cobrar_responsavel_por_aviso(${avisoId})`);
}
