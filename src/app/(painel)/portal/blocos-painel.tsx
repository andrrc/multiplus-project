/**
 * Fase 5.3b-1 — blocos do Painel completo do cliente (protótipo cliente/01-painel; docs/analises/fase5-3b-painel-do-cliente.md):
 * situação geral, "Precisa de vocês", linha do tempo e consultores. Só apresentação: os dados chegam prontos de
 * `carregarPainelPortal`, que os lê pelas funções do portal no banco.
 */
import Link from "next/link";
import { formatarDataCadastro } from "@/lib/datas";
import type { Selo } from "@/lib/etapas-portal-regras";
import { linkWhatsApp } from "@/lib/instrucoes-regras";
import {
  descreverResponsavel, limitarLinhaDoTempo, NOTA_PRECISA_DE_VOCES, rotuloDaPendencia, textosDaSituacao,
  type ConsultorEntrada, type Pendencia, type SituacaoGeral,
} from "@/lib/painel-cliente-regras";
import type { LinhaEntrega, LinhaVencimento } from "@/lib/relatorio-cliente-regras";
import { SeloEtapa } from "./trilha-etapas";

const diaCurto = (data: Date) => formatarDataCadastro(data).slice(0, 5);
const dia = (data: Date) => formatarDataCadastro(data);

const COR_QUADRO: Record<"EMPRESA" | "MULTIPLUS" | "ORGAO", string> = {
  EMPRESA: "text-ambar",
  MULTIPLUS: "text-azul-esc",
  ORGAO: "text-lilas",
};

function AnelEmDia({ percentual }: { percentual: number | null }) {
  const valor = percentual ?? 0;
  return (
    <span
      role="img"
      aria-label={percentual === null ? "Sem obrigações em aberto" : `${valor}% das obrigações em dia`}
      className="grid size-[72px] shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(var(--verde) ${valor * 3.6}deg, var(--linha) 0)` }}
    >
      <span className="grid size-[56px] place-items-center rounded-full bg-branco text-[15px] font-semibold tabular-nums text-ink">
        {percentual === null ? "—" : `${valor}%`}
      </span>
    </span>
  );
}

export function SituacaoGeralDoPainel({ situacao }: { situacao: SituacaoGeral }) {
  const textos = textosDaSituacao(situacao);
  return (
    <section aria-labelledby="situacao-titulo" className="mb-6 rounded-cartao border border-linha bg-branco px-5 py-5 sm:px-6">
      <h2 id="situacao-titulo" className="sr-only">Situação geral</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <AnelEmDia percentual={situacao.percentual} />
        <div className="min-w-0 flex-1 basis-[220px]">
          <p className="text-lg font-semibold">{textos.titulo}</p>
          <p className="mt-0.5 text-[13px] text-cinza">{textos.frase}</p>
        </div>
      </div>
      <div className="mt-5">
      <h3 className="text-xs font-semibold text-cinza">Pendências em aberto, por responsável</h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        {textos.quadros.map((quadro) => (
          <li key={quadro.chave} className="min-w-0 rounded-controle border border-linha px-4 py-3">
            <p className="text-[12.5px] text-cinza">{quadro.rotulo}</p>
            <p className="mt-0.5">
              <span className={`text-2xl font-semibold tabular-nums ${quadro.numero > 0 ? COR_QUADRO[quadro.chave] : "text-ink"}`}>{quadro.numero}</span>{" "}
              <span className="text-[13px] text-cinza">{quadro.texto}</span>
            </p>
          </li>
        ))}
      </ul>
      </div>
    </section>
  );
}

const ESTILO_SITUACAO: Record<Pendencia["situacao"]["tipo"], string> = {
  atrasado: "bg-critico-cl text-critico",
  hoje: "bg-ambar-cl text-ambar",
  em: "bg-verde-cl text-verde-esc",
  enviado: "bg-azul-cl text-azul-esc",
  orgao: "bg-lilas-cl text-lilas",
  "sem-prazo": "bg-papel text-cinza",
};

