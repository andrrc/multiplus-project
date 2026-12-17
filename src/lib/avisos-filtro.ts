/**
 * Filtros da caixa de avisos (`/notificacoes` e `/minhas-notificacoes`): o seletor de tipo mostra só os avisos que o perfil
 * recebe na caixa, e a URL (`lidos=nao`, `tipo=<evento>`) é validada contra essas mesmas opções.
 */
import type { EventoNotificacao, Perfil } from "@prisma/client";
import { AVISOS, EVENTOS_NA_ORDEM, avisoValeParaPerfil } from "@/lib/avisos-por-perfil";
import type { ResultadoDaConclusao } from "@/lib/avisos-contexto";

export type OpcaoTipoAviso = {
  valor: EventoNotificacao | "CONCLUSAO_DEVOLVIDA" | "CONCLUSAO_CONFIRMADA";
  rotulo: string;
  evento: EventoNotificacao;
  resultado?: ResultadoDaConclusao;
};

/** Opções do seletor de tipo: os avisos do perfil que aparecem na caixa (sem os só de e-mail), na ordem da tabela. */
export function opcoesTipoAviso(perfil: Perfil): OpcaoTipoAviso[] {
  return EVENTOS_NA_ORDEM.filter((evento) => !AVISOS[evento].somenteEmail && avisoValeParaPerfil(evento, perfil))
    .flatMap((evento): OpcaoTipoAviso[] => {
      if (perfil === "ADMIN_EXTERNO" && evento === "CONCLUSAO_SOLICITADA") {
        return [
          { valor: evento, rotulo: "Resultados de conclusão", evento },
          { valor: "CONCLUSAO_DEVOLVIDA", rotulo: "Devoluções para correção", evento, resultado: "rejeitada" },
          { valor: "CONCLUSAO_CONFIRMADA", rotulo: "Conclusões confirmadas", evento, resultado: "confirmada" },
        ];
      }
      return [{ valor: evento, rotulo: AVISOS[evento].rotulo, evento }];
    });
}

/**
 * Aplica os filtros da URL. Tipo fora das opções do perfil, ou desconhecido, é ignorado em vez de esvaziar a lista; as
 * contagens dos botões usam sempre a lista inteira.
 */
export function filtrarAvisos<T extends { lida: boolean; evento: EventoNotificacao; resultado?: ResultadoDaConclusao | null }>(
  itens: T[], parametros: { lidos?: string | string[]; tipo?: string | string[] }, opcoes: OpcaoTipoAviso[],
) {
  const apenasNaoLidos = parametros.lidos === "nao";
  const opcao = opcoes.find((opcao) => opcao.valor === parametros.tipo);
  const visiveis = itens.filter((item) => (!apenasNaoLidos || !item.lida)
    && (!opcao || (item.evento === opcao.evento && (!opcao.resultado || item.resultado === opcao.resultado))));
  return { visiveis, apenasNaoLidos, tipo: opcao?.valor ?? "", filtrado: apenasNaoLidos || Boolean(opcao) };
}
