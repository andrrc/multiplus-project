/**
 * Painel do cliente (protótipo cliente/01-painel), em `/portal`. Mostra só o que o portal já entrega ao cliente:
 * os projetos próprios com status, progresso, prazo e última atualização. Os dados vêm de `carregarPainelPortal`,
 * que aplica o limite de dados do portal no servidor e no banco; esta página não amplia nada.
 * O cartão "Documentos" (Fase 5.2) leva à pasta da empresa no Google Drive, quando cadastrada.
 * Cada projeto mostra a trilha de etapas e a última atualização (Fase 5.3).
 * Fase 5.3b-1: situação geral, "Precisa de vocês", responsável da Múltiplus no projeto, linha do tempo e consultores,
 * lidos pelas funções `obrigacoes_portal` e `consultores_portal` (docs/analises/fase5-3b-painel-do-cliente.md).
 */
import { formatarDataHoraBrasilia } from "@/lib/datas";
import Link from "next/link";
import { auth } from "@/server/auth";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { carregarPainelPortal } from "@/lib/portal-cliente";
import { buscarPastaDriveDoCliente } from "@/lib/pasta-drive";
import { contarProjetosPorFiltro, hrefPortalProjetos, interpretarFiltroProjetosPortal, projetoNoFiltroPortal, ROTULOS_FILTRO_PROJETOS_PORTAL } from "@/lib/portal-filtro-projetos";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { codigoProjeto } from "@/lib/identificadores-hierarquicos";
import { Cartao } from "@/ui/cartao";
import { Campo, inputClass } from "@/ui/campo";
import { botaoSecundario } from "@/ui/botoes";
import { StatusPonto, Vazio } from "@/ui/lista";
import { ItemDeAtualizacao, TrilhaDoProjeto } from "./trilha-etapas";
import { LinhaDoTempo, PrecisaDeVoces, SeusConsultores, SituacaoGeralDoPainel } from "./blocos-painel";

const data = (valor: Date | null) => valor ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(valor) : null;
const atualizacao = (valor: Date | null) => valor ? formatarDataHoraBrasilia(valor) : "Sem movimentação";
const status: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };

