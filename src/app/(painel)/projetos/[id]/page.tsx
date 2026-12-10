/**
 * Página da rota `src/app/(painel)/projetos/[id]/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 * O desenho segue o protótipo `telas-novas/sistema-gestao-multiplus/04-projeto` (09/12/2026); os textos e as abas vêm de `@/lib/projeto-detalhe-regras`.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarProjeto } from "@/lib/projetos-tarefas";
import { LinhaDoTempo } from "@/app/(painel)/linha-do-tempo";
import { listarQuemAcessaProjeto } from "@/lib/acesso-projeto";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";
import { formatarMoeda } from "@/lib/formatacao";
import { formatarDataHoraBrasilia, calcularDiasRestantes } from "@/lib/datas";
import { Etiqueta } from "@/ui/campo";
import { alterarStatusProjetoAction, alterarStatusTarefaAction, definirAtivoProjetoAction } from "../actions";
import { StatusInline, StatusCardInline } from "@/ui/status-inline";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import { codigoProjeto, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { botaoPrimarioPequeno, botaoSecundario } from "@/ui/botoes";
import { MenuAcoesProjeto } from "./menu-acoes-projeto";
import { DocumentosDoProjeto } from "./documentos-projeto";
import { Avatar, BlocoLateral, Cartao, CartaoLateral, CelulaResumo, COR_DO_AVATAR_POR_PERFIL, FaixaResumo, ListaChaveValor, NaoInformado, Trilha } from "@/ui/cartao";
import { CelulaPrazo } from "@/ui/lista";
import {
  contagemDasAbas, contagemDeSubtarefas, interpretarAbaDeTarefas, ROTULO_PERIODICIDADE, tarefasDaAba, textoDasAtrasadas, textoDoAlertaDeSubtarefas,
  type AbaDeTarefas,
  textoDasParcelas,
} from "@/lib/projeto-detalhe-regras";

const projetoStatus: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
const tarefaStatus: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento", VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada", PROTOCOLADO: "Protocolado", SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão", COM_EXIGENCIA_A_CUMPRIR: "Com exigência", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
const data = (v: Date | null) => v ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(v) : null;

type ItemComPrazo = { ativo: boolean; status: string; prazo: Date | null; emConferenciaDesde?: Date | null };
/** Item ainda em aberto: ativo e nem concluído nem cancelado. */
const emAberto = (item: ItemComPrazo) => item.ativo && item.status !== "CONCLUIDO" && item.status !== "CANCELADO";
const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;

const ABAS: Array<{ valor: AbaDeTarefas; rotulo: string }> = [
  { valor: "abertas", rotulo: "Abertas" },
  { valor: "concluidas", rotulo: "Concluídas" },
  { valor: "todas", rotulo: "Todas" },
];

const ICONE_INFO = "h-[13px] w-[13px] shrink-0 fill-none stroke-current stroke-2 text-faint";
const IconeSubtarefas = () => <svg aria-hidden="true" viewBox="0 0 24 24" className={ICONE_INFO} strokeLinecap="round"><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></svg>;
const IconeRepeticao = () => <svg aria-hidden="true" viewBox="0 0 24 24" className={ICONE_INFO} strokeLinecap="round" strokeLinejoin="round"><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></svg>;

