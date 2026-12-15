/**
 * Visão da agenda (protótipos 09 da administração e 07 do colaborador interno): calendário mensal, lista por dia,
 * painel do dia e legenda. É só apresentação; quem a usa busca os itens com a regra de permissão do próprio perfil
 * (`/agenda` para a administração, `/minha-agenda` para o colaborador interno) e informa a rota base e o destino
 * do link de cada tarefa.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { calcularDiasRestantes } from "@/lib/datas";
import { intervaloDoMes } from "@/lib/agenda-periodo";
import { formatarHoraVisita } from "@/lib/horario-visita";
import type { ItemAgenda } from "@/lib/projetos-tarefas";
import { classeDoItemAgenda, COR_BARRA_AGENDA, COR_ITEM_AGENDA, ehVisitaDaAgenda, rotuloDoEvento } from "@/lib/agenda-itens";
import { ROTULO_PERIODICIDADE } from "@/lib/projeto-detalhe-regras";
import { botaoSecundario } from "@/ui/botoes";
import { Cartao } from "@/ui/cartao";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";

const nomesMeses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const semana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const diasPorExtenso = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const dataCurta = (v: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(v);
const dataLonga = (v: Date) => `${new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(v)} · ${diasPorExtenso[v.getUTCDay()]}`;

const SETA_ESQUERDA = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>;
const SETA_DIREITA = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>;
const classeNavegacao = "flex size-11 items-center justify-center rounded-controle border border-linha-forte bg-branco text-ink hover:bg-papel";
// Ícones dos itens do calendário, como no protótipo: visita ou reunião (local) e tarefa recorrente (setas).
const ICONE_VISITA = <svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="mr-1 inline-block shrink-0 align-[-1px]"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></svg>;
const ICONE_RECORRENTE = <svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="mr-1 inline-block shrink-0 align-[-1px]"><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></svg>;
const ICONE_PROJETO = <svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1 inline-block shrink-0 align-[-1px]"><path d="M4 22V4l8 3 8-3v12l-8 3-8-3" /></svg>;
const iconeDoItem = (item: ItemAgenda) => ehVisitaDaAgenda(item) ? ICONE_VISITA
  : item.periodicidade ? ICONE_RECORRENTE
    : item.tipo === "projeto" ? ICONE_PROJETO : null;
const seloNeutro = "inline-block whitespace-nowrap rounded-selo bg-papel px-2 py-0.5 text-xs font-semibold text-cinza";

export type ParametrosAgenda = { mes?: string; projeto?: string; cliente?: string; responsavel?: string; visitas?: string; tipo?: string; visao?: string; dia?: string };

export { intervaloDoMes };

export function VisaoAgenda({
  rotaBase,
  hrefTarefa,
  hrefEvento,
  itens,
  diasAmareloAte,
  parametros: filtros,
  periodo,
  filtrosUi,
  atrasadosAnteriores,
}: {
  rotaBase: string;
  hrefTarefa: (tarefaId: string) => string;
  hrefEvento?: (item: ItemAgenda) => string;
  itens: ItemAgenda[];
  diasAmareloAte: number;
  parametros: ParametrosAgenda;
  periodo: ReturnType<typeof intervaloDoMes>;
  /** Filtros da página (cliente, projeto, responsável, visitas), quando o perfil os tem. */
  filtrosUi?: ReactNode;
  /** Lista exata de atrasados ou o atalho da Agenda administrativa. */
  atrasadosAnteriores?: { total: number; href: string } | { itens: ItemAgenda[] };
}) {
  const { hoje, hojeCivil, atual, inicio, fim } = periodo;
  // Gera células suficientes para semanas completas e agrupa compromissos pelo dia do mês.
  const primeiroDia = inicio.getUTCDay();
  const quantidadeDias = fim.getUTCDate();
  const celulas = Array.from({ length: Math.ceil((primeiroDia + quantidadeDias) / 7) * 7 }, (_, i) => i - primeiroDia + 1);
  const porDia = new Map<number, ItemAgenda[]>();
  for (const item of itens) {
    const dia = item.prazo.getUTCDate();
    const doDia = porDia.get(dia);
    if (doDia) doDia.push(item);
    else porDia.set(dia, [item]);
  }

  const visao = filtros.visao === "lista" ? "lista" : "mes";
  const agendaInterna = rotaBase === "/minha-agenda";
  const mostraCalendario = agendaInterna ? "min-[901px]:block" : "md:block";
  const ocultaLista = agendaInterna ? "min-[901px]:hidden" : "md:hidden";
  const colunasDoMes = agendaInterna
    ? "min-[1101px]:grid-cols-[minmax(0,1fr)_320px] min-[1101px]:items-start"
    : "lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start";
  const tamanhoNavegacao = agendaInterna ? "min-[901px]:size-9" : "md:size-9";
  const posicaoDoMes = agendaInterna ? "min-[901px]:order-none min-[901px]:w-auto" : "md:order-none md:w-auto";
  const mostraControles = agendaInterna ? "min-[901px]:inline-flex" : "md:inline-flex";
  const classeDe = (item: ItemAgenda) => classeDoItemAgenda(item, calcularDiasRestantes(item.prazo, hoje), diasAmareloAte);
  // Dia aberto no painel: o escolhido na URL, ou hoje quando o mês exibido é o atual.
  const diaEscolhido = Number(filtros.dia);
  const mesAtualExibido = hojeCivil.getUTCFullYear() === atual.ano && hojeCivil.getUTCMonth() === atual.mes;
  const diaSelecionado = Number.isInteger(diaEscolhido) && diaEscolhido >= 1 && diaEscolhido <= quantidadeDias ? diaEscolhido : mesAtualExibido ? hojeCivil.getUTCDate() : null;

  // Links preservam o mês, os filtros e a visualização ao navegar.
  const href = (opcoes: { data?: Date; visao?: string; dia?: number }) => {
    const d = opcoes.data ?? inicio;
    const parametros = new URLSearchParams({ mes: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}` });
    if (filtros.cliente) parametros.set("cliente", filtros.cliente);
    if (filtros.projeto) parametros.set("projeto", filtros.projeto);
    if (filtros.responsavel) parametros.set("responsavel", filtros.responsavel);
    if (filtros.visitas) parametros.set("visitas", "1");
    if (filtros.tipo) parametros.set("tipo", filtros.tipo);
    if ((opcoes.visao ?? visao) === "lista") parametros.set("visao", "lista");
    if (opcoes.dia) parametros.set("dia", String(opcoes.dia));
    return `${rotaBase}?${parametros}`;
  };
  const anterior = new Date(Date.UTC(atual.ano, atual.mes - 1, 1));
  const proximo = new Date(Date.UTC(atual.ano, atual.mes + 1, 1));

  // Linha do painel do dia e da lista, como nos protótipos: tipo · cliente · projeto, o responsável ("Você" para quem olha),
  // o selo do prazo (o mesmo das listas) e a recorrência.
  const enderecoDoEvento = (item: ItemAgenda) => hrefEvento?.(item) ?? hrefTarefa(item.id);
  const tituloDoEvento = (item: ItemAgenda) => item.codigoVisivel ? `${item.nome} · ${item.codigoVisivel}` : item.nome;
  const itemDaLista = (item: ItemAgenda, mostrarData = false) => {
    const classe = classeDe(item);
    const titulo = tituloDoEvento(item);
    const tomDoTitulo = item.tipo && classe === "concluida" ? "text-cinza" : "text-ink";
    const contexto = [
      mostrarData && dataLonga(item.prazo),
      formatarHoraVisita(item.horaVisitaMinutos),
      rotuloDoEvento(item),
      item.projeto.cliente.razaoSocial,
      item.tipo !== "projeto" && item.projeto.nome,
      item.tarefaNome && `em ${item.tarefaNome}`,
    ].filter(Boolean).join(" · ");
    return (
      <li key={`${item.tipo}:${item.id}`} className="grid grid-cols-[4px_minmax(0,1fr)] gap-3 border-t border-linha px-5 py-3 first:border-t-0">
        <span aria-hidden="true" className={`rounded-sm ${COR_BARRA_AGENDA[classe]}`} />
        <div className="min-w-0">
          {item.projetada ? <p className={`break-words font-medium ${tomDoTitulo}`}>{titulo}</p> : <Link href={enderecoDoEvento(item)} className={`block break-words font-medium hover:text-azul-esc ${tomDoTitulo}`}>{titulo}</Link>}
          <p className="mt-0.5 break-words text-[12.5px] text-cinza">{contexto}</p>
          {item.tipo !== "projeto" && <p className="mt-0.5 break-words text-[12.5px] text-cinza">
            Responsável: {item.responsaveis.length === 0 ? "—" : item.responsaveis.map((r, i) => <span key={`${r.valor}-${i}`}>{i > 0 && ", "}{r.voce ? <b className="font-semibold text-ink">Você</b> : r.nome}</span>)}
          </p>}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {item.projetada
              ? <span className={seloNeutro}>Próxima ocorrência</span>
              : <IndicadorSemaforoProjeto prazo={item.prazo} status={item.status} limites={{ diasAmareloAte }} emConferenciaDesde={item.emConferenciaDesde ?? null} />}
            {item.periodicidade && <span className={seloNeutro}>Recorrente: {ROTULO_PERIODICIDADE[item.periodicidade].toLowerCase()}</span>}
          </div>
        </div>
      </li>
    );
  };

  const listaPorDia = (
    <div className="overflow-hidden rounded-cartao border border-linha bg-branco">
      {Array.from(porDia.entries()).sort(([a], [b]) => a - b).map(([dia, doDia]) => (
        <section key={dia} aria-label={`Prazos em ${dataCurta(doDia[0].prazo)}`}>
          <h3 className="border-t border-linha bg-cabecalho px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.04em] text-faint first:border-t-0">{dataLonga(doDia[0].prazo)}</h3>
          <ul>{doDia.map((item) => itemDaLista(item))}</ul>
        </section>
      ))}
    </div>
  );

  const doDiaSelecionado = diaSelecionado ? porDia.get(diaSelecionado) ?? [] : [];
  const totalAtrasados = atrasadosAnteriores ? ("itens" in atrasadosAnteriores ? atrasadosAnteriores.itens.length : atrasadosAnteriores.total) : 0;
  const resumoAtrasados = <span>
    <strong className="font-semibold">{totalAtrasados} {totalAtrasados === 1 ? "item atrasado" : "itens atrasados"}</strong>
    {totalAtrasados === 1 ? " de meses anteriores continua aberto." : " de meses anteriores continuam abertos."}
  </span>;

  return <div className="w-full max-w-[1240px]">
    <div className="mb-6 flex min-h-10 flex-wrap items-end justify-between gap-4"><h1 className="text-2xl">Agenda</h1></div>

    {filtrosUi}
    {atrasadosAnteriores && totalAtrasados > 0 && ("itens" in atrasadosAnteriores ? (
      <details className="mb-4 overflow-hidden rounded-controle border border-critico/25 bg-critico-cl">
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-[13.5px] text-critico">
          {resumoAtrasados}
          <span className="font-semibold underline underline-offset-2">Ver atrasados</span>
        </summary>
        <ul aria-label="Atrasados de meses anteriores" className="border-t border-critico/25 bg-branco">
          {atrasadosAnteriores.itens.map((item) => itemDaLista(item, true))}
        </ul>
      </details>
    ) : (
      <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-controle border border-critico/25 bg-critico-cl px-4 py-2.5 text-[13.5px] text-critico">
        {resumoAtrasados}
        <Link href={atrasadosAnteriores.href} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2 md:min-h-8">Ver atrasados</Link>
      </div>
    ))}

    <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
      <Link href={href({ data: anterior })} aria-label="Mês anterior" className={`${classeNavegacao} ${tamanhoNavegacao}`}>{SETA_ESQUERDA}</Link>
      <Link href={href({ data: proximo })} aria-label="Próximo mês" className={`${classeNavegacao} ${tamanhoNavegacao}`}>{SETA_DIREITA}</Link>
      <h2 className={`order-first w-full min-w-[170px] text-lg font-semibold ${posicaoDoMes}`}>{nomesMeses[atual.mes]} {atual.ano}</h2>
      <Link href={href({ data: hojeCivil })} className={botaoSecundario}>Hoje</Link>
      <span className="flex-1" />
      <div role="group" aria-label="Visualização" className={`hidden overflow-hidden rounded-controle border border-linha-forte bg-branco ${mostraControles}`}>
        {([["mes", "Mês"], ["lista", "Lista"]] as const).map(([valor, rotulo]) => (
          <Link key={valor} href={href({ visao: valor })} aria-current={visao === valor ? "true" : undefined} className={`inline-flex h-9 items-center px-3.5 text-[13px] hover:bg-papel hover:text-ink ${visao === valor ? "bg-selecionado font-semibold text-ink" : "font-medium text-cinza"}`}>{rotulo}</Link>
        ))}
      </div>
    </div>

    <div className={`grid gap-6 ${visao === "mes" ? colunasDoMes : ""}`}>
      <div className="min-w-0">
        {visao === "mes" && <div className={`hidden overflow-hidden rounded-cartao border border-linha bg-branco ${mostraCalendario}`}>
          <div className="grid grid-cols-7 border-b border-linha bg-cabecalho text-xs font-semibold text-cinza">{semana.map(d => <div key={d} className="px-2.5 py-2">{d}</div>)}</div>
          <div className="grid grid-cols-7">{celulas.map((dia, i) => {
            // Dias do mês anterior e do seguinte, com o número esmaecido, como no protótipo; os prazos deles ficam no mês deles.
            if (dia < 1 || dia > quantidadeDias) return <div key={`vazio-${i}`} className="min-h-[118px] border-r border-t border-linha bg-cabecalho/60 p-1.5 [&:nth-child(-n+7)]:border-t-0 [&:nth-child(7n)]:border-r-0"><span aria-hidden="true" className="grid size-6 place-items-center text-[12.5px] font-medium tabular-nums text-faint">{new Date(Date.UTC(atual.ano, atual.mes, dia)).getUTCDate()}</span></div>;
            const data = new Date(Date.UTC(atual.ano, atual.mes, dia)); const doDia = porDia.get(dia) ?? []; const hojeCell = data.getTime() === hojeCivil.getTime();
            return <div key={dia} className={`flex min-h-[118px] min-w-0 flex-col gap-[3px] border-r border-t border-linha p-1.5 pb-2 [&:nth-child(-n+7)]:border-t-0 [&:nth-child(7n)]:border-r-0 ${diaSelecionado === dia ? "ring-2 ring-inset ring-azul" : ""}`}>
              <Link href={href({ dia })} aria-label={`Ver o dia ${dia}`} className={`mb-0.5 grid size-6 place-items-center rounded-full text-[12.5px] tabular-nums hover:bg-papel ${hojeCell ? "bg-tinta font-semibold text-branco hover:bg-tinta" : "font-medium text-ink"}`}>{dia}</Link>
              {doDia.slice(0, 3).map(item => {
                const classe = classeDe(item);
                const estilo = `block truncate rounded-selo px-1.5 py-[3px] text-xs leading-tight ${COR_ITEM_AGENDA[classe]}`;
                const hora = formatarHoraVisita(item.horaVisitaMinutos);
                const titulo = hora ? `${hora} ${tituloDoEvento(item)}` : tituloDoEvento(item);
                const contexto = item.tipo ? `${rotuloDoEvento(item)} · ${item.projeto.cliente.razaoSocial}` : item.projeto.cliente.razaoSocial;
                return item.projetada
                  ? <div key={`${item.tipo}:${item.id}`} className={estilo} title={`${titulo} — Tarefa recorrente`}>{iconeDoItem(item)}{titulo}</div>
                  : <Link key={`${item.tipo}:${item.id}`} href={enderecoDoEvento(item)} title={`${titulo} — ${contexto}`} className={`${estilo} hover:brightness-95`}>{iconeDoItem(item)}{titulo}</Link>;
              })}
              {doDia.length > 3 && <Link href={href({ dia })} className="px-1.5 text-xs font-medium text-azul-esc hover:underline">+{doDia.length - 3} mais</Link>}
            </div>;
          })}</div>
        </div>}

        {/* No celular, e na visualização em lista, os prazos aparecem agrupados por dia. */}
        {itens.length > 0 && <div className={visao === "mes" ? ocultaLista : ""}>{listaPorDia}</div>}
        {itens.length === 0 && <p className="mt-2 rounded-cartao border border-linha bg-branco px-5 py-10 text-center text-sm text-cinza">Nenhum prazo neste mês.</p>}

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-cinza">
          {([["atrasado", "Atrasado"], ["proximo", `Vence em até ${diasAmareloAte} ${diasAmareloAte === 1 ? "dia" : "dias"}`], ["prazo", "No prazo"], ["conferencia", "Em conferência"], ["visita", "Visita ou reunião"], ["futura", "Próxima ocorrência de tarefa recorrente"]] as const).map(([classe, rotulo]) => (
            <span key={classe} className="inline-flex items-center gap-1.5"><i aria-hidden="true" className={`inline-block size-3 rounded-[3px] ${COR_ITEM_AGENDA[classe].replace("line-through", "")}`} />{rotulo}</span>
          ))}
        </div>
      </div>

      {visao === "mes" && <div className={`hidden ${mostraCalendario}`}>
        <Cartao titulo={diaSelecionado ? dataLonga(new Date(Date.UTC(atual.ano, atual.mes, diaSelecionado))) : "Dia"} semMargem>
          {!diaSelecionado ? <p className="px-5 py-7 text-center text-[13.5px] text-cinza">Selecione um dia no calendário para ver os prazos.</p>
            : doDiaSelecionado.length === 0 ? <p className="px-5 py-7 text-center text-[13.5px] text-cinza">Nenhum prazo neste dia.</p>
            : <ul>{doDiaSelecionado.map((item) => itemDaLista(item))}</ul>}
        </Cartao>
      </div>}
    </div>
  </div>;
}
