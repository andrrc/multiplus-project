/**
 * Fase 5.4 — Relatórios do cliente (protótipo cliente/03-relatorios). Montagem (período, unidade e seções),
 * prévia em folha A4, Baixar PDF (gerado no servidor com os mesmos dados) e Imprimir, e o histórico dos resumos
 * mensais. Os dados vêm de `montarRelatorioCliente`, a mesma função da rota do PDF; esta página não amplia nada.
 * Conteúdo comum a `/portal/relatorios` e ao "Ver como o cliente" (Fase 5.5).
 */
import Link from "next/link";
import type { ContextoUsuario } from "@/lib/prisma-app";
import type { RotasPortal } from "@/lib/portal-filtro-projetos";
import { formatarDataCadastro } from "@/lib/datas";
import { ROTULO_SELO, type Selo } from "@/lib/etapas-portal-regras";
import { listarResumosMensaisDoCliente, montarRelatorioCliente, type RelatorioCliente } from "@/lib/relatorio-cliente";
import {
  interpretarPeriodo, interpretarSecoes, opcoesDePeriodo, rodapeDoRelatorio, rotuloDoMes, ROTULO_SECAO, SECOES_RELATORIO, type SecaoRelatorio,
} from "@/lib/relatorio-cliente-regras";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Vazio } from "@/ui/lista";
import { descreverResponsavel, rotuloDaPendencia, textosDaSituacao } from "@/lib/painel-cliente-regras";
import { BotaoImprimir, FormularioMontagem } from "./acoes-relatorio";

const dia = (data: Date) => formatarDataCadastro(data);
const diaCurto = (data: Date) => formatarDataCadastro(data).slice(0, 5);

const ESTILO_SELO: Record<Selo, string> = {
  EMPRESA: "bg-ambar-cl text-ambar",
  MULTIPLUS: "bg-azul-cl text-azul-esc",
  ORGAO: "bg-lilas-cl text-lilas",
};

function Selo({ selo }: { selo: Selo | null }) {
  if (!selo) return <span className="text-cinza">—</span>;
  return <span className={`inline-block rounded-selo px-1.5 py-px text-[11px] font-semibold ${ESTILO_SELO[selo]}`}>{ROTULO_SELO[selo]}</span>;
}

/** Só a folha sai na impressão: o resto da tela (menu, montagem, histórico) fica invisível. */
const CSS_IMPRESSAO = `
@page { size: A4; margin: 12mm; }
@media print {
  body * { visibility: hidden !important; }
  #folha-relatorio, #folha-relatorio * { visibility: visible !important; }
  #folha-relatorio { position: absolute; inset: 0 auto auto 0; width: 100%; border: 0 !important; box-shadow: none !important; }
}`;

function TituloSecao({ numero, secao }: { numero: number; secao: SecaoRelatorio }) {
  return <h3 className="mb-2 mt-6 border-b border-linha pb-1.5 text-[15px] font-semibold first:mt-0">{numero}. {ROTULO_SECAO[secao]}</h3>;
}

function SemItens({ children }: { children: string }) {
  return <p className="text-[13px] text-cinza">{children}</p>;
}

