/**
 * Fase 5.3b-1 — blocos do Painel completo do cliente (protótipo cliente/01-painel; docs/analises/fase5-3b-painel-do-cliente.md):
 * situação geral, "Precisa de vocês", linha do tempo e consultores, com o visual do protótipo desde 11/12/2026. Só apresentação: os dados chegam prontos de
 * `carregarPainelPortal`, que os lê pelas funções do portal no banco.
 */
import Link from "next/link";
import { formatarDataCadastro } from "@/lib/datas";
import type { Selo } from "@/lib/etapas-portal-regras";
import { linkWhatsApp } from "@/lib/instrucoes-regras";
import {
  limitarLinhaDoTempo, metaDaPendencia, metaDoVencimento, NOTA_PRECISA_DE_VOCES, rotuloDaPendencia, textosDaSituacao,
  type ConsultorEntrada, type Pendencia, type SituacaoGeral,
} from "@/lib/painel-cliente-regras";
import type { LinhaEntrega, LinhaVencimento } from "@/lib/relatorio-cliente-regras";

const diaCurto = (data: Date) => formatarDataCadastro(data).slice(0, 5);
const dia = (data: Date) => formatarDataCadastro(data);

/** Quadros de "Pendências em aberto, por responsável", como no protótipo: fundo, borda e título na cor de quem está. */
const ESTILO_QUADRO: Record<"EMPRESA" | "MULTIPLUS" | "ORGAO", { caixa: string; titulo: string }> = {
  EMPRESA: { caixa: "border-ambar/30 bg-ambar-cl/60", titulo: "text-ambar" },
  MULTIPLUS: { caixa: "border-azul/20 bg-azul-cl/60", titulo: "text-azul-esc" },
  ORGAO: { caixa: "border-lilas/25 bg-lilas-cl/60", titulo: "text-lilas" },
};

function IconeQuadro({ chave }: { chave: "EMPRESA" | "MULTIPLUS" | "ORGAO" }) {
  const comum = { "aria-hidden": true, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, className: "size-[15px] shrink-0" };
  if (chave === "EMPRESA") return <svg {...comum}><path d="M3 21h18M5 21V7l7-4v18M19 21V11l-7-4" /><path d="M9 9v.01M9 13v.01M9 17v.01" /></svg>;
  if (chave === "MULTIPLUS") return <svg {...comum}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>;
  return <svg {...comum}><path d="M3 21h18M4 10h16M12 3 3 8h18zM6 10v8M10 10v8M14 10v8M18 10v8" /></svg>;
}

function AnelEmDia({ percentual }: { percentual: number | null }) {
  const valor = percentual ?? 0;
  // Como no protótipo, o que falta para 100% aparece em vermelho claro (as atrasadas); sem obrigações, o anel fica neutro.
  const resto = percentual === null ? "var(--linha)" : "var(--critico-cl)";
  return (
    <span
      role="img"
      aria-label={percentual === null ? "Sem obrigações em aberto" : `${valor}% das obrigações em dia`}
      className="grid size-24 shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(var(--verde) ${valor * 3.6}deg, ${resto} 0)` }}
    >
      <span className="grid size-[76px] place-items-center rounded-full bg-branco text-[22px] font-semibold tabular-nums text-ink">
        {percentual === null ? "—" : `${valor}%`}
      </span>
    </span>
  );
}

