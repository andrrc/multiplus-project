/**
 * Filtros da caixa de avisos (`/notificacoes` e `/minhas-notificacoes`): o seletor de tipo mostra só os avisos que o perfil
 * recebe na caixa, e a URL (`lidos=nao`, `tipo=<evento>`) é validada contra essas mesmas opções.
 */
import type { EventoNotificacao, Perfil } from "@prisma/client";
import { AVISOS, EVENTOS_NA_ORDEM, avisoValeParaPerfil } from "@/lib/avisos-por-perfil";

export type OpcaoTipoAviso = { valor: EventoNotificacao; rotulo: string };

/** Opções do seletor de tipo: os avisos do perfil que aparecem na caixa (sem os só de e-mail), na ordem da tabela. */
export function opcoesTipoAviso(perfil: Perfil): OpcaoTipoAviso[] {
  return EVENTOS_NA_ORDEM.filter((evento) => !AVISOS[evento].somenteEmail && avisoValeParaPerfil(evento, perfil))
    .map((valor) => ({ valor, rotulo: AVISOS[valor].rotulo }));
}

/**
 * Aplica os filtros da URL. Tipo fora das opções do perfil, ou desconhecido, é ignorado em vez de esvaziar a lista; as
 * contagens dos botões usam sempre a lista inteira.
 */
export function filtrarAvisos<T extends { lida: boolean; evento: EventoNotificacao }>(
  itens: T[], parametros: { lidos?: string | string[]; tipo?: string | string[] }, opcoes: OpcaoTipoAviso[],
) {
  const apenasNaoLidos = parametros.lidos === "nao";
  const tipo = opcoes.find((opcao) => opcao.valor === parametros.tipo)?.valor ?? "";
  const visiveis = itens.filter((item) => (!apenasNaoLidos || !item.lida) && (!tipo || item.evento === tipo));
  return { visiveis, apenasNaoLidos, tipo, filtrado: apenasNaoLidos || tipo !== "" };
}
