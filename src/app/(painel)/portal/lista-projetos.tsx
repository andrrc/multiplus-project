/**
 * Lista de projetos do portal do cliente, comum ao Painel (só os em andamento) e à página Projetos (com os filtros),
 * e o seletor de unidade das duas páginas. Só apresentação: os dados chegam de `carregarPainelPortal` e
 * `carregarProjetosPortal`, já limitados ao cliente da sessão no servidor e no banco.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { formatarDataHoraBrasilia } from "@/lib/datas";
import { codigoProjeto } from "@/lib/identificadores-hierarquicos";
import { hrefPortalProjetos, type FiltroProjetosPortal } from "@/lib/portal-filtro-projetos";
import type { carregarProjetosPortal } from "@/lib/portal-cliente";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { Cartao } from "@/ui/cartao";
import { Campo, inputClass } from "@/ui/campo";
import { botaoSecundario } from "@/ui/botoes";
import { StatusPonto } from "@/ui/lista";
import { ItemDeAtualizacao, TrilhaDoProjeto } from "./trilha-etapas";

export type ProjetoDoPortal = Awaited<ReturnType<typeof carregarProjetosPortal>>["projetos"][number];

const data = (valor: Date | null) => valor ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(valor) : null;
export const descreverAtualizacao = (valor: Date | null) => valor ? formatarDataHoraBrasilia(valor) : "Sem movimentação";
const status: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };

/** Seletor de unidade por formulário GET, sem JavaScript. A situação da página Projetos segue junto. */
export function SeletorDeUnidade({ acao, unidades, unidadeId, situacao }: {
  acao: string;
  unidades: Array<{ id: string; nome: string }>;
  unidadeId?: string;
  situacao?: FiltroProjetosPortal;
}) {
  if (unidades.length === 0) return null;
  return (
    <form action={acao} aria-label="Filtrar por unidade" className="mb-6 flex flex-wrap items-end gap-2">
      {situacao && situacao !== "andamento" && <input type="hidden" name="situacao" value={situacao} />}
      <div className="w-full min-w-0 sm:max-w-xs">
        <Campo label="Unidade">
          <select key={unidadeId} name="unidade" defaultValue={unidadeId ?? ""} className={inputClass}>
            <option value="">Todas as unidades</option>
            {unidades.map((unidade) => <option key={unidade.id} value={unidade.id}>{unidade.nome}</option>)}
          </select>
        </Campo>
      </div>
      <button className={botaoSecundario}>Aplicar</button>
    </form>
  );
}

/**
 * Cartão com a lista de projetos. Cada linha leva ao detalhe (`/portal/[id]`), guardando a situação e a unidade para o
 * "voltar". O cartão inteiro é o link; a trilha e o texto "Ver etapas e atualizações" não recebem eventos de ponteiro.
 */
export function ListaDeProjetos({ titulo, acao, projetos, responsaveis, filtro, unidadeId, base }: {
  titulo: string;
  acao?: ReactNode;
  projetos: ProjetoDoPortal[];
  responsaveis: ReadonlyMap<string, string[]>;
  filtro: FiltroProjetosPortal;
  unidadeId?: string;
  /** Raiz das páginas do portal: `/portal` ou, no "Ver como o cliente" (Fase 5.5), a da visão. */
  base?: string;
}) {
  // A região leva o nome do título, para quem navega por regiões com leitor de tela.
  return (
    <div role="region" aria-label={titulo}>
      <Cartao titulo={titulo} acao={acao} semMargem>
        <ul>
          {projetos.map((projeto) => {
            const nomes = responsaveis.get(projeto.id) ?? [];
            return (
              <li key={projeto.id} className="relative grid gap-3 border-t border-linha px-5 py-4 first:border-t-0 hover:bg-cabecalho md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-center md:gap-6">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold">
                    <Link href={hrefPortalProjetos(filtro, unidadeId, projeto.id, base)} className="break-words before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{projeto.nome}</Link>
                  </h3>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-cinza">
                    <span className="tabular-nums text-faint">{codigoProjeto(projeto.cliente.numeroIdentificacao, projeto.numeroLocal)}</span>
                    <StatusPonto status={projeto.status}>{status[projeto.status] ?? projeto.status}</StatusPonto>
                    {projeto.unidade && <span className="break-words">{projeto.unidade.nome}</span>}
                  </p>
                  {nomes.length > 0 && <p className="mt-1 break-words text-xs text-cinza">Responsável: {nomes.join(", ")}</p>}
                  <p className="mt-1 text-xs text-cinza">Última atualização: <span className="tabular-nums">{descreverAtualizacao(projeto.ultimaAtualizacao)}</span></p>
                </div>
                <div className="min-w-0">
                  <div className="h-1.5 overflow-hidden rounded-full bg-linha" role="img" aria-label={projeto.conclusao.total ? `${projeto.conclusao.concluidas} de ${projeto.conclusao.total} tarefas concluídas` : "Sem tarefas ativas"}>
                    <span className="block h-full bg-verde" style={{ width: `${projeto.conclusao.percentual ?? 0}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs tabular-nums text-cinza">{projeto.conclusao.percentual === null ? "Sem tarefas ativas" : `${projeto.conclusao.percentual}% · ${projeto.conclusao.concluidas} de ${projeto.conclusao.total} tarefas`}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-end md:gap-1">
                  <span className="text-[13px] tabular-nums text-ink">{data(projeto.dataPrevistaConclusao) ?? "Sem previsão"}</span>
                  <IndicadorSemaforoProjeto prazo={projeto.dataPrevistaConclusao} status={projeto.status} />
                </div>
                {/* Sem eventos de ponteiro: o cartão inteiro é o link para o detalhe, e a trilha (posicionada) não pode bloqueá-lo. */}
                <div className="pointer-events-none min-w-0 md:col-span-3">
                  <TrilhaDoProjeto trilha={projeto.trilha} />
                  {projeto.ultimaNoticia && (
                    <div className="mt-3">
                      <p className="mb-1.5 text-xs font-semibold text-cinza">Última atualização da Múltiplus</p>
                      <ItemDeAtualizacao atualizacao={projeto.ultimaNoticia} compacto />
                    </div>
                  )}
                  {/* O link acessível é o nome do projeto; este texto só indica o destino a quem vê a tela. */}
                  <p aria-hidden="true" className="mt-3 text-[13px] font-medium text-azul-esc">Ver etapas e atualizações →</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Cartao>
    </div>
  );
}