function SecaoProjetos({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.projetos.length === 0) return <SemItens>Nenhum projeto em andamento.</SemItens>;
  return (
    <>
      <ul className="divide-y divide-linha text-[13px] md:hidden">
        {relatorio.projetos.map((linha, indice) => (
          <li key={indice} className="py-2">
            <p className="break-words font-semibold">{linha.nome}</p>
            <p className="break-words text-cinza">{linha.etapa}{relatorio.mostrarUnidade && linha.unidade ? ` · ${linha.unidade}` : ""}</p>
            <p className="mt-1 flex flex-wrap items-center gap-2"><Selo selo={linha.comQuem} /><span className="tabular-nums text-cinza">{linha.prazo ? dia(linha.prazo) : "Sem previsão"}</span></p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full table-fixed text-left text-[12.5px] md:table">
        <thead className="text-xs text-cinza">
          <tr>
            <th scope="col" className="w-[30%] py-1.5 pr-2 font-medium">Projeto</th>
            {relatorio.mostrarUnidade && <th scope="col" className="py-1.5 pr-2 font-medium">Unidade</th>}
            <th scope="col" className="py-1.5 pr-2 font-medium">Etapa atual</th>
            <th scope="col" className="w-[19%] py-1.5 pr-2 font-medium">Com quem</th>
            <th scope="col" className="w-[13%] py-1.5 font-medium">Prazo</th>
          </tr>
        </thead>
        <tbody>
          {relatorio.projetos.map((linha, indice) => (
            <tr key={indice} className="border-t border-linha align-top">
              <td className="break-words py-2 pr-2 font-medium">{linha.nome}</td>
              {relatorio.mostrarUnidade && <td className="break-words py-2 pr-2">{linha.unidade ?? "—"}</td>}
              <td className="break-words py-2 pr-2">{linha.etapa}</td>
              <td className="py-2 pr-2"><Selo selo={linha.comQuem} /></td>
              <td className="py-2 tabular-nums">{linha.prazo ? dia(linha.prazo) : "Sem previsão"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function SecaoSituacao({ relatorio }: { relatorio: RelatorioCliente }) {
  if (!relatorio.situacao) return null;
  const textos = textosDaSituacao(relatorio.situacao);
  return (
    <div className="text-[13px]">
      <p className="font-semibold">
        {textos.titulo}
        {relatorio.situacao.percentual !== null && <span className="ml-1 tabular-nums text-cinza">({relatorio.situacao.percentual}%)</span>}
      </p>
      <p className="text-cinza">{textos.frase}</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        {textos.quadros.map((quadro) => (
          <li key={quadro.chave} className="rounded-controle border border-linha px-3 py-2">
            <p className="text-xs text-cinza">{quadro.rotulo}</p>
            <p><span className="text-base font-semibold tabular-nums">{quadro.numero}</span> <span className="text-cinza">{quadro.texto}</span></p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SecaoPendencias({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.pendencias.length === 0) return <SemItens>Nada pendente com a sua empresa.</SemItens>;
  return (
    <ul className="divide-y divide-linha text-[13px]">
      {relatorio.pendencias.map((linha) => (
        <li key={linha.id} className="grid gap-x-3 gap-y-0.5 py-1.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <span className="min-w-0 break-words">
            {linha.nome}
            <span className="block text-cinza">{descreverResponsavel(linha, relatorio.mostrarUnidade)}</span>
          </span>
          <span className={`tabular-nums sm:text-right ${linha.situacao.tipo === "atrasado" ? "font-semibold text-critico" : "text-cinza"}`}>
            {linha.prazo ? `${dia(linha.prazo)} · ` : ""}{rotuloDaPendencia(linha.situacao)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SecaoEntregas({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.entregas.length === 0) return <SemItens>Nenhuma entrega concluída no período.</SemItens>;
  return (
    <ul className="divide-y divide-linha text-[13px]">
      {relatorio.entregas.map((linha, indice) => (
        <li key={indice} className="grid grid-cols-[48px_minmax(0,1fr)] gap-2 py-1.5">
          <span className="tabular-nums text-cinza">{diaCurto(linha.data)}</span>
          <span className="break-words">{linha.etapa} <span className="text-cinza">· {linha.projeto}{relatorio.mostrarUnidade && linha.unidade ? ` (${linha.unidade})` : ""}</span></span>
        </li>
      ))}
    </ul>
  );
}

function SecaoVencimentos({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.vencimentos.length === 0) return <SemItens>Nenhum vencimento nos próximos 90 dias.</SemItens>;
  return (
    <ul className="divide-y divide-linha text-[13px]">
      {relatorio.vencimentos.map((linha, indice) => (
        <li key={indice} className="grid gap-x-3 gap-y-1 py-1.5 sm:grid-cols-[minmax(84px,auto)_minmax(0,1fr)_auto] sm:items-start">
          <span className={`tabular-nums ${linha.vencido ? "font-semibold text-critico" : "text-cinza"}`}>{linha.vencido ? `Vencido em ${dia(linha.data)}` : dia(linha.data)}</span>
          <span className="break-words">{linha.item} <span className="text-cinza">· {linha.projeto}</span></span>
          <span><Selo selo={linha.comQuem} /></span>
        </li>
      ))}
    </ul>
  );
}

function Folha({ relatorio }: { relatorio: RelatorioCliente }) {
  return (
    <article id="folha-relatorio" aria-label="Prévia do relatório" className="mx-auto w-full max-w-[794px] overflow-hidden rounded-cartao border border-linha bg-branco text-ink shadow-sm">
      <div className="flex items-center bg-tinta px-6 py-3">
        {/* Logo para fundo escuro, igual à faixa do PDF. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-multiplus.png" alt="Múltiplus" width={150} height={41} className="h-auto w-[130px]" />
      </div>
      <div className="h-1 bg-verde" />
      <div className="px-5 py-5 sm:px-8 sm:py-6">
        <h2 className="text-lg font-semibold sm:text-xl">Relatório de gestão ambiental</h2>
        <p className="mt-1 break-words text-[13px] text-cinza">{relatorio.empresa} · {relatorio.unidade} · {relatorio.periodo}</p>
        <p className="text-xs tabular-nums text-cinza">Situação em {dia(relatorio.situacaoEm)}</p>
        <div className="mt-5">
          {relatorio.secoes.length === 0 && <SemItens>Nenhuma seção escolhida.</SemItens>}
          {relatorio.secoes.map((secao, indice) => (
            <section key={secao}>
              <TituloSecao numero={indice + 1} secao={secao} />
              {secao === "situacao" && <SecaoSituacao relatorio={relatorio} />}
              {secao === "projetos" && <SecaoProjetos relatorio={relatorio} />}
              {secao === "pendencias" && <SecaoPendencias relatorio={relatorio} />}
              {secao === "entregas" && <SecaoEntregas relatorio={relatorio} />}
              {secao === "vencimentos" && <SecaoVencimentos relatorio={relatorio} />}
            </section>
          ))}
        </div>
        <p className="mt-8 border-t border-linha pt-3 text-[11.5px] text-cinza">{rodapeDoRelatorio(relatorio.geradoPor, relatorio.geradoEm)}</p>
      </div>
    </article>
  );
}

export type ParametrosDaPaginaDeRelatorios = { periodo?: string | string[]; unidade?: string | string[]; secao?: string | string[]; montado?: string | string[] };

/** Conteúdo comum a `/portal/relatorios` e ao "Ver como o cliente" (Fase 5.5), com o contexto de leitura recebido. */
export async function ConteudoRelatorios({ leitura, parametros, rotas, geradoPor }: {
  leitura: ContextoUsuario;
  parametros: ParametrosDaPaginaDeRelatorios;
  rotas: RotasPortal;
  geradoPor?: string;
}) {
  const ctx = leitura;
  const paginaDeRelatorios = `${rotas.base}/relatorios`;
  const agora = new Date();
  const periodo = interpretarPeriodo(parametros.periodo);
  const unidade = typeof parametros.unidade === "string" && parametros.unidade ? parametros.unidade : undefined;
  const secoes = interpretarSecoes(parametros.secao, parametros.montado === "1");
  const [montagem, resumos] = await Promise.all([
    montarRelatorioCliente(ctx, { periodo, unidade, secoes, geradoPor }, agora),
    listarResumosMensaisDoCliente(ctx),
  ]);
  const unidades = montagem.situacao === "sem-empresa" ? [] : montagem.unidades;

  const busca = new URLSearchParams({ montado: "1", periodo });
  if (unidade) busca.set("unidade", unidade);
  for (const secao of secoes) busca.append("secao", secao);

  return (
    <div className="w-full max-w-[1280px]">
      <style>{CSS_IMPRESSAO}</style>
      <div className="mb-6">
        <h1 className="text-2xl">Relatórios</h1>
        <p className="mt-1 text-sm text-cinza">Resumo para a reunião de diretoria, em PDF.</p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          <section aria-labelledby="montar-titulo" className="rounded-cartao border border-linha bg-branco px-5 py-4">
            <h2 id="montar-titulo" className="mb-3 text-base font-semibold">Montar relatório</h2>
            <FormularioMontagem acao={paginaDeRelatorios} className="grid gap-4">
              <input type="hidden" name="montado" value="1" />
              <Campo label="Período">
                <select name="periodo" defaultValue={periodo} className={inputClass}>
                  {opcoesDePeriodo(agora).map((opcao) => <option key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</option>)}
                </select>
              </Campo>
              {unidades.length > 0 && (
                <Campo label="Unidade">
                  {/* A chave acompanha a unidade escolhida na barra superior, que muda o endereço sem recarregar a página. */}
                  <select key={unidade ?? ""} name="unidade" defaultValue={unidade ?? ""} className={inputClass}>
                    <option value="">Todas as unidades</option>
                    {unidades.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
                  </select>
                </Campo>
              )}
              <fieldset>
                <legend className="mb-1.5 font-[family-name:var(--font-interface)] text-[13px] font-medium text-ink">Incluir</legend>
                <div className="grid gap-1">
                  {SECOES_RELATORIO.map((secao) => (
                    <label key={secao} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[13.5px] md:min-h-8">
                      <input type="checkbox" name="secao" value={secao} defaultChecked={secoes.includes(secao)} className="h-4 w-4 accent-azul-esc" />
                      {ROTULO_SECAO[secao]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <noscript><button className={botaoSecundario}>Atualizar prévia</button></noscript>
            </FormularioMontagem>
            {montagem.situacao === "ok" && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-linha pt-4">
                <a href={`${rotas.api}/relatorio?${busca.toString()}`} download className={`${botaoPrimario} max-sm:w-full`}>Baixar PDF</a>
                <BotaoImprimir />
              </div>
            )}
          </section>

          <section aria-labelledby="resumos-titulo" className="rounded-cartao border border-linha bg-branco px-5 py-4">
            <h2 id="resumos-titulo" className="text-base font-semibold">Resumos mensais por e-mail</h2>
            <p className="mt-1 text-[13px] text-cinza">Todo 1º dia útil do mês você recebe por e-mail o resumo do mês anterior.</p>
            {resumos.length === 0 ? (
              <p className="mt-3 text-[13px] text-cinza">O primeiro resumo chega no 1º dia útil do próximo mês.</p>
            ) : (
              <ul className="mt-2 divide-y divide-linha">
                {resumos.map((resumo) => (
                  <li key={resumo.id} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
                    <span className="min-w-0">
                      <span className="block font-medium">{rotuloDoMes(resumo.mes)}</span>
                      {resumo.enviadoEm && <span className="block text-xs tabular-nums text-cinza">enviado em {diaCurto(resumo.enviadoEm)}</span>}
                    </span>
                    <a href={`${rotas.api}/resumo-mensal/${resumo.id}`} download className="inline-flex min-h-11 items-center font-semibold text-azul-esc hover:underline md:min-h-0">
                      Baixar<span className="sr-only"> o resumo de {rotuloDoMes(resumo.mes)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="min-w-0">
          {montagem.situacao === "ok" ? (
            <Folha relatorio={montagem.relatorio} />
          ) : montagem.situacao === "unidade-indisponivel" ? (
            <div>
              <Vazio titulo="Unidade indisponível." descricao="Selecione uma unidade disponível para continuar." />
              <Link href={paginaDeRelatorios} className="mt-3 inline-block text-sm text-azul-esc underline">Ver todas as unidades</Link>
            </div>
          ) : (
            <Vazio titulo="Relatório indisponível." descricao="Seu acesso não está ligado a uma empresa ativa. Fale com a Múltiplus." />
          )}
        </div>
      </div>
    </div>
  );
}