export default async function ProjetoDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tarefas?: string; linha?: string; limite?: string }> }) {
  const ctx = await exigirAcessoARota("/projetos");
  const { id } = await params;
  const { tarefas: filtroTarefas, linha, limite } = await searchParams;
  const [projeto, limites, quemAcessa] = await Promise.all([buscarProjeto(ctx, id, true), buscarLimitesSemaforo(ctx), listarQuemAcessaProjeto(ctx, id)]);
  if (!projeto) notFound();

  const conclusao = calcularPercentualConclusao(projeto.tarefas);
  const rotuloStatus = projeto.ativo ? projetoStatus[projeto.status] ?? projeto.status : "Desativado";

  // Pendências: itens abertos já vencidos e tarefas que vencem dentro do limite do semáforo.
  const tarefasAbertas = projeto.tarefas.filter(emAberto);
  const subtarefasAbertas = tarefasAbertas.flatMap((t) => t.subtarefas.filter(emAberto));
  // Item em conferência (pedido pendente com comprovante) não conta atraso nem vencimento: o prazo dele está parado.
  const diasDe = (item: ItemComPrazo) => (item.prazo && !item.emConferenciaDesde ? calcularDiasRestantes(item.prazo) : null);
  const atrasado = (item: ItemComPrazo) => emAberto(item) && (diasDe(item) ?? 0) < 0;
  const tarefasAtrasadas = tarefasAbertas.filter(atrasado).length;
  const subtarefasAtrasadas = subtarefasAbertas.filter(atrasado).length;
  const textoAtrasadas = textoDasAtrasadas(tarefasAtrasadas, subtarefasAtrasadas);
  const tarefasProximas = tarefasAbertas.filter((t) => { const dias = diasDe(t); return dias !== null && dias >= 0 && dias <= limites.diasAmareloAte; }).length;

  // Abas do protótipo: Abertas (padrão), Concluídas (concluídas e canceladas) e Todas (inclui as desativadas).
  const aba = interpretarAbaDeTarefas(filtroTarefas);
  const contagem = contagemDasAbas(projeto.tarefas);
  const tarefasVisiveis = tarefasDaAba(projeto.tarefas, aba);
  const vazio = projeto.tarefas.length === 0
    ? { titulo: "Nenhuma tarefa aqui", texto: "Use “Nova tarefa” para começar." }
    : aba === "concluidas"
      ? { titulo: "Nenhuma tarefa concluída", texto: "As tarefas concluídas e canceladas aparecem aqui." }
      : { titulo: "Nenhuma tarefa em aberto", texto: "As concluídas ficam em “Concluídas”." };

  return (
    <div className="w-full max-w-[1280px]">
      <Trilha itens={[{ rotulo: "Projetos", href: "/projetos" }, { rotulo: projeto.cliente.razaoSocial, href: `/clientes/${projeto.clienteId}` }]} />

      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-[26px]">{projeto.nome}</h1>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-cinza">
            <span>Cliente <Link href={`/clientes/${projeto.clienteId}`} className="font-medium text-azul-esc hover:underline">{projeto.cliente.razaoSocial}</Link></span>
            {projeto.cliente.tipo === "PESSOA_JURIDICA" && (
              <span className="min-w-0 break-words">Unidade <Link href={`/clientes/${projeto.clienteId}#unidades`} className="font-medium text-ink hover:text-azul-esc hover:underline">{projeto.unidade?.nome ?? "pendente"}</Link></span>
            )}
            <span>Proposta <b className="font-medium tabular-nums text-ink">{projeto.numeroProposta ?? "não informada"}</b></span>
            <span className="tabular-nums">{codigoProjeto(projeto.cliente.numeroIdentificacao, projeto.numeroLocal)}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {projeto.ativo
            ? <StatusCardInline status={projeto.status} label={rotuloStatus} opcoes={Object.entries(projetoStatus).map(([valor, label]) => ({ valor, label }))} action={alterarStatusProjetoAction.bind(null, id)} />
            : <Etiqueta tom="apagado">Desativado</Etiqueta>}
          <Link href={`/projetos/${id}/editar`} className={botaoSecundario}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 fill-none stroke-current stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
            Editar
          </Link>
          {/* Exportar, duplicar e desativar ficam no menu "Mais ações", como no protótipo 04-projeto. */}
          {projeto.ativo ? (
            <MenuAcoesProjeto
              urlPdf={urlExportacaoPdf("/api/exportacao-pdf/projeto", { id })}
              urlDuplicar={`/projetos/${id}/duplicar`}
              desativar={{
                titulo: `Desativar o projeto "${projeto.nome}"?`,
                descricao: (
                  <>
                    <p>O projeto sai das listas e fica só para consulta:</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                      <li>as tarefas e subtarefas deixam de aparecer e de gerar avisos;</li>
                      <li>o histórico, os comentários e os documentos ficam guardados;</li>
                      <li>o projeto pode ser reativado a qualquer momento.</li>
                    </ul>
                  </>
                ),
                action: definirAtivoProjetoAction.bind(null, id, false),
              }}
            />
          ) : projeto.unidade && !projeto.unidade.ativo ? (
            <Link href={`/clientes/${projeto.clienteId}#unidades`} className={botaoSecundario}>Reativar unidade primeiro</Link>
          ) : (
            <form action={definirAtivoProjetoAction.bind(null, id, true)}>
              <button className={botaoSecundario}>Reativar</button>
            </form>
          )}
        </div>
      </div>

      <FaixaResumo rotulo="Resumo do projeto" colunas={4} proporcoes="1.1fr 1.4fr 1.2fr 1fr">
        <CelulaResumo rotulo="Prazo de conclusão" detalhe={projeto.dataInicio ? `Início em ${data(projeto.dataInicio)}` : undefined}>
          {projeto.dataPrevistaConclusao ? <span>{data(projeto.dataPrevistaConclusao)}</span> : <span className="text-faint">Sem previsão</span>}
          <IndicadorSemaforoProjeto prazo={projeto.dataPrevistaConclusao} status={projeto.status} ativo={projeto.ativo} limites={limites} />
        </CelulaResumo>
        <CelulaResumo rotulo="Progresso" detalhe={conclusao.total === 0 ? "Sem tarefas ativas" : undefined}>
          {conclusao.percentual === null ? <span className="text-faint">—</span> : <span>{conclusao.percentual}%</span>}
          {conclusao.total > 0 && <span className="text-[13px] font-normal text-cinza">{conclusao.concluidas} de {conclusao.total} tarefas concluídas</span>}
          {conclusao.percentual !== null && (
            <span aria-hidden="true" className="mt-1.5 block h-1.5 w-full basis-full overflow-hidden rounded-[3px] bg-linha"><span className="block h-full rounded-[3px] bg-azul-esc" style={{ width: `${conclusao.percentual}%` }} /></span>
          )}
        </CelulaResumo>
        <CelulaResumo rotulo="Pendências" detalhe={tarefasProximas > 0 ? `${plural(tarefasProximas, "tarefa vence", "tarefas vencem")} em até ${limites.diasAmareloAte} ${limites.diasAmareloAte === 1 ? "dia" : "dias"}` : "Nenhuma tarefa vence em breve"}>
          {textoAtrasadas
            ? <span className="text-critico">{textoAtrasadas}</span>
            : <span className="text-verde-esc">Nada atrasado</span>}
        </CelulaResumo>
        <CelulaResumo
          rotulo="Valor contratado"
          detalhe={projeto.valorContratado
            ? textoDasParcelas(Math.round(Number(projeto.valorContratado.valorContratado) * 100), projeto.valorContratado.quantidadeParcelas, formatarMoeda) ?? undefined
            : undefined}
        >
          {projeto.valorContratado ? <span>{formatarMoeda(projeto.valorContratado.valorContratado)}</span> : <NaoInformado />}
        </CelulaResumo>
      </FaixaResumo>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <Cartao
            titulo="Tarefas"
            semMargem
            acao={
              <div className="flex flex-wrap items-center gap-3 max-sm:w-full max-sm:justify-between">
                <div role="group" aria-label="Filtrar tarefas" className="flex gap-1">
                  {ABAS.map((opcao) => {
                    const ativa = opcao.valor === aba;
                    return (
                      <Link
                        key={opcao.valor}
                        href={opcao.valor === "abertas" ? `/projetos/${id}` : `/projetos/${id}?tarefas=${opcao.valor}`}
                        aria-current={ativa ? "true" : undefined}
                        className={`inline-flex min-h-11 items-center rounded-controle px-2.5 text-[13px] hover:bg-papel hover:text-ink md:min-h-8 ${ativa ? "bg-selecionado font-semibold text-ink" : "font-medium text-cinza"}`}
                      >
                        {opcao.rotulo}<span className="ml-1 font-medium tabular-nums text-faint">{contagem[opcao.valor]}</span>
                      </Link>
                    );
                  })}
                </div>
                <Link href={`/projetos/${id}/tarefas/nova`} className={botaoPrimarioPequeno}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px] shrink-0 fill-none stroke-current stroke-2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                  Nova tarefa
                </Link>
              </div>
            }
          >
            {tarefasVisiveis.length === 0 ? (
              <div className="px-5 py-9 text-center text-sm text-cinza">
                <p className="mb-1 font-semibold text-ink">{vazio.titulo}</p>
                <p>{vazio.texto}</p>
              </div>
            ) : (
              <ul>
                {tarefasVisiveis.map((t) => {
                  const pendentes = t.subtarefas.filter((s) => s.ativo && s.status !== "CANCELADO" && !s.atribuidoAId && !s.atribuidoAUsuarioId);
                  const subtarefas = contagemDeSubtarefas(t.subtarefas);
                  const alerta = textoDoAlertaDeSubtarefas(t.subtarefas.filter(atrasado).length);
                  return (
                    // A linha inteira abre a tarefa (link esticado no nome); o status e o aviso de atribuição ficam por cima e continuam clicáveis.
                    <li key={t.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 border-t border-linha px-5 py-[13px] first:border-t-0 hover:bg-cabecalho xl:grid-cols-[minmax(0,1fr)_132px_144px_96px] xl:items-center xl:gap-3">
                      <div className="min-w-0">
                        <Link href={`/tarefas/${t.id}`} className="block break-words font-medium text-ink after:absolute after:inset-0 hover:text-azul-esc xl:truncate" title={t.nome}>{t.nome}</Link>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px] text-cinza">
                          {subtarefas.total > 0 && <span className="inline-flex items-center gap-[5px] tabular-nums"><IconeSubtarefas />{subtarefas.concluidas}/{subtarefas.total} subtarefas</span>}
                          {t.periodicidade && <span className="inline-flex items-center gap-[5px]"><IconeRepeticao />{ROTULO_PERIODICIDADE[t.periodicidade]}</span>}
                          {alerta && <span className="text-critico">{alerta}</span>}
                          {pendentes.length > 0 && (
                            <Link href={`/tarefas/${t.id}?subtarefa=${pendentes[0].id}#subtarefa-${pendentes[0].id}`} className="relative z-10 font-medium text-ambar underline underline-offset-2">
                              {plural(pendentes.length, "subtarefa aguarda", "subtarefas aguardam")} atribuição
                            </Link>
                          )}
                          <span className="tabular-nums text-faint">{codigoTarefa(projeto.cliente.numeroIdentificacao, projeto.numeroLocal, t.numeroLocal)}</span>
                        </p>
                      </div>
                      <div className="col-start-1 min-w-0 text-[13px] leading-[1.35] xl:col-start-auto">
                        {t.responsavel
                          ? <><span className="block truncate text-ink" title={t.responsavel.nome}>{t.responsavel.nome}</span>{t.papelDoResponsavel && <span className="block text-xs text-cinza">{t.papelDoResponsavel}</span>}</>
                          : <span className="text-ambar">Sem responsável</span>}
                      </div>
                      <div className="relative z-10 col-start-1 justify-self-start whitespace-nowrap xl:col-start-auto">
                        {t.ativo
                          ? <StatusInline status={t.status} label={tarefaStatus[t.status]} opcoes={Object.entries(tarefaStatus).map(([valor, label]) => ({ valor, label }))} action={alterarStatusTarefaAction.bind(null, t.id)} alinhar="esquerda" />
                          : <Etiqueta tom="apagado">Desativada</Etiqueta>}
                      </div>
                      <div className="col-start-2 row-start-1 justify-self-end xl:col-start-auto xl:row-start-auto xl:justify-self-start">
                        <CelulaPrazo prazo={t.prazo} status={t.status} ativo={t.ativo} limites={limites} emConferenciaDesde={t.emConferenciaDesde} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Cartao>

          <LinhaDoTempo alvo={{ projetoId: projeto.id }} nivel="projeto" entidadeId={projeto.id} criadoEm={projeto.criadoEm} caminho={`/projetos/${projeto.id}`} parametros={{ tarefas: filtroTarefas, linha, limite }} />
        </div>

        <CartaoLateral>
          {projeto.descricao && (
            <BlocoLateral titulo="Descrição">
              <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[1.55] text-ink">{projeto.descricao}</p>
            </BlocoLateral>
          )}

          <DocumentosDoProjeto documentos={projeto.documentos} clienteId={projeto.clienteId} projetoId={projeto.id} />

          <BlocoLateral titulo="Quem acessa este projeto">
            {quemAcessa.length === 0 ? (
              <p className="text-[13px] text-cinza">Ninguém tem acesso a este projeto.</p>
            ) : (
              <ul className="grid gap-2.5">
                {quemAcessa.map((pessoa) => (
                  <li key={pessoa.chave} className="flex min-w-0 items-center gap-2.5 text-[13.5px] leading-[1.3]">
                    <Avatar nome={pessoa.nome} tamanho={28} cor={COR_DO_AVATAR_POR_PERFIL[pessoa.perfil]} />
                    <div className="min-w-0">
                      <p className="break-words text-ink">{pessoa.nome}</p>
                      <p className="break-words text-xs text-cinza">{pessoa.descricao}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </BlocoLateral>

          <BlocoLateral titulo="Registro">
            <ListaChaveValor
              itens={[
                // Projetos anteriores ao registro da criação (10/12/2026) não têm autor: a linha some.
                ...(projeto.criadoPor ? [{ rotulo: "Criado por", valor: projeto.criadoPor }] : []),
                { rotulo: "Criado em", valor: data(projeto.criadoEm) },
                { rotulo: "Última alteração", valor: formatarDataHoraBrasilia(projeto.atualizadoEm) },
              ]}
            />
          </BlocoLateral>
        </CartaoLateral>
      </div>
    </div>
  );
}
