import { EventoNotificacao } from "@prisma/client";
import { dispararEventoNotificacao, listarAdministradoresAtivos, listarInternosAtribuidosAoProjeto } from "@/lib/notificacoes";
import { alvoDoItem } from "@/lib/avisos-contexto";
import { dadosDoItemDaMensagem, type MensagemComItem } from "@/lib/mensagens-item";
import { rotaDaConversa, textoDoAvisoDeMensagem } from "@/lib/mensagens-item-regras";

/**
 * Avisa a outra ponta da conversa, por e-mail e no sistema, **sem o texto da mensagem**: o aviso leva o item e o link, e a
 * mensagem fica no sistema. Do externo para a equipe (administração e internos atribuídos ao projeto, menos o autor) e
 * da equipe para o externo dono da conversa. A chave de envio é por mensagem e por destinatário, então reenviar não duplica.
 */
export async function avisarMensagem(autorId: string, mensagem: MensagemComItem): Promise<void> {
  const item = dadosDoItemDaMensagem(mensagem);
  const doExterno = mensagem.autorId === mensagem.externoId;
  const base = {
    ...textoDoAvisoDeMensagem(item.titulo, doExterno),
    entidadeId: mensagem.id,
    alvo: alvoDoItem(item.tarefaId, item.subtarefaId),
    dedupeKey: `mensagem-item:${mensagem.id}`,
  };
  if (!doExterno) {
    await dispararEventoNotificacao(EventoNotificacao.MENSAGEM_ITEM, {
      ...base, url: rotaDaConversa("ADMIN_EXTERNO", item.tarefaId, item.subtarefaId), usuarioIds: [mensagem.externoId],
    });
    return;
  }
  const [administradores, internos] = await Promise.all([
    listarAdministradoresAtivos(), listarInternosAtribuidosAoProjeto(item.projetoId),
  ]);
  await Promise.all([
    dispararEventoNotificacao(EventoNotificacao.MENSAGEM_ITEM, {
      ...base, url: rotaDaConversa("ADMIN", item.tarefaId, item.subtarefaId), usuarioIds: administradores.filter((id) => id !== autorId),
    }),
    dispararEventoNotificacao(EventoNotificacao.MENSAGEM_ITEM, {
      ...base, url: rotaDaConversa("ADMIN_INTERNO", item.tarefaId, item.subtarefaId), usuarioIds: internos.filter((id) => id !== autorId),
    }),
  ]);
}
