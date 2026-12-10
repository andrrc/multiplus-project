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
import { listarResumosMensaisDoCliente, montarRelatorioCliente, type RelatorioCliente } from "@/lib/relatorio-cliente";
import {
  comQuemNaTabela, diaEMes, interpretarPeriodo, interpretarSecoes, opcoesDePeriodo, quadrosDoRelatorio, responsavelNoRelatorio, rodapeDoRelatorio,
  rotuloDoMes, ROTULO_SECAO, SECOES_RELATORIO, textoDaEntrega, textoDoVencimento, type SecaoRelatorio,
} from "@/lib/relatorio-cliente-regras";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Vazio } from "@/ui/lista";
import { rotuloDaPendencia } from "@/lib/painel-cliente-regras";
import { BotaoImprimir, FormularioMontagem } from "./acoes-relatorio";

const dia = (data: Date) => formatarDataCadastro(data);
const diaCurto = (data: Date) => formatarDataCadastro(data).slice(0, 5);

/** Na montagem, o item das pendências diz que elas vêm com os responsáveis, como no protótipo. */
const ROTULO_NA_MONTAGEM: Partial<Record<SecaoRelatorio, string>> = { pendencias: "Pendências da empresa, com responsáveis" };

/** Só a folha sai na impressão: o resto da tela (menu, montagem, histórico) fica invisível. */
const CSS_IMPRESSAO = `
@page { size: A4; margin: 12mm; }
@media print {
  body * { visibility: hidden !important; }
  #folha-relatorio, #folha-relatorio * { visibility: visible !important; }
  #folha-relatorio { position: absolute; inset: 0 auto auto 0; width: 100%; max-width: none; padding: 0 !important; box-shadow: none !important; }
}`;

/* Folha como no protótipo cliente/03-relatorios (09/12/2026): papel branco sobre a mesa cinza, logo à esquerda e título
   à direita sobre um traço escuro, seções sem traço, tabelas com cabeçalho cinza e listas curtas. O PDF segue o mesmo
   desenho, com os mesmos textos (relatorio-cliente-regras). No celular as tabelas viram lista, sem rolagem lateral. */

function TituloSecao({ numero, secao }: { numero: number; secao: SecaoRelatorio }) {
  // A margem de h1–h4 é zerada fora de @layer no globals.css e venceria o `mb-*`; o respiro vem do padding.
  return <h3 className="pb-2 text-[13px] font-semibold text-tinta">{numero}. {ROTULO_SECAO[secao]}</h3>;
}

function SemItens({ children }: { children: string }) {
  return <p className="text-cinza">{children}</p>;
}

const CABECALHO_TABELA = "whitespace-nowrap bg-papel px-2 py-1.5 text-left font-semibold";
const CELULA = "border-b border-linha px-2 py-1.5 align-top";