export default async function PortalPage({ searchParams }: {
  searchParams: Promise<{ situacao?: string | string[]; unidade?: string | string[] }>;
}) {
  const [ctx, parametros, sessao] = await Promise.all([exigirAcessoARota("/portal"), searchParams, auth()]);
  const [{ projetos, unidades, unidadeId, unidadeIndisponivel, blocos }, pastaDrive] = await Promise.all([
    carregarPainelPortal(ctx, parametros.unidade),
    buscarPastaDriveDoCliente(ctx),
  ]);
  const filtro = interpretarFiltroProjetosPortal(parametros.situacao);
  const primeiroNome = (sessao?.user?.name ?? "").trim().split(/\s+/)[0] || "cliente";

  // O resumo considera a unidade selecionada. A situação só filtra a lista.
  const contagemFiltro = contarProjetosPorFiltro(projetos);
  const projetosDaLista = projetos.filter((p) => projetoNoFiltroPortal(p.status, filtro));
  const ultima = projetos[0]?.ultimaAtualizacao ?? null;
  // Com todas as unidades e mais de uma cadastrada, cada linha diz de qual unidade é.
  const mostrarUnidade = !unidadeId && unidades.length > 1;
  const hrefRelatorio = (secao: string) => {
    const busca = new URLSearchParams({ montado: "1", secao });
    if (unidadeId) busca.set("unidade", unidadeId);
    return `/portal/relatorios?${busca}`;
  };

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl">Olá, {primeiroNome}</h1>
          <p className="mt-1 text-sm text-cinza">Acompanhamento dos seus projetos{ultima ? ` · atualizado em ${atualizacao(ultima)}` : ""}.</p>
        </div>
        <Link href={unidadeId ? `/portal/relatorios?unidade=${encodeURIComponent(unidadeId)}` : "/portal/relatorios"} className={`${botaoSecundario} max-sm:w-full`}>
          Gerar relatório
        </Link>
      </div>

      {unidades.length > 0 && (
        <form action="/portal" aria-label="Filtrar por unidade" className="mb-6 flex flex-wrap items-end gap-2">
          {filtro !== "andamento" && <input type="hidden" name="situacao" value={filtro} />}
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
      )}

      {unidadeIndisponivel ? (
        <div>
          <Vazio titulo="Unidade indisponível." descricao="Selecione uma unidade disponível para continuar." />
          <Link href={hrefPortalProjetos(filtro)} className="mt-3 inline-block text-sm text-azul-esc underline">Ver todas as unidades</Link>
        </div>
      ) : projetos.length === 0 ? (
        <Vazio titulo={unidadeId ? "Nenhum projeto nesta unidade." : "Nenhum projeto cadastrado ainda."} descricao="Quando houver projetos, o andamento aparece aqui." />
      ) : (
        <>
          {blocos && <SituacaoGeralDoPainel situacao={blocos.situacao} />}
          {blocos && <PrecisaDeVoces pendencias={blocos.pendencias} mostrarUnidade={mostrarUnidade} />}

          <div role="group" aria-label="Situação dos projetos" className="mb-3 inline-flex overflow-hidden rounded-controle border border-linha-forte bg-branco max-md:flex max-md:w-full">
            {ROTULOS_FILTRO_PROJETOS_PORTAL.map(([valor, rotulo]) => (
              <Link
                key={valor}
                href={hrefPortalProjetos(valor, unidadeId)}
                aria-current={filtro === valor ? "true" : undefined}
                className="flex h-11 items-center justify-center whitespace-nowrap border-l border-linha px-3 font-[family-name:var(--font-interface)] text-[13px] font-medium text-cinza first:border-l-0 hover:bg-papel hover:text-ink aria-[current=true]:bg-selecionado aria-[current=true]:font-semibold aria-[current=true]:text-ink max-md:flex-1 md:h-9"
              >
                {rotulo}
                <span className="ml-1 font-medium tabular-nums text-faint">{contagemFiltro[valor]}</span>
              </Link>
            ))}
          </div>

          {projetosDaLista.length === 0 ? (
            <Vazio
              titulo="Nenhum projeto nesta seleção."
              descricao={filtro === "todos" ? "Quando houver projetos, o andamento aparece aqui." : "Use “Todos” para ver os demais projetos."}
            />
          ) : (
          <Cartao titulo="Projetos" semMargem>
            <ul>
              {projetosDaLista.map((projeto) => (
                <li key={projeto.id} className="relative grid gap-3 border-t border-linha px-5 py-4 first:border-t-0 hover:bg-cabecalho md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-center md:gap-6">
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold">
                      <Link href={hrefPortalProjetos(filtro, unidadeId, projeto.id)} className="break-words before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{projeto.nome}</Link>
                    </h2>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-cinza">
                      <span className="tabular-nums text-faint">{codigoProjeto(projeto.cliente.numeroIdentificacao, projeto.numeroLocal)}</span>
                      <StatusPonto status={projeto.status}>{status[projeto.status] ?? projeto.status}</StatusPonto>
                      {projeto.unidade && <span className="break-words">{projeto.unidade.nome}</span>}
                    </p>
                    {(blocos?.responsaveis.get(projeto.id) ?? []).length > 0 && (
                      <p className="mt-1 break-words text-xs text-cinza">Responsável: {blocos?.responsaveis.get(projeto.id)?.join(", ")}</p>
                    )}
                    <p className="mt-1 text-xs text-cinza">Última atualização: <span className="tabular-nums">{atualizacao(projeto.ultimaAtualizacao)}</span></p>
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
                  </div>
                </li>
              ))}
            </ul>
          </Cartao>
          )}

          {blocos && (
            <div className="mt-6">
              <LinhaDoTempo proximos={blocos.proximos} feitos={blocos.feitos} mostrarUnidade={mostrarUnidade} hrefRelatorio={hrefRelatorio} />
            </div>
          )}
        </>
      )}

      {blocos && (
        <div className="mt-6">
          <SeusConsultores consultores={blocos.consultores} />
        </div>
      )}

      <section aria-labelledby="documentos-titulo" className="mt-6 rounded-cartao border border-linha bg-branco px-5 py-4">
        <h2 id="documentos-titulo" className="text-base font-semibold">Documentos</h2>
        {pastaDrive ? (
          <>
            <p className="mt-1.5 text-[13px] text-cinza">Licenças, protocolos, relatórios e laudos entregues ficam na pasta da sua empresa no Google Drive.</p>
            <a href={pastaDrive} target="_blank" rel="noopener noreferrer" className={`${botaoSecundario} mt-3 max-sm:w-full`}>
              Abrir pasta no Google Drive <span aria-hidden="true">↗</span>
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          </>
        ) : (
          <p className="mt-1.5 text-[13px] text-cinza">A pasta de documentos da sua empresa ainda não foi cadastrada. Fale com a Múltiplus.</p>
        )}
      </section>
    </div>
  );
}
