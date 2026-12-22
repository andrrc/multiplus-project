/**
 * Lista de avisos agrupada por período (protótipo 10-avisos). É usada pela caixa de avisos da
 * Administradora (`/notificacoes`) e pela dos colaboradores (`/minhas-notificacoes`), que
 * mostram os mesmos avisos próprios do usuário.
 */
import type { ReactNode } from "react";
import type { EventoNotificacao } from "@prisma/client";
import { formatarDataHoraBrasilia } from "@/lib/datas";
import { agruparAvisos, quandoDoAviso } from "@/lib/avisos-agrupamento";
import { JANELA_DOS_AVISOS_DIAS, mensagemSemMotivo, type ResultadoDaConclusao, type RotuloDoBotaoDoAviso } from "@/lib/avisos-contexto";
import { AVISOS, EVENTOS_NA_ORDEM } from "@/lib/avisos-por-perfil";
import { rotaParaAbrirAviso } from "@/lib/notificacoes-rotas";
import { botaoDiscretoPequeno, botaoSecundarioPequeno } from "@/ui/botoes";
import type { TipoItemCobravel } from "@/lib/cobranca-regras";
import { BotaoCobrar } from "../cobranca/botao-cobrar";
import { marcarNotificacaoLidaAction, marcarNotificacaoNaoLidaAction } from "./actions";

/** Rótulo de cada tipo de aviso, da lista única de `src/lib/avisos-por-perfil.ts` (Fase 6.3), na ordem da tabela. */
export const ROTULO_EVENTO = Object.fromEntries(EVENTOS_NA_ORDEM.map((evento) => [evento, AVISOS[evento].rotulo])) as Record<EventoNotificacao, string>;

export type ItemAviso = {
  id: string;
  evento: EventoNotificacao;
  titulo: string;
  mensagem: string;
  url: string | null;
  lida: boolean;
  criadaEm: Date;
  /** "Cliente · Projeto", lido na hora sob o RLS de quem abre a caixa; ausente quando nada pôde ser lido. */
  contexto?: string | null;
  /** Trecho do comentário (administração e interno), lido na hora; nunca gravado no aviso. */
  trecho?: string | null;
  /** Rótulo do botão que abre o registro ("Abrir registro", "Ver comprovantes", "Conferir" ou, para o externo, "Abrir"). */
  rotuloAcao?: RotuloDoBotaoDoAviso;
  /** Resposta ao pedido de conclusão (ícone verde ou vermelho) e, na rejeição, o motivo lido do pedido. */
  resultado?: ResultadoDaConclusao | null;
  motivo?: string | null;
  /** Só na escalada de item atrasado, para a administração, com o item aberto (Fase 6.1). */
  cobrar?: { tarefaId: string; tipo: TipoItemCobravel; itemId: string; avisoId?: string } | null;
};

const SVG = (children: ReactNode) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);

