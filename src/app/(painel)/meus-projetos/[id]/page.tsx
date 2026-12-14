import Link from "next/link";
import { DocumentosDoProjeto } from "../../projetos/[id]/documentos-projeto";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarProjetoAtribuido, listarConferenciasDoInterno } from "@/lib/projetos-tarefas";
import { ABAS_DE_TAREFAS, contagemDasAbas, contagemDeSubtarefas, detalheDasPendencias, interpretarAbaDeTarefas, ROTULO_PERIODICIDADE, tarefasDaAba, textoDoAlertaDeSubtarefas } from "@/lib/projeto-detalhe-regras";
import { papelNaEquipe } from "@/lib/itens-da-equipe";
import { descreverAcessoAoProjeto, listarAcessosDoProjetoParaInterno } from "@/lib/acessos-projeto-interno";
import { LinhaDoTempo } from "@/app/(painel)/linha-do-tempo";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import { calcularDiasRestantes, formatarDataHoraBrasilia } from "@/lib/datas";
import { codigoProjeto, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { Avatar, BlocoLateral, Cartao, CartaoLateral, CelulaResumo, COR_DO_AVATAR_POR_PERFIL, FaixaResumo, ListaChaveValor, Trilha } from "@/ui/cartao";
import { CelulaPrazo, StatusPonto } from "@/ui/lista";
import { botaoPrimarioPequeno, botaoSecundario } from "@/ui/botoes";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";

const status: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
const taskStatus: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento", VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada", PROTOCOLADO: "Protocolado", SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão", COM_EXIGENCIA_A_CUMPRIR: "Com exigência", CONCLUIDO: "Concluída", CANCELADO: "Cancelada" };
const data = (v: Date | null) => v ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(v) : null;

export default async function MeuProjetoDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tarefas?: string; linha?: string; limite?: string }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const { id } = await params;
  const { tarefas: filtro, linha, limite } = await searchParams;
  const [p, limites, conferencias, acessos] = await Promise.all([
    buscarProjetoAtribuido(ctx, id), buscarLimitesSemaforo(ctx), listarConferenciasDoInterno(ctx, id), listarAcessosDoProjetoParaInterno(ctx, id),
  ]);
  if (!p) notFound();

  const documentos = [...p.documentos, ...p.cliente.documentos];
  const aba = interpretarAbaDeTarefas(filtro);
  const contagem = contagemDasAbas(p.tarefas);
  const visiveis = tarefasDaAba(p.tarefas, aba);
  const clienteHref = `/meus-clientes/${p.clienteId}`;
  const conclusao = calcularPercentualConclusao(p.tarefas);

  return <div className="w-full max-w-[1280px]">
    <Trilha itens={[{ rotulo: "Meus projetos", href: "/meus-projetos" }, { rotulo: p.cliente.razaoSocial, href: clienteHref }]} />

    <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <h1 className="break-words text-[26px]">{p.nome}</h1>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-cinza">
          <span>Cliente <Link href={clienteHref} className="font-medium text-azul-esc hover:underline">{p.cliente.razaoSocial}</Link></span>
          <span className="tabular-nums">{codigoProjeto(p.cliente.numeroIdentificacao, p.numeroLocal)}</span>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <StatusPonto status={p.status}>{status[p.status] ?? p.status}</StatusPonto>
        {/* Só o resumo e as tarefas do projeto: o colaborador não exporta valor nem proposta. */}
        <Link href={urlExportacaoPdf("/api/exportacao-pdf/meu-projeto", { id })} className={botaoSecundario} title="Exporta o resumo do projeto e as tarefas ativas">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2"><path d="M12 3v12m-5-5 5 5 5-5M5 19v2h14v-2" /></svg>Exportar PDF
        </Link>
      </div>
    </div>

    <FaixaResumo rotulo="Resumo do projeto" colunas={4} proporcoes="1.1fr 1.4fr 1.2fr 1fr">
      <CelulaResumo rotulo="Prazo de conclusão" detalhe={p.dataInicio ? `Início em ${data(p.dataInicio)}` : undefined}>
        {p.dataPrevistaConclusao ? <span>{data(p.dataPrevistaConclusao)}</span> : <span className="text-faint">Sem previsão</span>}
        <IndicadorSemaforoProjeto prazo={p.dataPrevistaConclusao} status={p.status} limites={limites} />
      </CelulaResumo>
      <CelulaResumo rotulo="Progresso" detalhe={conclusao.total > 0 ? `${conclusao.concluidas} de ${conclusao.total} tarefas concluídas` : "Sem tarefas ativas"}>
        {conclusao.percentual === null ? <span className="text-faint">—</span> : <span>{conclusao.percentual}%</span>}
        {conclusao.percentual !== null && (
          <span aria-hidden="true" className="block h-1.5 w-full basis-full overflow-hidden rounded-full bg-linha"><span className="block h-full bg-verde" style={{ width: `${conclusao.percentual}%` }} /></span>
        )}
      </CelulaResumo>
      <CelulaResumo rotulo="Pendências" detalhe={detalheDasPendencias(p.pendencias)}>
        {p.pendencias.total ? <span className="text-critico">{p.pendencias.total} {p.pendencias.total === 1 ? "atrasada" : "atrasadas"}</span> : <span>Nada atrasado</span>}
      </CelulaResumo>
      <CelulaResumo rotulo="Minhas pendências" detalhe={conferencias.length > 0 ? `${conferencias.length} ${conferencias.length === 1 ? "envio" : "envios"} para conferir` : undefined}>
        <span>{p.minhas.pendencias}</span>
        {p.minhas.atrasadas > 0 && <span className="text-[13px] text-critico">{p.minhas.atrasadas} {p.minhas.atrasadas === 1 ? "atrasada" : "atrasadas"}</span>}
      </CelulaResumo>
    </FaixaResumo>

    <div className="grid gap-6 min-[1101px]:grid-cols-[minmax(0,1fr)_340px] min-[1101px]:items-start">
      <div className="flex min-w-0 flex-col gap-6">
      <Cartao titulo="Tarefas" semMargem acao={<div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Filtrar tarefas" className="flex flex-wrap gap-1">
          {ABAS_DE_TAREFAS.map(opcao => (
            <Link key={opcao} href={{ pathname: `/meus-projetos/${id}`, query: { ...(linha && { linha }), ...(limite && { limite }), ...(opcao !== "abertas" && { tarefas: opcao }) } }}
              aria-current={aba === opcao ? "page" : undefined} scroll={false}
              className="inline-flex min-h-11 items-center gap-1 rounded-controle px-2 text-[13px] hover:bg-papel aria-[current=page]:bg-selecionado aria-[current=page]:font-semibold md:min-h-8">
              {{ abertas: "Abertas", concluidas: "Concluídas", todas: "Todas" }[opcao]} <span className="tabular-nums">{contagem[opcao]}</span>
            </Link>
          ))}
        </nav>
        <Link href={`/meus-projetos/nova-tarefa?projeto=${id}`} className={botaoPrimarioPequeno}>Nova tarefa</Link>
      </div>}>
        {visiveis.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nenhuma tarefa nesta seleção.</p> : (
          <ul>
            {visiveis.map((t) => {
              const progresso = contagemDeSubtarefas(t.subtarefas);
              const alerta = textoDoAlertaDeSubtarefas(t.subtarefas.filter(s => s.status !== "CONCLUIDO" && s.status !== "CANCELADO" && !s.emConferenciaDesde && s.prazo && calcularDiasRestantes(s.prazo) < 0).length);
              return (
                <li key={t.id} className="relative grid min-w-0 gap-2 border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_120px_116px_104px] xl:items-center">
                  <div className="min-w-0">
                    <Link href={`/minhas-tarefas/${t.id}`} className="block break-words font-medium text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{t.nome}</Link>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px] tabular-nums text-cinza">
                      {progresso.total > 0 && <span>{progresso.concluidas}/{progresso.total} subtarefas</span>}
                      {t.periodicidade && <span>{ROTULO_PERIODICIDADE[t.periodicidade]}</span>}
                      {alerta && <span className="text-critico">{alerta}</span>}
                      <span>{codigoTarefa(p.cliente.numeroIdentificacao, p.numeroLocal, t.numeroLocal)}</span>
                    </p>
                  </div>
                  <div className="min-w-0 break-words text-[13px]">{t.responsaveis.length ? t.responsaveis.map(r => <p key={r.valor}>
                    <span className="font-medium">{r.voce ? "Você" : r.nome}</span><span className="block text-xs text-cinza">{papelNaEquipe(r)}</span>
                  </p>) : <span className="text-cinza">{t.responsavelUsuarioId || t.responsavelId ? "Responsável atribuído" : "Sem responsável"}</span>}</div>
                  <StatusPonto status={t.status}>{taskStatus[t.status] ?? t.status}</StatusPonto>
                  <CelulaPrazo prazo={t.prazo} status={t.status} ativo limites={limites} emConferenciaDesde={t.emConferenciaDesde} />
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>

      <LinhaDoTempo alvo={{ projetoId: p.id }} nivel="projeto" entidadeId={p.id} criadoEm={p.criadoEm} caminho={`/meus-projetos/${p.id}`} parametros={{ tarefas: filtro, linha, limite }} />
      </div>

      <CartaoLateral>
        {p.descricao && <BlocoLateral titulo="Descrição"><p className="whitespace-pre-wrap break-words text-sm">{p.descricao}</p></BlocoLateral>}
        <DocumentosDoProjeto documentos={documentos} clienteId={p.clienteId} projetoId={p.id}
          peloInterno somenteLeitura={acessos.length === 0} />
        {acessos.length > 0 && (
          <BlocoLateral titulo="Quem acessa este projeto">
            <ul className="grid gap-2.5">
              {acessos.map((pessoa, indice) => (
                <li key={indice} className="flex min-w-0 items-center gap-2.5 text-[13.5px] leading-[1.3]">
                  <Avatar nome={pessoa.nome} tamanho={28} cor={COR_DO_AVATAR_POR_PERFIL[pessoa.perfil]} />
                  <div className="min-w-0 break-words">
                    <p>{pessoa.nome}{pessoa.voce && <strong> (Você)</strong>}</p>
                    <p className="text-xs text-cinza">{descreverAcessoAoProjeto(pessoa)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </BlocoLateral>
        )}
        <BlocoLateral titulo="Registro">
          <ListaChaveValor itens={[
            ...(p.criadoPor ? [{ rotulo: "Criado por", valor: p.criadoPor }] : []),
            { rotulo: "Criado em", valor: data(p.criadoEm) },
            { rotulo: "Última alteração", valor: formatarDataHoraBrasilia(p.atualizadoEm) },
          ]} />
        </BlocoLateral>
      </CartaoLateral>
    </div>
  </div>;
}
