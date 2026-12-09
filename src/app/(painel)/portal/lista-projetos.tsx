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
import { ItemDeAtualizacao, TabelaDeEtapas, TrilhaDoProjeto } from "./trilha-etapas";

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
 * Cartão com a lista de projetos. No Painel (protótipo cliente/01-painel) o cartão inteiro leva ao detalhe
 * (`/portal/[id]`), guardando a situação e a unidade para o "voltar", e mostra a última atualização. Na página Projetos
 * (`expansivel`, protótipo cliente/02-projetos) o cartão abre no lugar, com a tabela de etapas e as atualizações; o nome
 * do projeto continua levando ao detalhe. Sem JavaScript: o abrir e fechar é um `<details>`.
 */
export function ListaDeProjetos({ titulo, acao, projetos, responsaveis, filtro, unidadeId, base, expansivel = false }: {
  titulo: string;
  acao?: ReactNode;
  projetos: ProjetoDoPortal[];
  responsaveis: ReadonlyMap<string, string[]>;
  filtro: FiltroProjetosPortal;
  unidadeId?: string;
  /** Raiz das páginas do portal: `/portal` ou, no "Ver como o cliente" (Fase 5.5), a da visão. */
  base?: string;
  expansivel?: boolean;
}) {
  // A região leva o nome do título, para quem navega por regiões com leitor de tela.
  return (
    <div role="region" aria-label={titulo}>
      {/* Na página Projetos a lista não tem título, como no protótipo; a região continua com o nome para o leitor de tela. */}
      <Cartao titulo={expansivel ? undefined : titulo} acao={acao} semMargem>
        <ul>
          {projetos.map((projeto, indice) => {
            const nomes = responsaveis.get(projeto.id) ?? [];
            const detalhe = hrefPortalProjetos(filtro, unidadeId, projeto.id, base);
            return (
              <li key={projeto.id} className={`relative grid gap-3 border-t border-linha px-5 py-4 first:border-t-0 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-center md:gap-6 ${expansivel ? "" : "hover:bg-cabecalho"}`}>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold">
                    <Link href={detalhe} className={`break-words hover:text-azul-esc ${expansivel ? "" : "before:absolute before:inset-0 before:content-['']"}`}>{projeto.nome}</Link>
                  </h3>
                  {expansivel ? (
                    // Página Projetos, como no protótipo: só "Unidade · Responsável", sem código, status e última atualização.
                    <LinhaUnidadeResponsavel unidade={projeto.unidade?.nome} nomes={nomes} />
                  ) : (
                    <>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-cinza">
                        <span className="tabular-nums text-faint">{codigoProjeto(projeto.cliente.numeroIdentificacao, projeto.numeroLocal)}</span>
                        <StatusPonto status={projeto.status}>{status[projeto.status] ?? projeto.status}</StatusPonto>
                        {projeto.unidade && <span className="break-words">{projeto.unidade.nome}</span>}
                      </p>
                      {nomes.length > 0 && <p className="mt-1 break-words text-xs text-cinza">Responsável: {nomes.join(", ")}</p>}
                      <p className="mt-1 text-xs text-cinza">Última atualização: <span className="tabular-nums">{descreverAtualizacao(projeto.ultimaAtualizacao)}</span></p>
                    </>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="h-1.5 overflow-hidden rounded-full bg-linha" role="img" aria-label={projeto.conclusao.total ? `${projeto.conclusao.concluidas} de ${projeto.conclusao.total} tarefas concluídas` : "Sem tarefas ativas"}>
                    <span className="block h-full bg-verde" style={{ width: `${projeto.conclusao.percentual ?? 0}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs tabular-nums text-cinza">{projeto.conclusao.percentual === null ? "Sem tarefas ativas" : `${projeto.conclusao.percentual}% · ${projeto.conclusao.concluidas} de ${projeto.conclusao.total} tarefas`}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-end md:gap-1">
                  {expansivel ? (
                    <span className="text-[13px] tabular-nums text-cinza">{projeto.dataPrevistaConclusao ? `Prazo ${data(projeto.dataPrevistaConclusao)}` : "Sem previsão"}</span>
                  ) : (
                    <span className="text-[13px] tabular-nums text-ink">{data(projeto.dataPrevistaConclusao) ?? "Sem previsão"}</span>
                  )}
                  <IndicadorSemaforoProjeto prazo={projeto.dataPrevistaConclusao} status={projeto.status} />
                </div>
                {expansivel ? (
                  <div className="min-w-0 md:col-span-3">
                    <TrilhaDoProjeto trilha={projeto.trilha} avisarConcluidas={false} />
                    {/* Como no protótipo, o primeiro projeto da lista já vem aberto. */}
                    <DetalhesDoProjeto projeto={projeto} detalhe={detalhe} abertoAoCarregar={indice === 0} />
                  </div>
                ) : (
                  // Sem eventos de ponteiro: o cartão inteiro é o link para o detalhe, e a trilha (posicionada) não pode bloqueá-lo.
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
                )}
              </li>
            );
          })}
        </ul>
      </Cartao>
    </div>
  );
}

/** "Unidade Itapetininga · Responsável: André Vieira", como no protótipo. A unidade padrão já se chama "Unidade principal". */
function LinhaUnidadeResponsavel({ unidade, nomes }: { unidade?: string; nomes: string[] }) {
  const partes = [
    unidade ? (/^unidade\b/i.test(unidade) ? unidade : `Unidade ${unidade}`) : null,
    nomes.length > 0 ? `Responsável: ${nomes.join(", ")}` : null,
  ].filter(Boolean);
  if (partes.length === 0) return null;
  return <p className="mt-0.5 break-words text-[12.5px] text-cinza">{partes.join(" · ")}</p>;
}

/** Parte que abre e fecha no cartão da página Projetos: etapas (ou entregas) à esquerda e atualizações à direita. */
function DetalhesDoProjeto({ projeto, detalhe, abertoAoCarregar }: { projeto: ProjetoDoPortal; detalhe: string; abertoAoCarregar: boolean }) {
  const entregas = projeto.trilha.modo === "resumo";
  return (
    <details className="group mt-3.5" open={abertoAoCarregar}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-azul-esc md:min-h-0 [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">Ver etapas e atualizações</span>
        <span className="hidden group-open:inline">Ocultar detalhes</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-none stroke-current stroke-[2.4] transition-transform group-open:rotate-180"><path d="m6 9 6 6 6-6" strokeLinecap="round" /></svg>
      </summary>
      <div className="mt-3.5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section aria-label={entregas ? "Entregas" : "Etapas"} className="min-w-0">
          <h4 className="mb-2 text-[13px] font-semibold">{entregas ? "Entregas" : "Etapas"}</h4>
          <div className="overflow-hidden rounded-controle border border-linha">
            <TabelaDeEtapas trilha={projeto.trilha} compacta />
          </div>
        </section>
        <section aria-label="Atualizações da Múltiplus" className="min-w-0">
          <h4 className="mb-2 text-[13px] font-semibold">Atualizações da Múltiplus</h4>
          {projeto.atualizacoes.length === 0 ? (
            <p className="text-[13px] text-cinza">Nenhuma atualização ainda.</p>
          ) : (
            <ol className="grid gap-3">
              {projeto.atualizacoes.map((atualizacao, indice) => (
                <li key={`${atualizacao.tipo}-${atualizacao.em.getTime()}-${indice}`}><ItemDeAtualizacao atualizacao={atualizacao} /></li>
              ))}
            </ol>
          )}
          {projeto.maisAtualizacoes && (
            <Link href={detalhe} className="mt-3 inline-block text-[13px] font-medium text-azul-esc hover:underline">Ver todas as atualizações</Link>
          )}
        </section>
      </div>
    </details>
  );
}
