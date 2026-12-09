/**
 * Fase 5.3 — trilha de etapas, tabela de etapas e atualizações do projeto no portal do cliente
 * (protótipos cliente/01-painel e cliente/02-projetos). Só apresentação: os dados chegam de
 * `carregarPainelPortal` e `buscarProjetoPortal`, já limitados pelas funções do banco.
 */
import { formatarDataHoraBrasilia } from "@/lib/datas";
import { ROTULO_SELO, type Atualizacao, type Etapa, type Selo, type SituacaoEtapa, type TrilhaDeEtapas } from "@/lib/etapas-portal-regras";
import { Avatar } from "@/ui/cartao";

const ESTILO_SELO: Record<Selo, string> = {
  EMPRESA: "bg-ambar-cl text-ambar",
  MULTIPLUS: "bg-azul-cl text-azul-esc",
  ORGAO: "bg-lilas-cl text-lilas",
};

const ANEL_ATUAL: Record<Selo, string> = {
  EMPRESA: "border-ponto-espera ring-ambar-cl",
  MULTIPLUS: "border-azul-esc ring-azul-cl",
  ORGAO: "border-lilas ring-lilas-cl",
};

const ESTILO_SITUACAO: Record<SituacaoEtapa, string> = {
  "Concluída": "bg-verde-cl text-verde-esc",
  "Com a sua empresa": ESTILO_SELO.EMPRESA,
  "No órgão": ESTILO_SELO.ORGAO,
  "Em andamento": ESTILO_SELO.MULTIPLUS,
  "A seguir": "bg-papel text-cinza",
};

const dia = (valor: Date) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" }).format(valor);

export function SeloEtapa({ selo }: { selo: Selo }) {
  return (
    <span className={`inline-block rounded-selo px-2 py-px font-[family-name:var(--font-interface)] text-xs font-semibold ${ESTILO_SELO[selo]}`}>
      {ROTULO_SELO[selo]}
    </span>
  );
}

function Passo({ etapa, primeiro }: { etapa: Etapa; primeiro: boolean }) {
  const concluida = etapa.status === "CONCLUIDO";
  const anel = etapa.atual && etapa.selo ? `border-[3px] ring-4 ${ANEL_ATUAL[etapa.selo]}` : "";
  return (
    <li
      aria-current={etapa.atual ? "step" : undefined}
      className="relative flex min-w-0 items-start gap-3 pb-3 last:pb-0 md:flex-1 md:flex-col md:items-center md:gap-0 md:pb-0 md:text-center"
    >
      {/* Linha que liga ao passo anterior: vertical no celular, horizontal no desktop. */}
      {!primeiro && (
        <span aria-hidden="true" className={`absolute left-[10px] top-[-12px] h-3 w-[3px] md:left-[-50%] md:right-1/2 md:top-[10px] md:h-[3px] md:w-auto ${concluida || etapa.atual ? "bg-azul-esc" : "bg-linha"}`} />
      )}
      <span
        aria-hidden="true"
        className={`relative z-[1] grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full ${concluida ? "bg-azul-esc text-branco" : `border-[3px] border-linha-forte bg-branco ${anel}`}`}
      >
        {concluida && <svg viewBox="0 0 12 12" className="h-3 w-3 fill-none stroke-current stroke-2"><path d="m2.5 6.2 2.3 2.3 4.7-4.9" /></svg>}
      </span>
      <span className={`min-w-0 break-words text-[12.5px] leading-tight md:mt-2 md:px-1 ${etapa.atual ? "font-semibold text-ink" : "text-cinza"}`}>
        {etapa.nome}
        <span className="sr-only">{concluida ? " (concluída)" : etapa.atual ? " (etapa atual)" : ""}</span>
      </span>
    </li>
  );
}

function EtapaAtual({ trilha, rotulo, avisarConcluidas }: { trilha: TrilhaDeEtapas; rotulo: string; avisarConcluidas: boolean }) {
  const atual = trilha.atual;
  if (!atual) return avisarConcluidas ? <p className="mt-3 text-[13px] text-cinza">Todas as etapas foram concluídas.</p> : null;
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-controle border border-linha bg-papel px-3 py-2.5 text-[13px]">
      <span className="text-cinza">{rotulo}</span>
      <strong className="min-w-0 break-words font-semibold text-ink">{atual.nome}</strong>
      {atual.selo && <SeloEtapa selo={atual.selo} />}
      {atual.responsavelNome && <span className="min-w-0 break-words text-cinza">com {atual.responsavelNome}</span>}
      {atual.prazo && <span className="tabular-nums text-cinza">prevista para {dia(atual.prazo)}</span>}
    </p>
  );
}

