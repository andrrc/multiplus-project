/**
 * Painel do cliente (protótipo cliente/01-painel). Conteúdo comum a `/portal` e ao "Ver como o cliente" (Fase 5.5,
 * `/clientes/[id]/como-cliente`). Mostra só o que o portal já entrega ao cliente: os dados vêm de
 * `carregarPainelPortal` e `buscarPastaDriveDoCliente`, que aplicam o limite do portal no servidor e no banco, com o
 * contexto recebido (o do cliente logado ou o de leitura da visão). Este componente não amplia nada.
 * O cartão "Documentos" (Fase 5.2) leva à pasta da empresa no Google Drive, quando cadastrada.
 * Cada projeto mostra a trilha de etapas e a última atualização (Fase 5.3).
 * Fase 5.3b-1: situação geral, "Precisa de vocês", responsável da Múltiplus no projeto, linha do tempo e consultores,
 * lidos pelas funções `obrigacoes_portal` e `consultores_portal` (docs/analises/fase5-3b-painel-do-cliente.md).
 * Fase 5.3b-2: só os projetos em andamento, com "Ver todos"; os filtros ficam na página Projetos.
 * Desde 11/12/2026, como no protótipo: subtítulo com a empresa, a unidade e "atualizado hoje às 14:20", e duas colunas a
 * partir de 1100 px ("Precisa de vocês" e os projetos à esquerda; linhas do tempo, consultores e documentos à direita).
 */
import Link from "next/link";
import type { ContextoUsuario } from "@/lib/prisma-app";
import { carregarPainelPortal } from "@/lib/portal-cliente";
import { buscarPastasDriveDoCliente } from "@/lib/pasta-drive";
import { pastasDaUnidade } from "@/lib/pasta-drive-regras";
import { hrefPainelPortal, hrefPortalProjetos, projetoNoFiltroPortal, ROTAS_DO_PORTAL, type RotasPortal } from "@/lib/portal-filtro-projetos";
import { botaoSecundario } from "@/ui/botoes";
import { Vazio } from "@/ui/lista";
import { subtituloDoPainel } from "@/lib/painel-cliente-regras";
import { FeitoNosUltimos30Dias, PrecisaDeVoces, ProximosNoventaDias, SeusConsultores, SituacaoGeralDoPainel } from "./blocos-painel";
import { ListaDeProjetos, SeletorDeUnidade } from "./lista-projetos";

