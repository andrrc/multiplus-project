/**
 * Painel (protótipo 02-painel da administradora): resumo do dia com o que está atrasado, o que vence
 * nos próximos dias, as conclusões aguardando confirmação, os pedidos de prazo pendentes
 * e os projetos em andamento.
 */
import Link from "next/link";
import { auth } from "@/server/auth";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { PainelInterno } from "./painel-interno";
import { PedidosPrazoPendentes } from "./pedidos-prazo-pendentes";
import { listarPedidosPrazoPendentes } from "@/lib/pedidos-prazo";
import { listarPrazos, listarProjetosEmAndamento, listarSolicitacoesConclusaoPendentes, listarSubtarefasPrazos } from "@/lib/projetos-tarefas";
import { buscarLimitesSemaforo, type LimitesSemaforo } from "@/lib/semaforo";
import { agruparPorDia, percentualEmDia, quandoEnviado, rotuloDiaPainel, separarItensPainel, textosJanelaVencimentos, ultimoDiaDaJanela, type ItemPainel, type ItemPainelComDias } from "@/lib/painel";
import { decidirSolicitacaoConclusaoFormAction } from "@/app/(painel)/projetos/actions";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { botaoPrimarioPequeno } from "@/ui/botoes";
import { DecisaoConclusaoPainel } from "./decisao-conclusao";
import { Cartao } from "@/ui/cartao";
import { ROTULO_SITUACAO_SUBTAREFA } from "@/lib/situacao-subtarefa";

const STATUS_TAREFA: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento do cliente", VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada", PROTOCOLADO: "Protocolado", SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão", COM_EXIGENCIA_A_CUMPRIR: "Com exigência a cumprir" };

const dataLonga = (agora: Date) => {
  const texto = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(agora);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};