function SecaoSituacao({ relatorio }: { relatorio: RelatorioCliente }) {
  if (!relatorio.situacao) return null;
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-controle border border-linha-forte md:grid-cols-4">
      {quadrosDoRelatorio(relatorio.situacao).map((quadro, indice) => (
        <div key={quadro.rotulo} className={`border-linha-forte px-3 py-2.5 ${indice % 2 === 1 ? "border-l" : ""} ${indice >= 2 ? "max-md:border-t" : ""} ${indice === 2 ? "md:border-l" : ""}`}>
          <dt className="text-[10.5px] text-cinza">{quadro.rotulo}</dt>
          <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">{quadro.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function SecaoProjetos({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.projetos.length === 0) return <SemItens>Nenhum projeto em andamento.</SemItens>;
  return (
    <>
      <ul className="divide-y divide-linha md:hidden">
        {relatorio.projetos.map((linha, indice) => (
          <li key={indice} className="py-2">
            <p className="break-words font-medium">{linha.nome}</p>
            <p className="break-words text-cinza">{linha.etapa}{relatorio.mostrarUnidade && linha.unidade ? ` · ${linha.unidade}` : ""}</p>
            <p className="tabular-nums text-cinza">{comQuemNaTabela(linha.comQuem)} · {linha.prazo ? dia(linha.prazo) : "Sem previsão"}</p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full border-collapse text-[11.5px] md:table">
        <thead>
          <tr>
            <th scope="col" className={CABECALHO_TABELA}>Projeto</th>
            {relatorio.mostrarUnidade && <th scope="col" className={CABECALHO_TABELA}>Unidade</th>}
            <th scope="col" className={CABECALHO_TABELA}>Etapa atual</th>
            <th scope="col" className={CABECALHO_TABELA}>Com quem</th>
            <th scope="col" className={CABECALHO_TABELA}>Prazo</th>
          </tr>
        </thead>
        <tbody>
          {relatorio.projetos.map((linha, indice) => (
            <tr key={indice}>
              <td className={`${CELULA} break-words`}>{linha.nome}</td>
              {relatorio.mostrarUnidade && <td className={`${CELULA} break-words`}>{linha.unidade ?? "—"}</td>}
              <td className={`${CELULA} break-words`}>{linha.etapa}</td>
              <td className={CELULA}>{comQuemNaTabela(linha.comQuem)}</td>
              <td className={`${CELULA} whitespace-nowrap tabular-nums`}>{linha.prazo ? dia(linha.prazo) : "Sem previsão"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function SecaoPendencias({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.pendencias.length === 0) return <SemItens>Nada pendente com a sua empresa.</SemItens>;
  const situacao = (linha: RelatorioCliente["pendencias"][number]) => (
    <span className={linha.situacao.tipo === "atrasado" ? "font-semibold text-critico" : ""}>{rotuloDaPendencia(linha.situacao)}</span>
  );
  return (
    <>
      <ul className="divide-y divide-linha md:hidden">
        {relatorio.pendencias.map((linha) => (
          <li key={linha.id} className="py-2">
            <p className="break-words">{linha.nome}</p>
            <p className="break-words text-cinza">{responsavelNoRelatorio(linha, relatorio.mostrarUnidade)}</p>
            <p className="tabular-nums text-cinza">{linha.prazo ? `${dia(linha.prazo)} · ` : ""}{situacao(linha)}</p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full border-collapse text-[11.5px] md:table">
        <thead>
          <tr>
            <th scope="col" className={CABECALHO_TABELA}>Item</th>
            <th scope="col" className={CABECALHO_TABELA}>Responsável</th>
            <th scope="col" className={CABECALHO_TABELA}>Prazo</th>
            <th scope="col" className={CABECALHO_TABELA}>Situação</th>
          </tr>
        </thead>
        <tbody>
          {relatorio.pendencias.map((linha) => (
            <tr key={linha.id}>
              <td className={`${CELULA} break-words`}>{linha.nome}</td>
              <td className={`${CELULA} break-words`}>{responsavelNoRelatorio(linha, relatorio.mostrarUnidade)}</td>
              <td className={`${CELULA} whitespace-nowrap tabular-nums`}>{linha.prazo ? dia(linha.prazo) : "—"}</td>
              <td className={CELULA}>{situacao(linha)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Lista curta do protótipo: a data em negrito numa coluna fixa e o texto ao lado. */
function ListaCurta({ itens }: { itens: Array<{ data: string; texto: string; destaque?: boolean }> }) {
  return (
    <ul className="grid gap-[5px]">
      {itens.map((item, indice) => (
        <li key={indice} className="grid grid-cols-[46px_minmax(0,1fr)] gap-1">
          <b className={`font-semibold tabular-nums ${item.destaque ? "text-critico" : ""}`}>{item.data}</b>
          <span className="break-words">{item.texto}</span>
        </li>
      ))}
    </ul>
  );
}

function SecaoEntregas({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.entregas.length === 0) return <SemItens>Nenhuma entrega concluída no período.</SemItens>;
  return <ListaCurta itens={relatorio.entregas.map((linha) => ({ data: diaEMes(linha.data), texto: textoDaEntrega(linha, relatorio.mostrarUnidade) }))} />;
}

function SecaoVencimentos({ relatorio }: { relatorio: RelatorioCliente }) {
  if (relatorio.vencimentos.length === 0) return <SemItens>Nenhum vencimento nos próximos 90 dias.</SemItens>;
  return (
    <ListaCurta itens={relatorio.vencimentos.map((linha) => ({
      data: diaEMes(linha.data),
      texto: `${linha.vencido ? "Vencido: " : ""}${textoDoVencimento(linha)}`,
      destaque: linha.vencido,
    }))} />
  );
}

function Folha({ relatorio }: { relatorio: RelatorioCliente }) {
  return (
    <div className="rounded-[12px] bg-selecionado p-2.5 sm:p-7">
      <article id="folha-relatorio" aria-label="Prévia do relatório" className="mx-auto w-full max-w-[720px] bg-branco px-4 py-5 text-[12.5px] text-ink shadow-[0_6px_24px_rgb(11_37_48/0.12)] sm:px-11 sm:py-10">
        <header className="mb-5 flex flex-col gap-3 border-b-2 border-tinta pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-multiplus.png" alt="Múltiplus" width={150} height={41} className="h-auto w-[150px] shrink-0" />
          <div className="min-w-0 sm:text-right">
            <h2 className="text-base font-semibold text-tinta">Relatório de gestão ambiental</h2>
            <p className="mt-0.5 break-words text-xs text-cinza">
              {relatorio.empresa} · {relatorio.unidade} · {relatorio.periodo}{relatorio.faixa ? ` (${relatorio.faixa})` : ""}
            </p>
            <p className="text-xs tabular-nums text-cinza">Situação em {dia(relatorio.situacaoEm)}</p>
          </div>
        </header>
        {relatorio.secoes.length === 0 && <SemItens>Nenhuma seção escolhida.</SemItens>}
        {relatorio.secoes.map((secao, indice) => (
          <section key={secao} className="mb-5">
            <TituloSecao numero={indice + 1} secao={secao} />
            {secao === "situacao" && <SecaoSituacao relatorio={relatorio} />}
            {secao === "projetos" && <SecaoProjetos relatorio={relatorio} />}
            {secao === "pendencias" && <SecaoPendencias relatorio={relatorio} />}
            {secao === "entregas" && <SecaoEntregas relatorio={relatorio} />}
            {secao === "vencimentos" && <SecaoVencimentos relatorio={relatorio} />}
          </section>
        ))}
        <p className="mt-7 border-t border-linha-forte pt-2.5 text-[10.5px] text-cinza">{rodapeDoRelatorio(relatorio.geradoPor, relatorio.geradoEm)}</p>
      </article>
    </div>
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
          <section aria-labelledby="montar-titulo" className="rounded-cartao border border-linha bg-branco">
            <h2 id="montar-titulo" className="border-b border-linha px-5 py-4 text-base font-semibold">Montar relatório</h2>
            <div className="px-5 py-4">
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
                      {ROTULO_NA_MONTAGEM[secao] ?? ROTULO_SECAO[secao]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <noscript><button className={botaoSecundario}>Atualizar prévia</button></noscript>
            </FormularioMontagem>
            {montagem.situacao === "ok" && (
              <div className="mt-4 flex flex-wrap gap-2">
                <a href={`${rotas.api}/relatorio?${busca.toString()}`} download className={`${botaoPrimario} max-sm:w-full`}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" />
                  </svg>
                  Baixar PDF
                </a>
                <BotaoImprimir />
              </div>
            )}
            </div>
          </section>

          <section aria-labelledby="resumos-titulo" className="rounded-cartao border border-linha bg-branco">
            <h2 id="resumos-titulo" className="border-b border-linha px-5 py-4 text-base font-semibold">Resumos mensais por e-mail</h2>
            <div className="px-5 py-4">
            <p className="text-[13px] text-cinza">Todo 1º dia útil do mês você recebe por e-mail o resumo do mês anterior.</p>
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
            </div>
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
