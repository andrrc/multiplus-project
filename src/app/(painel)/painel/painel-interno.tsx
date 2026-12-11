/**
 * Painel do colaborador interno (protótipo colaborador-interno/01-painel). Resume o que está com ele: a semana, os quatro
 * cartões, os pedidos de prazo que aguardam sua decisão, os comprovantes que ele confere, "Fazer agora" (tarefas e subtarefas
 * dele, com filtros, Comentar e Concluir), o que aguarda outras pessoas (com Cobrar), "Meus projetos" e as menções. A seleção
 * e as contagens ficam em `src/lib/painel-interno.ts`, testadas sem banco; os dados vêm das consultas de Minhas tarefas, da
 * conferência e dos avisos, sob o RLS.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import {
  listarConferenciasDoInterno, listarProjetosAtribuidos, listarSubtarefasAtribuidas, listarTarefasAtribuidas, responsaveisDasSubtarefas,
} from "@/lib/projetos-tarefas";
import { listarComentariosNaoLidos } from "@/lib/notificacoes";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import { calcularDiasRestantes } from "@/lib/datas";
import { quandoEnviado, rotuloDiaPainel, textosJanelaVencimentos, ultimoDiaDaJanela } from "@/lib/painel";
import {
  contarFiltros, corDoPrazo, FILTROS_FAZER_AGORA, interpretarDiaDaSemana, interpretarFiltroFazerAgora, itensAbertosPorProjeto,
  itensAguardando, itensFazerAgora, noFiltro, rotulosFiltros, semanaDoPainel, type CorDoPrazo, type FiltroFazerAgora,
} from "@/lib/painel-interno";
import type { ContextoUsuario } from "@/lib/prisma-app";
import { concluirSubtarefaFormAction, concluirTarefaFormAction, decidirSolicitacaoConclusaoFormAction } from "@/app/(painel)/projetos/actions";
import { BotaoCobrar } from "@/app/(painel)/cobranca/botao-cobrar";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { botaoSecundarioPequeno } from "@/ui/botoes";
import { PedidosPrazoPendentes } from "./pedidos-prazo-pendentes";
import { DecisaoConclusaoPainel } from "./decisao-conclusao";
import { listarPedidosPrazoPendentes } from "@/lib/pedidos-prazo";

/** Quantos itens "Fazer agora" mostra; o resto fica em Minhas tarefas. */
const LIMITE_FAZER_AGORA = 10;
const linkCartao = "text-[13px] font-medium text-azul-esc hover:underline";

const saudacao = (agora: Date) => {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).format(agora));
  return hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
};
const dataLonga = (agora: Date) => {
  const texto = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(agora);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};