/** Ícone e cores de cada tipo de aviso: a cor só carrega significado (atenção, conclusão, comentário). */
const ESTILO_EVENTO: Record<Exclude<EventoNotificacao, "RESUMO_MENSAL">, { icone: ReactNode; cores: string }> = {
  CONCLUSAO_SOLICITADA: { icone: SVG(<><path d="M9 11l3 3 8-8" /><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></>), cores: "bg-ambar-cl text-ambar" },
  PRAZO_PROXIMO: { icone: SVG(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>), cores: "bg-ambar-cl text-ambar" },
  ATRIBUICAO_RECEBIDA: { icone: SVG(<><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0" /><path d="M19 8v6M16 11h6" /></>), cores: "bg-azul-cl text-azul-esc" },
  NOVO_COMENTARIO: { icone: SVG(<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12Z" />), cores: "bg-papel text-cinza" },
  TAREFA_CONCLUIDA: { icone: SVG(<path d="m5 12 5 5 9-10" />), cores: "bg-verde-cl text-verde-esc" },
  PEDIDO_PRAZO_RECEBIDO: { icone: SVG(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>), cores: "bg-ambar-cl text-ambar" },
  PEDIDO_PRAZO_RESPONDIDO: { icone: SVG(<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12Z" />), cores: "bg-azul-cl text-azul-esc" },
  MENSAGEM_ITEM: { icone: SVG(<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12Z" />), cores: "bg-azul-cl text-azul-esc" },
  TAREFA_CANCELADA: { icone: SVG(<><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></>), cores: "bg-ambar-cl text-ambar" },
  COBRANCA: { icone: SVG(<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></>), cores: "bg-ambar-cl text-ambar" },
  PROJETO_CONCLUIDO: { icone: SVG(<path d="m5 12 5 5 9-10" />), cores: "bg-verde-cl text-verde-esc" },
  PRAZO_VENCIDO: { icone: SVG(<><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></>), cores: "bg-critico-cl text-critico" },
  ATRASO_NA_EQUIPE: { icone: SVG(<><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5h.01" /></>), cores: "bg-critico-cl text-critico" },
};

/** A resposta ao pedido de conclusão tem cor própria: confirmada em verde, não confirmada em vermelho (protótipo 08-avisos). */
const ESTILO_RESULTADO: Record<ResultadoDaConclusao, { icone: ReactNode; cores: string }> = {
  confirmada: { icone: SVG(<path d="m5 12 5 5 9-10" />), cores: "bg-verde-cl text-verde-esc" },
  rejeitada: { icone: SVG(<><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></>), cores: "bg-critico-cl text-critico" },
};

/** Nota do arquivamento: a caixa mostra só os últimos 90 dias, e nada é apagado (RF-039). */
function NotaDoArquivamento() {
  return <p className="mt-3 text-xs text-faint">Avisos com mais de {JANELA_DOS_AVISOS_DIAS} dias deixam de aparecer aqui e continuam no histórico de cada registro.</p>;
}

export function ListaAvisos({ itens, filtrado, externo = false }: { itens: ItemAviso[]; filtrado: boolean; externo?: boolean }) {
  if (itens.length === 0) {
    return (
      <>
        <div className="rounded-cartao border border-linha bg-branco px-5 py-12 text-center text-cinza">
          <b className="mb-1 block font-semibold text-ink">{filtrado ? "Tudo em dia" : "Nenhum aviso por enquanto"}</b>
          {filtrado ? "Nenhum aviso com esses filtros." : "Quando houver um prazo, comentário ou atribuição, o aviso aparecerá aqui."}
        </div>
        <NotaDoArquivamento />
      </>
    );
  }

  const colunasDesktop = externo
    ? "min-[901px]:grid-cols-[36px_minmax(0,1fr)_auto] min-[901px]:items-start"
    : "sm:grid-cols-[36px_minmax(0,1fr)_auto] sm:items-start";
  const colunaAcoes = externo
    ? "col-start-2 min-[901px]:col-start-3 min-[901px]:justify-end"
    : "col-span-full sm:col-span-1 sm:col-start-3 sm:justify-end";

  return (
    <>
    <div className="overflow-hidden rounded-cartao border border-linha bg-branco">
      {agruparAvisos(itens).map(({ periodo, itens: doPeriodo }) => (
        <section key={periodo} aria-label={periodo}>
          <h2 className="border-t border-linha bg-cabecalho px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.04em] text-faint first:border-t-0">{periodo}</h2>
          <ul>
            {doPeriodo.map((item) => {
              const estilo = item.resultado ? ESTILO_RESULTADO[item.resultado] : ESTILO_EVENTO[item.evento === "RESUMO_MENSAL" ? "PROJETO_CONCLUIDO" : item.evento];
              const destino = item.url ? rotaParaAbrirAviso(item.id) : null;
              const classeTitulo = `break-words ${item.lida ? "font-medium text-cinza" : "font-semibold text-ink"}`;
              return (
                <li key={item.id} className={`relative grid grid-cols-[36px_minmax(0,1fr)] gap-x-3.5 gap-y-2 border-t border-linha px-5 py-3.5 first:border-t-0 ${colunasDesktop} ${item.lida ? "" : "bg-azul-cl/40"}`}>
                  {!item.lida && <span role="img" aria-label="Não lido" className="absolute left-2 top-7 size-[7px] rounded-full bg-azul" />}
                  <span aria-hidden="true" className={`flex size-9 items-center justify-center rounded-cartao ${estilo.cores}`}>{estilo.icone}</span>
                  <div className="min-w-0">
                    {!externo && <p className={`break-words text-[13px] ${item.lida ? "text-cinza" : "font-semibold text-ink"}`}>{ROTULO_EVENTO[item.evento]}</p>}
                    {externo && destino
                      ? <a href={destino} className={`block ${classeTitulo} hover:underline`}>{item.titulo}</a>
                      : <p className={externo ? classeTitulo : `mt-0.5 break-words font-medium ${item.lida ? "text-cinza" : "text-ink"}`}>{item.titulo}</p>}
                    <p className="mt-0.5 break-words text-sm text-cinza">{mensagemSemMotivo(item.mensagem, item.motivo)}</p>
                    {item.motivo && <blockquote className="mt-1.5 break-words border-l-[3px] border-linha-forte pl-2.5 text-sm text-cinza">“{item.motivo}”</blockquote>}
                    {item.trecho && <p className="mt-1.5 break-words rounded-cartao bg-papel px-3 py-2 text-sm text-cinza">“{item.trecho}”</p>}
                    {/* Contexto e hora curta na mesma linha, como no protótipo; a data completa fica no título da hora. */}
                    <p className="mt-1 break-words text-xs text-faint">
                      {item.contexto && <><span>{item.contexto}</span> · </>}
                      <time dateTime={item.criadaEm.toISOString()} title={formatarDataHoraBrasilia(item.criadaEm)} className="tabular-nums">{quandoDoAviso(item.criadaEm)}</time>
                    </p>
                  </div>
                  <div className={`flex flex-wrap items-center gap-1.5 ${colunaAcoes}`}>
                    {/* Abrir passa pela rota que marca o aviso como lido e segue para o registro. Link comum: a rota responde com redirecionamento. */}
                    {destino && <a href={destino} className={botaoSecundarioPequeno}>{item.rotuloAcao ?? "Abrir registro"}</a>}
                    {item.cobrar && <BotaoCobrar pequeno {...item.cobrar} />}
                    <form action={(item.lida ? marcarNotificacaoNaoLidaAction : marcarNotificacaoLidaAction).bind(null, item.id)}>
                      <button className={botaoDiscretoPequeno}>{item.lida ? "Marcar como não lido" : "Marcar como lido"}</button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
    <NotaDoArquivamento />
    </>
  );
}