export async function ConteudoPainel({ leitura, unidade, rotas, titulo }: {
  leitura: ContextoUsuario;
  unidade?: string | string[];
  rotas: RotasPortal;
  titulo: string;
}) {
  const [{ projetos, unidades, unidadeId, unidadeIndisponivel, blocos, empresa }, todasAsPastas] = await Promise.all([
    carregarPainelPortal(leitura, unidade),
    buscarPastasDriveDoCliente(leitura),
  ]);
  // Fase 5.2b: com uma unidade escolhida, a pasta dela (ou a da empresa); com todas, a lista inteira.
  const pastas = pastasDaUnidade(todasAsPastas, unidadeId);

  // O Painel lista só os projetos em andamento (inclui os que vão começar); os demais ficam na página Projetos.
  const emAndamento = projetos.filter((p) => projetoNoFiltroPortal(p.status, "andamento"));
  const ultima = projetos[0]?.ultimaAtualizacao ?? null;
  // Com todas as unidades e mais de uma cadastrada, cada linha diz de qual unidade é.
  const mostrarUnidade = !unidadeId && unidades.length > 1;
  const comProjetos = !unidadeIndisponivel && projetos.length > 0;
  const relatorios = `${rotas.base}/relatorios`;
  // No portal do cliente, o seletor de unidade e "Gerar relatório" ficam na barra superior (protótipo cliente/01-painel).
  // No "Ver como o cliente" a barra é a da administração, então eles continuam no conteúdo.
  const barraNoTopo = rotas.base === ROTAS_DO_PORTAL.base;
  const hrefRelatorio = (secao: string) => {
    const busca = new URLSearchParams({ montado: "1", secao });
    if (unidadeId) busca.set("unidade", unidadeId);
    return `${relatorios}?${busca}`;
  };
  const verTodos = (
    <Link href={hrefPortalProjetos("todos", unidadeId, undefined, rotas.base)} className="text-[13px] font-medium text-azul-esc hover:underline">
      Ver todos<span className="sr-only"> os projetos</span>
    </Link>
  );

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl">{titulo}</h1>
          <p className="mt-1 break-words text-sm text-cinza">
            {subtituloDoPainel({ empresa, unidade: unidades.find((u) => u.id === unidadeId)?.nome ?? null, temUnidades: unidades.length > 0, atualizacao: ultima })}
          </p>
        </div>
        {!barraNoTopo && (
          <Link href={unidadeId ? `${relatorios}?unidade=${encodeURIComponent(unidadeId)}` : relatorios} className={`${botaoSecundario} max-sm:w-full`}>
            Gerar relatório
          </Link>
        )}
      </div>

      {!barraNoTopo && <SeletorDeUnidade acao={rotas.base} unidades={unidades} unidadeId={unidadeId} />}

      {unidadeIndisponivel ? (
        <div className="mb-6">
          <Vazio titulo="Unidade indisponível." descricao="Selecione uma unidade disponível para continuar." />
          <Link href={hrefPainelPortal(undefined, rotas.base)} className="mt-3 inline-block text-sm text-azul-esc underline">Ver todas as unidades</Link>
        </div>
      ) : projetos.length === 0 ? (
        <div className="mb-6">
          <Vazio titulo={unidadeId ? "Nenhum projeto nesta unidade." : "Nenhum projeto cadastrado ainda."} descricao="Quando houver projetos, o andamento aparece aqui." />
        </div>
      ) : (
        blocos && <SituacaoGeralDoPainel situacao={blocos.situacao} />
      )}

      {/* Como no protótipo: duas colunas a partir de 1100 px; abaixo disso, uma só, na mesma ordem. */}
      <div className={`grid gap-6 ${comProjetos ? "min-[1100px]:grid-cols-[minmax(0,1fr)_340px] min-[1100px]:items-start" : ""}`}>
        <div className={comProjetos ? "flex min-w-0 flex-col gap-6" : "hidden"}>
          {comProjetos && (
            <>
              {blocos && <PrecisaDeVoces pendencias={blocos.pendencias} mostrarUnidade={mostrarUnidade} />}
              {emAndamento.length === 0 ? (
                <section aria-labelledby="projetos-andamento-titulo" className="rounded-cartao border border-linha bg-branco px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="projetos-andamento-titulo" className="text-base font-semibold">Projetos em andamento</h2>
                    {verTodos}
                  </div>
                  <p className="mt-1.5 text-[13px] text-cinza">Nenhum projeto em andamento. Os concluídos e os demais estão em Projetos.</p>
                </section>
              ) : (
                <ListaDeProjetos
                  titulo="Projetos em andamento"
                  acao={verTodos}
                  projetos={emAndamento}
                  responsaveis={blocos?.responsaveis ?? new Map()}
                  filtro="andamento"
                  unidadeId={unidadeId}
                  base={rotas.base}
                />
              )}
            </>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {blocos && comProjetos && (
            <>
              <ProximosNoventaDias proximos={blocos.proximos} mostrarUnidade={mostrarUnidade} maisHref={hrefRelatorio("vencimentos")} />
              <FeitoNosUltimos30Dias feitos={blocos.feitos} mostrarUnidade={mostrarUnidade} maisHref={hrefRelatorio("entregas")} />
            </>
          )}
          {blocos && <SeusConsultores consultores={blocos.consultores} />}
          <section id="documentos" aria-labelledby="documentos-titulo" className="scroll-mt-6 rounded-cartao border border-linha bg-branco px-5 py-4">
            <h2 id="documentos-titulo" className="text-base font-semibold">Documentos</h2>
            {pastas.length === 1 ? (
              <>
                <p className="mt-1.5 text-[13px] text-cinza">Licenças, protocolos, relatórios e laudos entregues ficam na pasta da sua empresa no Google Drive.</p>
                <a href={pastas[0].url} target="_blank" rel="noopener noreferrer" className={`${botaoSecundario} mt-3 max-sm:w-full`}>
                  Abrir pasta no Google Drive <span aria-hidden="true">↗</span>
                  <span className="sr-only">({pastas[0].rotulo}, abre em nova aba)</span>
                </a>
              </>
            ) : pastas.length > 1 ? (
              <>
                <p className="mt-1.5 text-[13px] text-cinza">Licenças, protocolos, relatórios e laudos entregues ficam nas pastas do Google Drive da empresa e das unidades.</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {pastas.map((pasta) => (
                    <li key={pasta.unidadeId ?? "empresa"} className="max-sm:w-full">
                      <a href={pasta.url} target="_blank" rel="noopener noreferrer" className={`${botaoSecundario} max-sm:w-full`}>
                        <span className="min-w-0 break-words">{pasta.rotulo}</span> <span aria-hidden="true">↗</span>
                        <span className="sr-only">(abre em nova aba)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-1.5 text-[13px] text-cinza">A pasta de documentos da sua empresa ainda não foi cadastrada. Fale com a Múltiplus.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