export function PrecisaDeVoces({ pendencias, mostrarUnidade }: { pendencias: Pendencia[]; mostrarUnidade: boolean }) {
  return (
    <section aria-labelledby="precisa-titulo" className="mb-6 rounded-cartao border border-linha bg-branco">
      <div className="flex items-center gap-2 border-b border-linha px-5 py-3">
        <h2 id="precisa-titulo" className="text-base font-semibold">Precisa de vocês</h2>
        <span className="rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-cinza">{pendencias.length}</span>
      </div>
      {pendencias.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-cinza">Nada pendente com a sua empresa.</p>
      ) : (
        <ul>
          {pendencias.map((pendencia) => (
            <li key={`${pendencia.tipo}-${pendencia.id}`} className="grid gap-x-4 gap-y-1 border-t border-linha px-5 py-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">{pendencia.nome}</p>
                <p className="break-words text-xs text-cinza">{descreverResponsavel(pendencia, mostrarUnidade)}</p>
                <p className="break-words text-xs text-faint">{pendencia.projeto}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {pendencia.prazo && <span className="text-[13px] tabular-nums text-ink">{dia(pendencia.prazo)}</span>}
                <span className={`rounded-selo px-2 py-px text-xs font-semibold ${ESTILO_SITUACAO[pendencia.situacao.tipo]}`}>{rotuloDaPendencia(pendencia.situacao)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-linha px-5 py-3 text-xs text-cinza">{NOTA_PRECISA_DE_VOCES}</p>
    </section>
  );
}

function BlocoLinhaDoTempo({ id, titulo, vazio, maisHref, children, restantes }: {
  id: string; titulo: string; vazio: string; maisHref: string; children: React.ReactNode[]; restantes: number;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-cartao border border-linha bg-branco px-5 py-4">
      <h2 id={id} className="text-base font-semibold">{titulo}</h2>
      {children.length === 0 ? (
        <p className="mt-2 text-[13px] text-cinza">{vazio}</p>
      ) : (
        <ol className="mt-2 divide-y divide-linha">{children}</ol>
      )}
      {restantes > 0 && (
        <Link href={maisHref} className="mt-2 inline-block text-[13px] text-azul-esc underline">e mais {restantes} no relatório</Link>
      )}
    </section>
  );
}

function SeloOuNada({ selo }: { selo: Selo | null }) {
  return selo ? <SeloEtapa selo={selo} /> : null;
}

export function LinhaDoTempo({ proximos, feitos, mostrarUnidade, hrefRelatorio }: {
  proximos: LinhaVencimento[]; feitos: LinhaEntrega[]; mostrarUnidade: boolean; hrefRelatorio: (secao: string) => string;
}) {
  const vindo = limitarLinhaDoTempo(proximos);
  const feito = limitarLinhaDoTempo(feitos);
  const unidade = (valor: string | null) => (mostrarUnidade && valor ? ` · ${valor}` : "");
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <BlocoLinhaDoTempo id="proximos-titulo" titulo="Próximos 90 dias" vazio="Nenhum prazo nos próximos 90 dias." maisHref={hrefRelatorio("vencimentos")} restantes={vindo.restantes}>
        {vindo.itens.map((linha, indice) => (
          <li key={indice} className="grid grid-cols-[52px_minmax(0,1fr)] gap-2 py-2 text-[13px]">
            <span className="tabular-nums text-cinza">{diaCurto(linha.data)}</span>
            <span className="min-w-0">
              <span className="block break-words">{linha.item}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-cinza">
                <span className="break-words">{linha.projeto}{unidade(linha.unidade)}</span>
                <SeloOuNada selo={linha.comQuem} />
              </span>
            </span>
          </li>
        ))}
      </BlocoLinhaDoTempo>
      <BlocoLinhaDoTempo id="feito-titulo" titulo="Feito nos últimos 30 dias" vazio="Nenhuma entrega concluída nos últimos 30 dias." maisHref={hrefRelatorio("entregas")} restantes={feito.restantes}>
        {feito.itens.map((linha, indice) => (
          <li key={indice} className="grid grid-cols-[52px_minmax(0,1fr)] gap-2 py-2 text-[13px]">
            <span className="tabular-nums text-cinza">{diaCurto(linha.data)}</span>
            <span className="min-w-0">
              <span className="block break-words">{linha.etapa}</span>
              <span className="block break-words text-xs text-cinza">{linha.projeto}{unidade(linha.unidade)}</span>
            </span>
          </li>
        ))}
      </BlocoLinhaDoTempo>
    </div>
  );
}

const iniciais = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).map((parte) => parte[0]?.toLocaleUpperCase("pt-BR")).join("");

export function SeusConsultores({ consultores }: { consultores: ConsultorEntrada[] }) {
  return (
    <section aria-labelledby="consultores-titulo" className="rounded-cartao border border-linha bg-branco px-5 py-4">
      <h2 id="consultores-titulo" className="text-base font-semibold">Seus consultores</h2>
      {consultores.length === 0 ? (
        <p className="mt-1.5 text-[13px] text-cinza">Os consultores aparecem aqui quando a Múltiplus definir a equipe dos seus projetos.</p>
      ) : (
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">
          {consultores.map((consultor) => {
            const whatsapp = linkWhatsApp(consultor.telefone);
            return (
              <li key={`${consultor.geral}-${consultor.nome}-${consultor.email ?? ""}`} className="flex min-w-0 items-start gap-3 rounded-controle border border-linha px-4 py-3">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-tinta text-[13px] font-semibold text-branco">{iniciais(consultor.nome)}</span>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{consultor.nome}</p>
                  <p className="break-words text-xs text-cinza">{consultor.geral ? "Contato da Múltiplus" : consultor.cargo ?? "Consultor da Múltiplus"}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {consultor.email && (
                      <a href={`mailto:${consultor.email}`} className="inline-flex min-h-9 items-center rounded-controle border border-linha-forte px-3 text-[13px] font-medium text-azul-esc hover:bg-papel">
                        E-mail<span className="sr-only"> para {consultor.nome}</span>
                      </a>
                    )}
                    {whatsapp && (
                      <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center rounded-controle border border-linha-forte px-3 text-[13px] font-medium text-azul-esc hover:bg-papel">
                        WhatsApp<span className="sr-only"> de {consultor.nome} (abre em nova aba)</span>
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