/**
 * Trilha do cartão do Painel e do detalhe. Mais de 6 etapas viram contagem com barra. Sem `avisarConcluidas` (cartão da
 * página Projetos, como no protótipo), o projeto com tudo concluído fica só com a trilha.
 */
export function TrilhaDoProjeto({ trilha, avisarConcluidas = true }: { trilha: TrilhaDeEtapas; avisarConcluidas?: boolean }) {
  if (trilha.modo === "vazia") return <p className="text-[13px] text-cinza">Etapas ainda não definidas.</p>;
  if (trilha.modo === "resumo") {
    const percentual = Math.round((trilha.concluidas / trilha.total) * 100);
    return (
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
          <span className="font-semibold text-ink">{trilha.concluidas} de {trilha.total} entregas concluídas</span>
          <div
            className="h-1.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-linha"
            role="progressbar" aria-label="Entregas concluídas" aria-valuemin={0} aria-valuemax={trilha.total} aria-valuenow={trilha.concluidas}
          >
            <span className="block h-full bg-azul-esc" style={{ width: `${percentual}%` }} />
          </div>
          <span className="tabular-nums text-cinza">{percentual}%</span>
        </div>
        <EtapaAtual trilha={trilha} rotulo="Em andamento:" avisarConcluidas={avisarConcluidas} />
      </div>
    );
  }
  return (
    <div>
      <ol aria-label="Etapas" className="flex flex-col md:flex-row">
        {trilha.etapas.map((etapa, indice) => <Passo key={etapa.id} etapa={etapa} primeiro={indice === 0} />)}
      </ol>
      <EtapaAtual trilha={trilha} rotulo="Etapa atual:" avisarConcluidas={avisarConcluidas} />
    </div>
  );
}

