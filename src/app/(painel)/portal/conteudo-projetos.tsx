/**
 * Fase 5.3b-2 — conteúdo da página Projetos do cliente (protótipo cliente/02-projetos), em `/portal/projetos`. Lista os projetos da
 * empresa com os filtros Em andamento, Concluídos e Todos, com contagem, e o seletor de unidade. Cada projeto mostra a
 * trilha, a etapa atual com quem está, o responsável da Múltiplus, o prazo com o semáforo e leva ao detalhe.
 * Os dados vêm de `carregarProjetosPortal`, limitado no servidor e no banco ao contexto recebido (o do cliente logado ou
 * o de leitura do "Ver como o cliente", Fase 5.5). Conteúdo comum às duas rotas.
 * Análise: docs/analises/fase5-3b-painel-do-cliente.md, seção 3.5.
 */
import Link from "next/link";
import type { ContextoUsuario } from "@/lib/prisma-app";
import { carregarProjetosPortal } from "@/lib/portal-cliente";
import {
  contarProjetosPorFiltro, hrefPortalProjetos, interpretarFiltroProjetosPortal, projetoNoFiltroPortal, ROTULOS_FILTRO_PROJETOS_PORTAL, type RotasPortal,
  ROTAS_DO_PORTAL,
} from "@/lib/portal-filtro-projetos";
import { Vazio } from "@/ui/lista";
import { ListaDeProjetos, SeletorDeUnidade } from "./lista-projetos";

const TITULO_DA_LISTA = { andamento: "Projetos em andamento", concluidos: "Projetos concluídos", todos: "Todos os projetos" } as const;

export async function ConteudoProjetos({ leitura, parametros, rotas }: {
  leitura: ContextoUsuario;
  parametros: { situacao?: string | string[]; unidade?: string | string[] };
  rotas: RotasPortal;
}) {
  const { projetos, unidades, unidadeId, unidadeIndisponivel, responsaveis, empresa } = await carregarProjetosPortal(leitura, parametros.unidade);
  const filtro = interpretarFiltroProjetosPortal(parametros.situacao);
  const projetosDaVisao = `${rotas.base}/projetos`;
  const contagem = contarProjetosPorFiltro(projetos);
  const daLista = projetos.filter((p) => projetoNoFiltroPortal(p.status, filtro));

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-6 min-w-0">
        <h1 className="text-2xl">Projetos</h1>
        <p className="mt-1 break-words text-sm text-cinza">Todos os projetos da {empresa ?? "sua empresa"} com a Múltiplus.</p>
      </div>

      {/* No portal do cliente o seletor fica na barra superior, como no protótipo; no "Ver como o cliente", aqui. */}
      {rotas.base !== ROTAS_DO_PORTAL.base && <SeletorDeUnidade acao={projetosDaVisao} unidades={unidades} unidadeId={unidadeId} situacao={filtro} />}

      {unidadeIndisponivel ? (
        <div>
          <Vazio titulo="Unidade indisponível." descricao="Selecione uma unidade disponível para continuar." />
          <Link href={hrefPortalProjetos(filtro, undefined, undefined, rotas.base)} className="mt-3 inline-block text-sm text-azul-esc underline">Ver todas as unidades</Link>
        </div>
      ) : projetos.length === 0 ? (
        <Vazio titulo={unidadeId ? "Nenhum projeto nesta unidade." : "Nenhum projeto cadastrado ainda."} descricao="Quando houver projetos, o andamento aparece aqui." />
      ) : (
        <>
          <div role="group" aria-label="Situação dos projetos" className="inline-flex overflow-hidden rounded-controle border border-linha-forte bg-branco max-md:flex max-md:w-full">
            {ROTULOS_FILTRO_PROJETOS_PORTAL.map(([valor, rotulo]) => (
              <Link
                key={valor}
                href={hrefPortalProjetos(valor, unidadeId, undefined, rotas.base)}
                aria-current={filtro === valor ? "true" : undefined}
                className="flex h-11 items-center justify-center whitespace-nowrap border-l border-linha px-3 font-[family-name:var(--font-interface)] text-[13px] font-medium text-cinza first:border-l-0 hover:bg-papel hover:text-ink aria-[current=true]:bg-selecionado aria-[current=true]:font-semibold aria-[current=true]:text-ink max-md:flex-1 md:h-9"
              >
                {rotulo}
                <span className="ml-1 font-medium tabular-nums text-faint">{contagem[valor]}</span>
              </Link>
            ))}
          </div>

          <p className="mb-2.5 mt-3 text-[13px] tabular-nums text-cinza">{daLista.length} {daLista.length === 1 ? "projeto" : "projetos"}</p>

          {daLista.length === 0 ? (
            <Vazio
              titulo="Nenhum projeto nesta seleção."
              descricao={filtro === "todos" ? "Quando houver projetos, o andamento aparece aqui." : "Use “Todos” para ver os demais projetos."}
            />
          ) : (
            <ListaDeProjetos titulo={TITULO_DA_LISTA[filtro]} projetos={daLista} responsaveis={responsaveis} filtro={filtro} unidadeId={unidadeId} base={rotas.base} expansivel />
          )}
        </>
      )}
    </div>
  );
}