const diaMes = (d: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(d);

const COR_BARRA: Record<CorDoPrazo, string> = { atrasado: "bg-critico", proximo: "bg-ambar", prazo: "bg-verde", sem: "bg-linha-forte" };
const COR_CIRCULO: Record<CorDoPrazo, string> = { atrasado: "border-critico", proximo: "border-ambar", prazo: "border-verde", sem: "border-linha-forte" };
const COR_ANEL: Record<CorDoPrazo, string> = { atrasado: "var(--critico)", proximo: "var(--ambar)", prazo: "var(--azul-esc)", sem: "var(--linha-forte)" };

/** Endereço do Painel com o filtro e o dia de "Fazer agora", já rolando até o bloco. */
const hrefFazerAgora = (filtro: FiltroFazerAgora, dia?: string) => {
  const busca = new URLSearchParams();
  if (filtro !== "todos") busca.set("filtro", filtro);
  if (dia) busca.set("dia", dia);
  const consulta = busca.toString();
  return `/painel${consulta ? `?${consulta}` : ""}#fazer-agora`;
};

function Icone({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5">{children}</svg>;
}
const ICONES = {
  relogio: <Icone><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icone>,
  calendario: <Icone><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></Icone>,
  pessoas: <Icone><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></Icone>,
  conferir: <Icone><path d="M9 11l3 3 8-8" /><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></Icone>,
};
const ICONE_IMAGEM = <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="size-4"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-5-5L5 21" /></svg>;
const ESTILO_CARTAO = {
  critico: { borda: "border-l-critico", icone: "bg-critico-cl text-critico", numero: "text-critico" },
  ambar: { borda: "border-l-ambar", icone: "bg-ambar-cl text-ambar", numero: "text-ambar" },
  lilas: { borda: "border-l-lilas", icone: "bg-lilas-cl text-lilas", numero: "text-lilas" },
  azul: { borda: "border-l-azul-esc", icone: "bg-azul-cl text-azul-esc", numero: "text-azul-esc" },
} as const;

export async function PainelInterno({ ctx, nome, parametros }: {
  ctx: ContextoUsuario;
  nome: string;
  parametros: { filtro?: string | string[]; dia?: string | string[] };
}) {
  const agora = new Date();
  const [tarefas, subtarefas, projetos, limites, pedidosPrazo, conferencias, comentarios] = await Promise.all([
    listarTarefasAtribuidas(ctx), listarSubtarefasAtribuidas(ctx), listarProjetosAtribuidos(ctx), buscarLimitesSemaforo(ctx), listarPedidosPrazoPendentes(ctx),
    listarConferenciasDoInterno(ctx), listarComentariosNaoLidos(ctx),
  ]);
  // Nomes de quem está com as subtarefas das tarefas que aguardam outras pessoas (só nos projetos em que ele está atribuído).
  const responsaveis = await responsaveisDasSubtarefas(ctx, tarefas.filter((t) => t.aguardandoOutras).map((t) => t.id));
  const n = limites.diasAmareloAte;
  const itens = itensFazerAgora(tarefas, subtarefas, agora);
  const contagens = contarFiltros(itens, n);
  const rotulos = rotulosFiltros(n);
  const filtro = interpretarFiltroFazerAgora(parametros.filtro);
  const semana = semanaDoPainel(itens, n, agora);
  const distanciaDia = interpretarDiaDaSemana(parametros.dia, agora);
  const diaEscolhido = distanciaDia === null ? null : semana[distanciaDia];
  const filtrados = itens.filter((i) => noFiltro(i, filtro, n) && (diaEscolhido === null || i.dias === diaEscolhido.distancia));
  const visiveis = filtrados.slice(0, LIMITE_FAZER_AGORA);
  const aguardando = itensAguardando(tarefas, responsaveis, new Set(conferencias.map((c) => c.id)));
  const abertosPorProjeto = itensAbertosPorProjeto(itens);
  const primeiroNome = nome.trim().split(/\s+/)[0] || "colaborador";
  const janela = textosJanelaVencimentos(n);

  const cartoes = [
    { rotulo: "Atrasados comigo", valor: contagens.atrasados, detalhe: "Resolver primeiro", href: hrefFazerAgora("atrasados"), estilo: ESTILO_CARTAO.critico, icone: ICONES.relogio },
    { rotulo: janela.indicador, valor: contagens.proximos, detalhe: `Até ${diaMes(ultimoDiaDaJanela(n, agora))}`, href: hrefFazerAgora("proximos"), estilo: ESTILO_CARTAO.ambar, icone: ICONES.calendario },
    { rotulo: "Para conferir", valor: conferencias.length, detalhe: "Comprovantes enviados", href: conferencias.length > 0 ? "#conferir" : "/minhas-tarefas", estilo: ESTILO_CARTAO.azul, icone: ICONES.conferir },
    { rotulo: "Aguardando outras pessoas", valor: aguardando.length, detalhe: "Externos, equipe e confirmações", href: "#aguardando", estilo: ESTILO_CARTAO.lilas, icone: ICONES.pessoas },
  ];

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-5">
        <h1 className="text-2xl">{saudacao(agora)}, {primeiroNome}</h1>
        <p className="mt-1 text-sm text-cinza">
          {dataLonga(agora)}.{" "}
          {contagens.atrasados > 0 ? <b className="font-semibold text-ink">{contagens.atrasados} {contagens.atrasados === 1 ? "item atrasado" : "itens atrasados"}</b> : "Nenhum item atrasado"}
          {conferencias.length > 0 ? <> e <b className="font-semibold text-ink">{conferencias.length} {conferencias.length === 1 ? "comprovante" : "comprovantes"} para conferir</b>.</> : "."}
        </p>
      </div>

      {/* Faixa da semana: uma barrinha por entrega, na cor do prazo; o dia filtra "Fazer agora". No celular, rola de lado. */}
      <nav aria-label="Semana" className="-mx-4 mb-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <ul className="grid min-w-[560px] grid-cols-7 gap-2">
          {semana.map((d) => {
            const escolhido = diaEscolhido?.distancia === d.distancia;
            const total = d.entregas.length;
            return (
              <li key={d.iso} className="min-w-0">
                <Link
                  href={escolhido ? hrefFazerAgora(filtro) : hrefFazerAgora("todos", d.iso)}
                  aria-current={escolhido ? "true" : undefined}
                  aria-label={`${d.rotulo}, dia ${d.numero}: ${total === 0 ? "livre" : `${total} ${total === 1 ? "entrega" : "entregas"}`}${escolhido ? " (filtrando Fazer agora)" : ""}`}
                  className={`block rounded-cartao border bg-branco px-3 py-2.5 hover:border-linha-forte ${escolhido ? "border-azul-esc ring-2 ring-azul-cl" : d.distancia === 0 ? "border-tinta" : "border-linha"}`}
                >
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-cinza">{d.rotulo}</span>
                  <span className={`block text-xl font-semibold tabular-nums ${total === 0 && d.distancia !== 0 ? "text-faint" : "text-ink"}`}>{d.numero}</span>
                  <span className="block text-xs whitespace-nowrap text-cinza">{total === 0 ? "Livre" : `${total} ${total === 1 ? "entrega" : "entregas"}`}</span>
                  <span aria-hidden="true" className="mt-2 flex h-1 gap-1">
                    {total === 0 ? <span className="h-full flex-1 rounded-full bg-linha" /> : d.entregas.map((cor, i) => <span key={i} className={`h-full flex-1 rounded-full ${COR_BARRA[cor]}`} />)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <section aria-label="Indicadores" className="mb-6 grid grid-cols-2 gap-2.5 min-[900px]:gap-3.5 min-[1100px]:grid-cols-4">
        {cartoes.map((c) => (
          <Link key={c.rotulo} href={c.href} className={`flex min-w-0 flex-col gap-2 rounded-cartao border border-l-[3px] border-linha bg-branco p-3.5 hover:shadow-sm min-[900px]:flex-row min-[900px]:gap-3.5 min-[900px]:p-4 ${c.estilo.borda}`}>
            <span className={`grid size-[34px] shrink-0 place-items-center rounded-controle min-[900px]:size-10 ${c.estilo.icone}`}>{c.icone}</span>
            <span className="min-w-0">
              <span className={`block text-[28px] leading-tight font-semibold tabular-nums ${c.valor > 0 ? c.estilo.numero : "text-ink"}`}>{c.valor}</span>
              <span className="mt-0.5 block font-semibold text-ink">{c.rotulo}</span>
              <span className="mt-0.5 block text-[13px] text-cinza">{c.detalhe}</span>
            </span>
          </Link>
        ))}
      </section>

      <div className="grid gap-6 min-[1100px]:grid-cols-[minmax(0,1fr)_360px] min-[1100px]:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <PedidosPrazoPendentes pedidos={pedidosPrazo} perfil="ADMIN_INTERNO" />

          {conferencias.length > 0 && (
            <section id="conferir" aria-labelledby="conferir-titulo" className="scroll-mt-6 rounded-cartao border border-linha bg-branco">
              <div className="border-b border-linha px-5 py-3.5">
                <h2 id="conferir-titulo" className="text-base font-semibold">Comprovantes para conferir <span className="ml-1 rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{conferencias.length}</span></h2>
              </div>
              <ul>
                {conferencias.map((pedido) => {
                  const titulo = pedido.tarefa?.nome ?? pedido.subtarefa?.titulo ?? "Item";
                  const tarefaId = pedido.tarefa?.id ?? pedido.subtarefa?.tarefa.id;
                  const projeto = pedido.tarefa?.projeto ?? pedido.subtarefa?.tarefa.projeto;
                  const href = `/minhas-tarefas/${tarefaId}${pedido.subtarefaId ? `?subtarefa=${pedido.subtarefaId}#subtarefa-${pedido.subtarefaId}` : ""}`;
                  return (
                    <li key={pedido.id} className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-linha px-5 py-3.5 first:border-t-0 md:grid-cols-[44px_minmax(0,1fr)_auto]">
                      <span className="flex h-11 items-center justify-center gap-1 rounded-controle bg-papel text-cinza" title={`${pedido.quantidadeArquivos} ${pedido.quantidadeArquivos === 1 ? "arquivo" : "arquivos"}`}>
                        {ICONE_IMAGEM}<b className="text-xs tabular-nums text-ink">{pedido.quantidadeArquivos}</b>
                      </span>
                      <div className="min-w-0">
                        <Link href={href} className="block font-medium break-words text-ink hover:text-azul-esc">
                          <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{pedido.tarefa ? "Tarefa" : "Subtarefa"}</span>{" "}
                          {titulo}
                        </Link>
                        <p className="mt-0.5 text-[12.5px] break-words text-cinza">Enviado por {pedido.solicitadoPorNome} {quandoEnviado(pedido.solicitadoEm, agora)} · {projeto?.cliente.razaoSocial}</p>
                      </div>
                      <div className="col-start-2 flex flex-wrap items-center gap-1.5 md:col-start-3">
                        <Link href={href} className={botaoSecundarioPequeno} aria-label={`Ver ${titulo}`}>Ver</Link>
                        <DecisaoConclusaoPainel titulo={titulo} decidir={decidirSolicitacaoConclusaoFormAction.bind(null, pedido.id)} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section id="fazer-agora" aria-labelledby="fazer-agora-titulo" className="scroll-mt-6 rounded-cartao border border-linha bg-branco">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-linha px-5 py-3.5">
              <h2 id="fazer-agora-titulo" className="text-base font-semibold">Fazer agora</h2>
              <nav aria-label="Filtrar Fazer agora" className="-mx-1 flex flex-wrap gap-1">
                {FILTROS_FAZER_AGORA.map((f) => (
                  <Link
                    key={f}
                    href={hrefFazerAgora(f, diaEscolhido?.iso)}
                    aria-current={filtro === f ? "true" : undefined}
                    className={`rounded-controle px-2.5 py-1 text-[13px] ${filtro === f ? "bg-papel font-semibold text-ink" : "text-cinza hover:text-ink"}`}
                  >
                    {rotulos[f]} <span className="tabular-nums text-faint">{contagens[f]}</span>
                  </Link>
                ))}
              </nav>
            </div>
            {diaEscolhido && (
              <p className="flex flex-wrap items-center justify-between gap-2 border-b border-linha bg-cabecalho px-5 py-2 text-[13px] text-cinza">
                <span>Vencem em {rotuloDiaPainel(new Date(`${diaEscolhido.iso}T00:00:00.000Z`))}</span>
                <Link href={hrefFazerAgora(filtro)} className={linkCartao}>Ver todos os dias</Link>
              </p>
            )}
            {visiveis.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-cinza">{itens.length === 0 ? "Nenhuma tarefa sua em aberto. Bom trabalho!" : "Nada neste filtro."}</p>
            ) : (
              <ul>
                {visiveis.map((item) => {
                  const cor = corDoPrazo(item.dias, n);
                  return (
                    <li key={item.chave} className="relative grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho md:grid-cols-[20px_minmax(0,1fr)_auto]">
                      <span aria-hidden="true" className={`size-4 rounded-full border-2 ${COR_CIRCULO[cor]}`} />
                      <div className="min-w-0">
                        <Link href={item.href} className="block font-medium break-words text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">
                          <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{item.tipo}</span>{" "}
                          {item.titulo}
                        </Link>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-cinza">
                          <span className="min-w-0 break-words">{item.contexto}</span>
                          {item.status === "A_INICIAR" && <span className="rounded-selo bg-azul-cl px-1.5 text-[11.5px] font-semibold text-azul-esc">A iniciar</span>}
                        </p>
                      </div>
                      {/* Acima do link esticado do título, para os botões continuarem clicáveis. */}
                      <div className="relative z-10 col-start-2 flex flex-wrap items-center gap-3 md:col-start-3">
                        <span className="flex flex-col items-start gap-0.5 md:items-end">
                          {item.prazo && <span className="text-[12.5px] tabular-nums text-cinza">{diaMes(item.prazo)}</span>}
                          <IndicadorSemaforoProjeto prazo={item.prazo} status={item.status} limites={limites} emConferenciaDesde={item.emConferenciaDesde} />
                        </span>
                        <Link href={item.href} aria-label={`Comentar em ${item.titulo}`} title="Comentar" className="grid size-9 place-items-center rounded-controle text-cinza hover:bg-papel hover:text-ink">
                          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
                        </Link>
                        {item.acao === "concluir" && (
                          <form action={(item.tipo === "Tarefa" ? concluirTarefaFormAction : concluirSubtarefaFormAction).bind(null, item.id)}>
                            <button className={botaoSecundarioPequeno} aria-label={`Concluir ${item.titulo}`}>Concluir</button>
                          </form>
                        )}
                        {item.acao === "comprovante" && (
                          <Link href={item.href} className={botaoSecundarioPequeno} title="Este item exige comprovante: envie os arquivos na página dele.">Enviar comprovante</Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="flex flex-wrap items-center justify-between gap-2 border-t border-linha px-5 py-3">
              <Link href="/minhas-tarefas" className={linkCartao}>Ver todas as minhas tarefas</Link>
              {filtrados.length > visiveis.length && <span className="text-[12.5px] text-cinza">Mostrando {visiveis.length} de {filtrados.length}</span>}
            </p>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
        <section id="aguardando" aria-labelledby="aguardando-titulo" className="scroll-mt-6 rounded-cartao border border-linha bg-branco">
          <div className="border-b border-linha px-5 py-3.5">
            <h2 id="aguardando-titulo" className="text-base font-semibold">Aguardando outras pessoas</h2>
          </div>
          {aguardando.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nada parado com outras pessoas.</p> : (
            <ul>
              {aguardando.map((item) => (
                <li key={item.chave} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-t border-linha px-5 py-3.5 first:border-t-0">
                  <div className="min-w-0">
                    <Link href={item.href} className="block font-medium break-words text-ink hover:text-azul-esc">
                      <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{item.tipo}</span>{" "}
                      {item.titulo}
                    </Link>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 text-[13px]"><span className="font-medium text-ink">{item.quem}</span><span className="text-cinza">{item.papel}</span></p>
                    <p className="mt-0.5 text-[12.5px] break-words text-cinza">{item.contexto}{item.enviadoEm ? ` · enviado ${quandoEnviado(item.enviadoEm, agora)}` : ""}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    {item.enviadoEm ? <span className="rounded-selo bg-papel px-1.5 text-[11.5px] font-semibold text-cinza">Aguardando</span> : <IndicadorSemaforoProjeto prazo={item.prazo} status="EM_ANDAMENTO" limites={limites} />}
                    {item.cobrar && <BotaoCobrar tarefaId={item.cobrar.tarefaId} tipo="SUBTAREFA" itemId={item.cobrar.itemId} rotulo="Cobrar" comoLink />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="meus-projetos-titulo" className="rounded-cartao border border-linha bg-branco">
          <div className="flex items-center justify-between gap-3 border-b border-linha px-5 py-3.5">
            <h2 id="meus-projetos-titulo" className="text-base font-semibold">Meus projetos</h2>
            <Link href="/meus-projetos" className={linkCartao}>Ver todos</Link>
          </div>
          {projetos.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nenhum projeto por enquanto.</p> : (
            <ul>
              {projetos.slice(0, 6).map((p) => {
                const conclusao = calcularPercentualConclusao(p.tarefas);
                const percentual = conclusao.percentual ?? 0;
                const dias = p.dataPrevistaConclusao && p.status !== "CONCLUIDO" ? calcularDiasRestantes(p.dataPrevistaConclusao, agora) : null;
                const abertos = abertosPorProjeto.get(p.id) ?? 0;
                return (
                  <li key={p.id} className="relative grid grid-cols-[52px_minmax(0,1fr)] items-center gap-3.5 border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho">
                    <span
                      role="img"
                      aria-label={conclusao.total ? `${conclusao.concluidas} de ${conclusao.total} tarefas concluídas` : "Sem tarefas ativas"}
                      className="grid size-[52px] place-items-center rounded-full"
                      style={{ background: `conic-gradient(${COR_ANEL[corDoPrazo(dias, n)]} ${percentual * 3.6}deg, var(--linha) 0)` }}
                    >
                      <span className="grid size-10 place-items-center rounded-full bg-branco text-xs font-semibold tabular-nums text-ink">{conclusao.total ? `${percentual}%` : "—"}</span>
                    </span>
                    <div className="min-w-0">
                      <Link href={`/meus-projetos/${p.id}`} className="block break-words font-medium text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{p.nome}</Link>
                      <p className="break-words text-[12.5px] text-cinza">{p.cliente.razaoSocial}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-cinza">
                        <IndicadorSemaforoProjeto prazo={p.dataPrevistaConclusao} status={p.status} limites={limites} />
                        <span>{abertos === 0 ? "Nenhum item seu aberto" : `${abertos} ${abertos === 1 ? "item seu aberto" : "itens seus abertos"}`}</span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="mencoes-titulo" className="rounded-cartao border border-linha bg-branco">
          <div className="flex items-center justify-between gap-3 border-b border-linha px-5 py-3.5">
            <h2 id="mencoes-titulo" className="text-base font-semibold">
              Menções e comentários{comentarios.total > 0 && <span className="ml-1.5 rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{comentarios.total}</span>}
            </h2>
            <Link href="/notificacoes" className={linkCartao}>Avisos</Link>
          </div>
          {comentarios.itens.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nenhuma menção ou comentário novo.</p> : (
            <ul>
              {comentarios.itens.map((aviso) => (
                <li key={aviso.id} className="relative border-t border-linha px-5 py-3.5 first:border-t-0 hover:bg-cabecalho">
                  <p className="text-[12.5px] text-cinza">
                    {aviso.url
                      ? <Link href={aviso.url} className="font-medium text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{aviso.mensagem}</Link>
                      : <span className="font-medium text-ink">{aviso.mensagem}</span>}
                    {" "}· {quandoEnviado(aviso.criadaEm, agora)}
                  </p>
                  {aviso.trecho && <p className="mt-1 text-[13.5px] break-words text-ink">&ldquo;{aviso.trecho}&rdquo;</p>}
                  {aviso.contexto && <p className="mt-1 text-[12.5px] break-words text-cinza">{aviso.contexto}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
      </div>
    </div>
  );
}