/** Tabela de etapas do detalhe. Vira lista no celular. `compacta`: a do cartão da página Projetos (protótipo cliente/02-projetos). */
export function TabelaDeEtapas({ trilha, compacta = false }: { trilha: TrilhaDeEtapas; compacta?: boolean }) {
  if (trilha.total === 0) return <p className={`${compacta ? "px-3 py-3 text-[13px]" : "px-5 py-6 text-sm"} text-cinza`}>Etapas ainda não definidas.</p>;
  if (compacta) return <TabelaCompacta trilha={trilha} />;
  const quando = (etapa: Etapa) => etapa.status === "CONCLUIDO"
    ? (etapa.concluidaEm ? `Concluída em ${dia(etapa.concluidaEm)}` : "")
    : (etapa.prazo ? `Prevista para ${dia(etapa.prazo)}` : "Sem data prevista");
  return (
    <>
      <ol className="md:hidden">
        {trilha.etapas.map((etapa, indice) => (
          <li key={etapa.id} className="border-t border-linha px-5 py-3 first:border-t-0">
            <div className="flex items-start justify-between gap-3">
              <p className={`min-w-0 break-words text-sm ${etapa.atual ? "font-semibold" : ""}`}><span className="tabular-nums text-faint">{indice + 1}.</span> {etapa.nome}</p>
              <span className={`shrink-0 rounded-selo px-2 py-px text-xs font-semibold ${ESTILO_SITUACAO[etapa.situacao]}`}>{etapa.situacao}</span>
            </div>
            {quando(etapa) && <p className="mt-1 text-xs tabular-nums text-cinza">{quando(etapa)}</p>}
          </li>
        ))}
      </ol>
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="bg-cabecalho text-xs text-cinza">
          <tr><th scope="col" className="px-5 py-2 font-medium">Etapa</th><th scope="col" className="px-5 py-2 font-medium">Situação</th><th scope="col" className="px-5 py-2 font-medium">Data</th></tr>
        </thead>
        <tbody>
          {trilha.etapas.map((etapa, indice) => (
            <tr key={etapa.id} className="border-t border-linha">
              <td className={`break-words px-5 py-3 ${etapa.atual ? "font-semibold" : ""}`}><span className="tabular-nums text-faint">{indice + 1}.</span> {etapa.nome}</td>
              <td className="px-5 py-3"><span className={`whitespace-nowrap rounded-selo px-2 py-px text-xs font-semibold ${ESTILO_SITUACAO[etapa.situacao]}`}>{etapa.situacao}</span></td>
              <td className="px-5 py-3 tabular-nums text-cinza">{quando(etapa)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/**
 * Tabela do cartão aberto da página Projetos, como no protótipo: linhas baixas, sem numeração, "Concluída" em texto verde
 * e as etapas que ainda não começaram em cinza claro. Com mais de 6 etapas, a coluna vira "Entrega".
 */
function TabelaCompacta({ trilha }: { trilha: TrilhaDeEtapas }) {
  const rotulo = trilha.modo === "resumo" ? "Entrega" : "Etapa";
  const quando = (etapa: Etapa) => etapa.status === "CONCLUIDO"
    ? (etapa.concluidaEm ? `Concluída em ${dia(etapa.concluidaEm)}` : "")
    : (etapa.prazo ? `Prevista para ${dia(etapa.prazo)}` : "Sem data prevista");
  const aSeguir = (etapa: Etapa) => etapa.situacao === "A seguir";
  const situacao = (etapa: Etapa) => etapa.situacao === "Concluída"
    ? <span className="font-medium text-verde-esc">Concluída</span>
    : aSeguir(etapa)
      ? <span className="text-faint">A seguir</span>
      : <span className={`inline-block rounded-selo px-2 py-px text-xs font-semibold ${ESTILO_SITUACAO[etapa.situacao]}`}>{etapa.situacao}</span>;
  const nome = (etapa: Etapa) => `break-words ${etapa.atual ? "font-semibold text-ink" : aSeguir(etapa) ? "text-faint" : "text-ink"}`;
  return (
    <>
      <ul className="text-[13px] md:hidden">
        {trilha.etapas.map((etapa) => (
          <li key={etapa.id} className="border-t border-linha px-3 py-2.5 first:border-t-0">
            <div className="flex items-start justify-between gap-3">
              <p className={`min-w-0 ${nome(etapa)}`}>{etapa.nome}</p>
              <span className="shrink-0">{situacao(etapa)}</span>
            </div>
            {quando(etapa) && <p className="mt-0.5 text-xs tabular-nums text-cinza">{quando(etapa)}</p>}
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-left text-[13px] md:table">
        <thead className="bg-cabecalho text-[11.5px] text-cinza">
          <tr>
            <th scope="col" className="px-2.5 py-2 font-semibold">{rotulo}</th>
            <th scope="col" className="px-2.5 py-2 font-semibold">Situação</th>
            <th scope="col" className="px-2.5 py-2 font-semibold">Data</th>
          </tr>
        </thead>
        <tbody>
          {trilha.etapas.map((etapa) => (
            <tr key={etapa.id} className="border-t border-linha align-top">
              <td className={`px-2.5 py-2 ${nome(etapa)}`}>{etapa.nome}</td>
              <td className="px-2.5 py-2">{situacao(etapa)}</td>
              <td className="px-2.5 py-2 tabular-nums text-cinza">{quando(etapa)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Uma atualização: o comentário marcado mostra autor e texto; os eventos, a frase da seção 4.2. */
export function ItemDeAtualizacao({ atualizacao, compacto = false }: { atualizacao: Atualizacao; compacto?: boolean }) {
  const quando = <time className="tabular-nums">{formatarDataHoraBrasilia(atualizacao.em)}</time>;
  if (atualizacao.tipo === "COMENTARIO") {
    return (
      <div className="flex min-w-0 gap-3">
        <Avatar nome={atualizacao.titulo} />
        <div className="min-w-0 flex-1 text-[13px]">
          <p className="text-xs text-cinza"><strong className="font-semibold text-ink">{atualizacao.titulo}</strong> · {quando}</p>
          <p className={`mt-0.5 whitespace-pre-wrap break-words leading-6 text-ink ${compacto ? "line-clamp-3" : ""}`}>{atualizacao.texto}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 gap-3 text-[13px]">
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center">
        <span className="h-2.5 w-2.5 rounded-full border-2 border-azul-esc bg-branco" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-cinza">{quando}</p>
        <p className="mt-0.5 break-words font-semibold text-ink">{atualizacao.titulo}</p>
      </div>
    </div>
  );
}

export function ListaDeAtualizacoes({ atualizacoes }: { atualizacoes: Atualizacao[] }) {
  if (atualizacoes.length === 0) return <p className="px-5 py-6 text-sm text-cinza">Nenhuma atualização ainda.</p>;
  return (
    <ol>
      {atualizacoes.map((atualizacao, indice) => (
        <li key={`${atualizacao.tipo}-${atualizacao.em.getTime()}-${indice}`} className="border-t border-linha px-5 py-3 first:border-t-0">
          <ItemDeAtualizacao atualizacao={atualizacao} />
        </li>
      ))}
    </ol>
  );
}