const dataBr = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(d);
const diaMes = (d: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(d);

/** Quantos vencimentos o cartão mostra; o resto fica na agenda ("Ver todos na agenda"). */
const LIMITE_PROXIMOS = 10;
/** Quantos projetos em andamento o cartão mostra; o resto fica em Projetos ("Ver todos"). */
const LIMITE_PROJETOS = 6;
const linkCartao = "text-[13px] font-medium text-azul-esc hover:underline";

function IconePessoa() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-3.5 shrink-0 text-faint">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

/** Linha dos cartões, como no protótipo: tipo e título no mesmo link, e abaixo o contexto e o responsável. */
function LinhaItem({ item, limites, comStatus = true }: { item: ItemPainelComDias; limites: LimitesSemaforo; comStatus?: boolean }) {
  return (
    <li className="relative grid gap-2 border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-4">
      <div className="min-w-0">
        <Link href={item.href} className="block font-medium text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">
          <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{item.visita ? "Visita" : item.tipo}</span>
          {item.titulo}
        </Link>
        <p className="mt-0.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-cinza">
          <span className="min-w-0">{item.contexto}</span>
          {item.responsavel && <span className="inline-flex items-center gap-1.5"><IconePessoa />{item.responsavel}</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {comStatus && <span className="text-xs whitespace-nowrap text-cinza">{item.statusRotulo}</span>}
        <IndicadorSemaforoProjeto prazo={item.prazo} status="EM_ANDAMENTO" limites={limites} />
      </div>
    </li>
  );
}

export default async function PainelPage({ searchParams }: { searchParams: Promise<{ filtro?: string | string[]; dia?: string | string[] }> }) {
  const ctx = await exigirAcessoARota("/painel");
  // O colaborador interno tem um painel próprio, com o que está atribuído a ele.
  if (ctx.perfil === "ADMIN_INTERNO") {
    const sessao = await auth();
    return <PainelInterno ctx={ctx} nome={sessao?.user?.name ?? ""} parametros={await searchParams} />;
  }
  const agora = new Date();
  const [tarefas, subtarefas, solicitacoes, emAndamento, limites, pedidosPrazo] = await Promise.all([
    listarPrazos(ctx, { pendentes: true }),
    listarSubtarefasPrazos(ctx, { pendentes: true }),
    listarSolicitacoesConclusaoPendentes(ctx),
    listarProjetosEmAndamento(ctx, LIMITE_PROJETOS),
    buscarLimitesSemaforo(ctx),
    listarPedidosPrazoPendentes(ctx),
  ]);

  const itens: ItemPainel[] = [
    ...tarefas.map((t): ItemPainel => ({
      id: t.id, tipo: "Tarefa", titulo: t.nome, href: `/tarefas/${t.id}`,
      contexto: `${t.projeto.cliente.razaoSocial} · ${t.projeto.nome}`,
      responsavel: t.responsavel?.nome ?? t.responsavelUsuario?.nome ?? null,
      prazo: t.prazo, statusRotulo: STATUS_TAREFA[t.status] ?? t.status, visita: t.status === "VISITA_REUNIAO_AGENDADA", emConferenciaDesde: t.emConferenciaDesde,
    })),
    ...subtarefas.map((s): ItemPainel => ({
      id: s.id, tipo: "Subtarefa", titulo: s.titulo, href: `/tarefas/${s.tarefa.id}?subtarefa=${s.id}`,
      contexto: `${s.tarefa.projeto.cliente.razaoSocial} · ${s.tarefa.projeto.nome}`,
      responsavel: s.atribuidoA?.nome ?? s.atribuidoAUsuario?.nome ?? null,
      prazo: s.prazo, statusRotulo: ROTULO_SITUACAO_SUBTAREFA[s.status], visita: false, emConferenciaDesde: s.emConferenciaDesde,
    })),
  ];
  // A janela de vencimentos é o amarelo do semáforo (Configurações): o selo e o cartão dizem a mesma coisa.
  const janela = limites.diasAmareloAte;
  const textosJanela = textosJanelaVencimentos(janela);
  const { atrasados, proximos } = separarItensPainel(itens, janela, agora);
  const emDia = percentualEmDia(itens.length, atrasados.length);
  // O cartão mostra os primeiros vencimentos; o total continua no indicador e no selo do título.
  const gruposProximos = agruparPorDia(proximos.slice(0, LIMITE_PROXIMOS) as Array<ItemPainelComDias & { prazo: Date }>);

  const indicadores = [
    { rotulo: "Atrasados", valor: String(atrasados.length), cor: atrasados.length > 0 ? "text-critico" : "text-ink", detalhe: "tarefas e subtarefas vencidas", href: "/tarefas?situacao=atrasado" },
    { rotulo: textosJanela.indicador, valor: String(proximos.length), cor: proximos.length > 0 ? "text-ambar" : "text-ink", detalhe: `até ${diaMes(ultimoDiaDaJanela(janela, agora))}`, href: "/agenda" },
    { rotulo: "Aguardando sua confirmação", valor: String(solicitacoes.length), cor: "text-ink", detalhe: "conclusões enviadas", href: "#confirmacoes" },
    { rotulo: "Itens em dia", valor: emDia === null ? "—" : `${emDia}%`, cor: "text-ink", detalhe: `${itens.length - atrasados.length} de ${itens.length} itens abertos`, href: "/subtarefas" },
  ];

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-6">
        <h1 className="text-2xl">Painel</h1>
        <p className="mt-1 text-sm text-cinza">{dataLonga(agora)}</p>
      </div>

      {/* Como no protótipo: quatro indicadores lado a lado a partir de 900px e dois por linha abaixo disso. */}
      <section aria-label="Indicadores" className="mb-6 grid grid-cols-2 gap-3 min-[900px]:grid-cols-4 min-[900px]:gap-4">
        {indicadores.map((indicador) => (
          <Link key={indicador.rotulo} href={indicador.href} className="block min-w-0 rounded-cartao border border-linha bg-branco px-4 py-4 hover:border-linha-forte hover:shadow-sm sm:px-5 sm:py-[18px]">
            <p className="text-[13px] font-medium text-cinza">{indicador.rotulo}</p>
            <p className={`mt-2 text-[30px] font-semibold leading-tight tabular-nums ${indicador.cor}`}>{indicador.valor}</p>
            <p className="mt-1 text-[13px] text-cinza">{indicador.detalhe}</p>
          </Link>
        ))}
      </section>

      <div className="grid gap-6 min-[1100px]:grid-cols-[minmax(0,1fr)_360px] min-[1100px]:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <PedidosPrazoPendentes pedidos={pedidosPrazo} perfil="ADMIN" />
          {solicitacoes.length > 0 && (
            <Cartao id="confirmacoes" titulo={<>Aguardando sua confirmação <span className="rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{solicitacoes.length}</span></>} semMargem>
              <ul>
                {solicitacoes.map((pedido) => {
                  const ehTarefa = !!pedido.tarefa;
                  const titulo = pedido.tarefa?.nome ?? pedido.subtarefa?.titulo ?? "Item";
                  const tarefaId = pedido.tarefa?.id ?? pedido.subtarefa?.tarefa.id;
                  const projeto = pedido.tarefa?.projeto ?? pedido.subtarefa?.tarefa.projeto;
                  const href = tarefaId ? `/tarefas/${tarefaId}${ehTarefa ? "" : `?subtarefa=${pedido.subtarefaId}`}` : "/subtarefas";
                  return (
                    <li key={pedido.id} className="grid gap-3 border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-4">
                      <div className="min-w-0">
                        <Link href={href} className="block font-medium text-ink hover:text-azul-esc">
                          <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{ehTarefa ? "Tarefa" : "Subtarefa"}</span>
                          {titulo}
                        </Link>
                        <p className="mt-0.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-cinza">
                          <span className="min-w-0">{projeto?.cliente.razaoSocial} · {projeto?.nome}</span>
                          <span>Enviado por {pedido.solicitadoPor?.nome ?? pedido.solicitadoPorNome} {quandoEnviado(pedido.solicitadoEm, agora)}</span>
                        </p>
                      </div>
                      {pedido._count.arquivos > 0
                        ? <Link href={href} className={botaoPrimarioPequeno}>Conferir {pedido._count.arquivos} {pedido._count.arquivos === 1 ? "comprovante" : "comprovantes"}</Link>
                        : <div className="flex flex-wrap items-center gap-2">
                            {pedido._count.anexosApoio > 0 && <Link href={href} className={botaoPrimarioPequeno}>Ver anexos de apoio</Link>}
                            <DecisaoConclusaoPainel titulo={titulo} decidir={decidirSolicitacaoConclusaoFormAction.bind(null, pedido.id)} />
                          </div>}
                    </li>
                  );
                })}
              </ul>
            </Cartao>
          )}

          <Cartao
            titulo={<>Atrasados <span className="rounded-full bg-critico-cl px-2 py-px text-xs font-semibold tabular-nums text-critico">{atrasados.length}</span></>}
            semMargem
            acao={atrasados.length > 0 ? <Link href="/tarefas?situacao=atrasado" className="text-[13px] font-medium text-azul-esc hover:underline">Ver todos</Link> : undefined}
          >
            {atrasados.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nada atrasado. Tudo em dia.</p> : <ul>{atrasados.slice(0, 5).map((item) => <LinhaItem key={`${item.tipo}-${item.id}`} item={item} limites={limites} />)}</ul>}
          </Cartao>

          <Cartao
            titulo={<>{textosJanela.cartao} <span className="rounded-full bg-ambar-cl px-2 py-px text-xs font-semibold tabular-nums text-ambar">{proximos.length}</span></>}
            semMargem
            acao={<Link href="/agenda" className={linkCartao}>Abrir agenda</Link>}
          >
            {proximos.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">{textosJanela.vazio}</p> : <>
              {gruposProximos.map((grupo) => (
                <section key={grupo.dia.toISOString()} aria-label={rotuloDiaPainel(grupo.dia)} className="border-t border-linha first:border-t-0">
                  <h3 className="bg-cabecalho px-5 pt-2.5 pb-1 text-xs font-semibold uppercase tracking-[0.04em] text-faint">{rotuloDiaPainel(grupo.dia)}</h3>
                  {/* O status já aparece na tarefa; aqui basta o selo de dias, como no protótipo. */}
                  <ul>{grupo.itens.map((item) => <LinhaItem key={`${item.tipo}-${item.id}`} item={item} limites={limites} comStatus={false} />)}</ul>
                </section>
              ))}
              {proximos.length > LIMITE_PROXIMOS && (
                <p className="border-t border-linha px-5 py-3 text-center">
                  <Link href="/agenda" className={linkCartao}>Ver todos os {proximos.length} na agenda</Link>
                </p>
              )}
            </>}
          </Cartao>
        </div>

        <Cartao
          titulo="Projetos em andamento"
          semMargem
          acao={<Link href="/projetos" className="text-[13px] font-medium text-azul-esc hover:underline">Ver todos</Link>}
        >
          {emAndamento.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nenhum projeto em andamento.</p> : (
            <ul>
              {emAndamento.map((p) => {
                const { conclusao } = p;
                return (
                  <li key={p.id} className="relative border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/projetos/${p.id}`} className="block truncate font-medium text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{p.nome}</Link>
                        <p className="mt-px truncate text-[12.5px] text-cinza">{p.cliente.razaoSocial}</p>
                      </div>
                      <IndicadorSemaforoProjeto prazo={p.dataPrevistaConclusao} status={p.status} limites={limites} />
                    </div>
                    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-linha" role="img" aria-label={conclusao.total ? `${conclusao.concluidas} de ${conclusao.total} tarefas concluídas` : "Sem tarefas ativas"}>
                      <span className="block h-full bg-verde" style={{ width: `${conclusao.percentual ?? 0}%` }} />
                    </div>
                    <p className="mt-1.5 flex justify-between gap-3 text-xs tabular-nums text-cinza">
                      <span>{conclusao.total ? `${conclusao.concluidas} de ${conclusao.total} tarefas` : "Sem tarefas ativas"}</span>
                      {p.dataPrevistaConclusao && <span>prazo {dataBr(p.dataPrevistaConclusao)}</span>}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>
      </div>
    </div>
  );
}
