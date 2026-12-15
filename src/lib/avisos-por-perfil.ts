/**
 * Fase 6.3 (docs/analises/fase6-avisos-e-preferencias.md): a lista única de quais avisos existem para cada perfil. Antes ela
 * ficava espalhada em `listarDestinatarios`; agora o envio, a tabela de Configurações ("Não se aplica") e o quadro "Avisos que
 * você recebe" de Meu perfil leem daqui, para as três coisas não divergirem.
 *
 * A lista segue quem cada disparo do sistema de fato alcança (não os dados ilustrativos do protótipo). Ao criar um evento novo
 * ou mudar quem recebe um evento, atualize esta lista: um perfil fora dela não recebe o aviso, nem com a preferência ligada.
 */
import type { EventoNotificacao, Perfil } from "@prisma/client";

export const PERFIS_DE_AVISO = ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO", "CLIENTE"] as const satisfies readonly Perfil[];

export const NOME_DO_PERFIL_NOS_AVISOS: Record<Perfil, string> = {
  ADMIN: "Administração",
  ADMIN_INTERNO: "Colaborador interno",
  ADMIN_EXTERNO: "Colaborador externo",
  CLIENTE: "Cliente",
};

type DefinicaoDoAviso = { rotulo: string; descricao: string; perfis: readonly Perfil[]; somenteEmail?: boolean };

/** Na ordem em que a tabela e o quadro mostram. */
export const AVISOS: Record<EventoNotificacao, DefinicaoDoAviso> = {
  ATRIBUICAO_RECEBIDA: {
    rotulo: "Atribuição recebida",
    descricao: "Quando a pessoa recebe um projeto, uma tarefa ou uma subtarefa.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"],
  },
  PRAZO_PROXIMO: {
    rotulo: "Prazo próximo",
    descricao: "Primeiro aviso e lembrete da véspera, ao responsável.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"],
  },
  PRAZO_VENCIDO: {
    rotulo: "Prazo vencido",
    descricao: "Aviso de atraso ao responsável e escalada à administração.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"],
  },
  ATRASO_NA_EQUIPE: {
    rotulo: "Atraso na equipe",
    descricao: "Quando um item de outro responsável em um projeto atribuído passa do limite de atraso.",
    perfis: ["ADMIN_INTERNO"],
  },
  COBRANCA: {
    rotulo: "Cobrança",
    descricao: "Quando alguém cobra o responsável por um item.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"],
  },
  CONCLUSAO_SOLICITADA: {
    rotulo: "Solicitação de conclusão",
    descricao: "Pedido de conclusão para conferir e a resposta a quem pediu.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"],
  },
  PEDIDO_PRAZO_RECEBIDO: {
    rotulo: "Pedido de prazo recebido",
    descricao: "Quando o colaborador externo pede mais prazo ou informa um impedimento.",
    perfis: ["ADMIN", "ADMIN_INTERNO"],
  },
  PEDIDO_PRAZO_RESPONDIDO: {
    rotulo: "Pedido de prazo respondido",
    descricao: "Resposta ao pedido de prazo ou impedimento, para quem pediu.",
    perfis: ["ADMIN_EXTERNO"],
  },
  MENSAGEM_ITEM: {
    rotulo: "Mensagem no item",
    descricao: "Conversa do colaborador externo com a Múltiplus, sem o texto da mensagem.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"],
  },
  NOVO_COMENTARIO: {
    rotulo: "Novo comentário",
    descricao: "Comentários e menções em registros que a pessoa acessa.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "CLIENTE"],
  },
  TAREFA_CANCELADA: {
    rotulo: "Item cancelado",
    descricao: "Quando uma tarefa ou subtarefa é cancelada, com o motivo.",
    perfis: ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"],
  },
  TAREFA_CONCLUIDA: {
    rotulo: "Tarefa concluída",
    descricao: "Conclusão confirmada de uma tarefa.",
    perfis: ["ADMIN", "CLIENTE"],
  },
  PROJETO_CONCLUIDO: {
    rotulo: "Projeto concluído",
    descricao: "Quando o projeto muda para Concluído.",
    perfis: ["ADMIN", "CLIENTE"],
  },
  RESUMO_MENSAL: {
    rotulo: "Resumo mensal",
    descricao: "No 1º dia útil do mês. A administração pode receber uma cópia.",
    perfis: ["ADMIN", "CLIENTE"],
    somenteEmail: true,
  },
};

export const EVENTOS_NA_ORDEM = Object.keys(AVISOS) as EventoNotificacao[];

/** O aviso existe para o perfil? Fora da lista, o perfil não recebe o aviso por nenhum canal. */
export function avisoValeParaPerfil(evento: EventoNotificacao, perfil: Perfil): boolean {
  return AVISOS[evento]?.perfis.includes(perfil) ?? false;
}

/** Avisos do perfil, na ordem da tabela. */
export function avisosDoPerfil(perfil: Perfil): EventoNotificacao[] {
  return EVENTOS_NA_ORDEM.filter((evento) => avisoValeParaPerfil(evento, perfil));
}

/**
 * O cliente ainda não tem caixa de avisos no sistema (limitação L2 de notificações.md): o quadro de Meu perfil mostra só o
 * e-mail para ele, para não prometer um aviso que ele não teria onde ver.
 */
export function perfilTemCaixaDeAvisos(perfil: Perfil): boolean {
  return perfil !== "CLIENTE";
}

/** Nome do campo do formulário da tabela única: `email:<perfil>:<evento>` ou `inApp:<perfil>:<evento>`. */
export function campoDaPreferencia(canal: "email" | "inApp", perfil: Perfil, evento: EventoNotificacao): string {
  return `${canal}:${perfil}:${evento}`;
}