export function SituacaoGeralDoPainel({ situacao }: { situacao: SituacaoGeral }) {
  const textos = textosDaSituacao(situacao);
  return (
    <section aria-labelledby="situacao-titulo" className="mb-6 grid overflow-hidden rounded-cartao border border-linha bg-branco min-[1100px]:grid-cols-[330px_minmax(0,1fr)]">
      <h2 id="situacao-titulo" className="sr-only">Situação geral</h2>
      <div className="flex items-center gap-[18px] border-b border-linha px-5 py-5 sm:px-6 min-[1100px]:border-r min-[1100px]:border-b-0">
        <AnelEmDia percentual={situacao.percentual} />
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">{textos.titulo}</p>
          <p className="mt-1 text-[13px] leading-snug text-cinza">{textos.frase}</p>
        </div>
      </div>
      <div className="flex flex-col justify-center gap-3 px-5 py-[18px] sm:px-6">
        <h3 className="text-[13px] font-semibold text-cinza">Pendências em aberto, por responsável</h3>
        <ul className="grid gap-3 sm:grid-cols-3">
          {textos.quadros.map((quadro) => (
            <li key={quadro.chave} className={`min-w-0 rounded-controle border px-3.5 py-3 ${ESTILO_QUADRO[quadro.chave].caixa}`}>
              <p className={`flex items-center gap-1.5 text-[12.5px] font-semibold ${ESTILO_QUADRO[quadro.chave].titulo}`}><IconeQuadro chave={quadro.chave} />{quadro.rotulo}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{quadro.numero}</p>
              <p className="text-[12.5px] text-cinza">{quadro.texto}</p>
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
    <section aria-labelledby="precisa-titulo" className="rounded-cartao border border-linha bg-branco">
      <div className="flex items-center gap-2 rounded-t-cartao border-b border-linha bg-ambar-cl/40 px-5 py-3.5">
        <h2 id="precisa-titulo" className="text-base font-semibold">Precisa de vocês</h2>
        <span className="rounded-full bg-ambar-cl px-2 py-px text-xs font-semibold tabular-nums text-ambar">{pendencias.length}</span>
      </div>
      {pendencias.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-cinza">Nada pendente com a sua empresa.</p>
      ) : (
        <ul>
          {pendencias.map((pendencia) => (
            <li key={`${pendencia.tipo}-${pendencia.id}`} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-1.5 border-t border-linha px-5 py-[13px] first:border-t-0 md:grid-cols-[36px_minmax(0,1fr)_auto]">
              <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-ambar text-xs font-semibold text-branco">{iniciais(pendencia.responsavel || pendencia.cargo || "?")}</span>
              <div className="min-w-0">
                <p className="break-words font-medium">{pendencia.nome}</p>
                <p className="mt-0.5 break-words text-[12.5px] text-cinza">{metaDaPendencia(pendencia, mostrarUnidade)}</p>
              </div>
              <div className="col-start-2 flex flex-wrap items-center gap-2 text-[12.5px] tabular-nums text-cinza md:col-start-3 md:flex-col md:items-end md:gap-[3px]">
                {pendencia.prazo && <span>{dia(pendencia.prazo)}</span>}
                <span className={`rounded-selo px-2 py-px text-xs font-semibold ${ESTILO_SITUACAO[pendencia.situacao.tipo]}`}>{rotuloDaPendencia(pendencia.situacao)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="rounded-b-cartao border-t border-linha bg-cabecalho px-5 py-[11px] text-[12.5px] text-cinza">{NOTA_PRECISA_DE_VOCES}</p>
    </section>
  );
}

/** Cor do ponto na linha do tempo, como no protótipo: com quem está o item (âmbar, azul, lilás) e verde para o que foi feito. */
const COR_DO_PONTO: Record<Selo, string> = { EMPRESA: "bg-ambar", MULTIPLUS: "bg-azul-esc", ORGAO: "bg-lilas" };

function ItemDaLinha({ data, titulo, meta, cor }: { data: Date; titulo: string; meta: string; cor: string }) {
  return (
    <li className="group grid grid-cols-[58px_14px_minmax(0,1fr)] gap-2.5 py-2">
      <span className="pt-px text-right text-[12.5px] font-semibold tabular-nums text-ink">{diaCurto(data)}</span>
      <span aria-hidden="true" className="relative">
        <span className="absolute top-0 -bottom-[18px] left-1.5 w-0.5 bg-linha group-last:hidden" />
        <span className={`absolute top-1 left-0.5 size-2.5 rounded-full ring-[3px] ring-branco ${cor}`} />
      </span>
      <span className="min-w-0">
        <span className="block break-words text-[13.5px] font-medium">{titulo}</span>
        {meta && <span className="block break-words text-[12.5px] text-cinza">{meta}</span>}
      </span>
    </li>
  );
}

function CartaoLinhaDoTempo({ id, titulo, vazio, maisHref, children, restantes }: {
  id: string; titulo: string; vazio: string; maisHref: string; children: React.ReactNode[]; restantes: number;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-cartao border border-linha bg-branco">
      <h2 id={id} className="border-b border-linha px-5 py-3.5 text-base font-semibold">{titulo}</h2>
      {children.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-cinza">{vazio}</p>
      ) : (
        <ol className="px-5 pt-1.5 pb-3.5">{children}</ol>
      )}
      {restantes > 0 && (
        <p className="border-t border-linha px-5 py-3">
          <Link href={maisHref} className="text-[13px] text-azul-esc underline">e mais {restantes} no relatório</Link>
        </p>
      )}
    </section>
  );
}

export function ProximosNoventaDias({ proximos, mostrarUnidade, maisHref }: { proximos: LinhaVencimento[]; mostrarUnidade: boolean; maisHref: string }) {
  const vindo = limitarLinhaDoTempo(proximos);
  return (
    <CartaoLinhaDoTempo id="proximos-titulo" titulo="Próximos 90 dias" vazio="Nenhum prazo nos próximos 90 dias." maisHref={maisHref} restantes={vindo.restantes}>
      {vindo.itens.map((linha, indice) => (
        <ItemDaLinha key={indice} data={linha.data} titulo={linha.item} meta={metaDoVencimento(linha, mostrarUnidade)} cor={linha.comQuem ? COR_DO_PONTO[linha.comQuem] : "bg-faint"} />
      ))}
    </CartaoLinhaDoTempo>
  );
}

export function FeitoNosUltimos30Dias({ feitos, mostrarUnidade, maisHref }: { feitos: LinhaEntrega[]; mostrarUnidade: boolean; maisHref: string }) {
  const feito = limitarLinhaDoTempo(feitos);
  return (
    <CartaoLinhaDoTempo id="feito-titulo" titulo="Feito nos últimos 30 dias" vazio="Nenhuma entrega concluída nos últimos 30 dias." maisHref={maisHref} restantes={feito.restantes}>
      {feito.itens.map((linha, indice) => (
        <ItemDaLinha key={indice} data={linha.data} titulo={linha.etapa} meta={[linha.projeto, mostrarUnidade ? linha.unidade : null].filter(Boolean).join(" · ")} cor="bg-verde" />
      ))}
    </CartaoLinhaDoTempo>
  );
}

const iniciais = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).map((parte) => parte[0]?.toLocaleUpperCase("pt-BR")).join("");

export function SeusConsultores({ consultores }: { consultores: ConsultorEntrada[] }) {
  const botao = "inline-flex min-h-9 items-center rounded-controle border border-linha-forte px-3 text-[13px] font-medium text-azul-esc hover:bg-papel";
  return (
    <section aria-labelledby="consultores-titulo" className="rounded-cartao border border-linha bg-branco">
      <h2 id="consultores-titulo" className="border-b border-linha px-5 py-3.5 text-base font-semibold">Seus consultores</h2>
      {consultores.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-cinza">Os consultores aparecem aqui quando a Múltiplus definir a equipe dos seus projetos.</p>
      ) : (
        <ul>
          {consultores.map((consultor) => {
            const whatsapp = linkWhatsApp(consultor.telefone);
            return (
              <li key={`${consultor.geral}-${consultor.nome}-${consultor.email ?? ""}`} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-3 border-t border-linha px-5 py-4 first:border-t-0">
                <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-tinta text-[13px] font-semibold text-branco">{iniciais(consultor.nome)}</span>
                <div className="min-w-0">
                  <p className="break-words font-semibold">{consultor.nome}</p>
                  <p className="break-words text-[12.5px] text-cinza">{consultor.geral ? "Contato da Múltiplus" : consultor.cargo ?? "Consultor da Múltiplus"}</p>
                </div>
                {(consultor.email || whatsapp) && (
                  <div className="col-start-2 mt-1.5 flex flex-wrap gap-2">
                    {consultor.email && (
                      <a href={`mailto:${consultor.email}`} className={botao}>
                        E-mail<span className="sr-only"> para {consultor.nome}</span>
                      </a>
                    )}
                    {whatsapp && (
                      <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={botao}>
                        WhatsApp<span className="sr-only"> de {consultor.nome} (abre em nova aba)</span>
                      </a>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
