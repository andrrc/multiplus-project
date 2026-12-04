/**
 * Painel do cliente (protótipo cliente/01-painel), em `/portal`. Mostra só o que o portal já entrega ao cliente:
 * os projetos próprios com status, progresso, prazo e última atualização. Os dados vêm de `carregarPainelPortal`,
 * que aplica o limite de dados do portal no servidor e no banco; esta página não amplia nada.
 * O cartão "Documentos" (Fase 5.2) leva à pasta da empresa no Google Drive, quando cadastrada.
 * Cada projeto mostra a trilha de etapas e a última atualização (Fase 5.3).
 * Fase 5.3b-1: situação geral, "Precisa de vocês", responsável da Múltiplus no projeto, linha do tempo e consultores,
 * lidos pelas funções `obrigacoes_portal` e `consultores_portal` (docs/analises/fase5-3b-painel-do-cliente.md).
 * Fase 5.3b-2: só os projetos em andamento, com "Ver todos"; os filtros ficam em `/portal/projetos`.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { carregarPainelPortal } from "@/lib/portal-cliente";
import { buscarPastaDriveDoCliente } from "@/lib/pasta-drive";
import { hrefPainelPortal, hrefPortalProjetos, projetoNoFiltroPortal, redirecionamentoDoFiltroAntigo } from "@/lib/portal-filtro-projetos";
import { botaoSecundario } from "@/ui/botoes";
import { Vazio } from "@/ui/lista";
import { LinhaDoTempo, PrecisaDeVoces, SeusConsultores, SituacaoGeralDoPainel } from "./blocos-painel";
import { descreverAtualizacao, ListaDeProjetos, SeletorDeUnidade } from "./lista-projetos";

export default async function PortalPage({ searchParams }: {
  searchParams: Promise<{ situacao?: string | string[]; unidade?: string | string[] }>;
}) {
  const [ctx, parametros, sessao] = await Promise.all([exigirAcessoARota("/portal"), searchParams, auth()]);
  // Fase 5.3b-2 — o filtro de situação saiu do Painel: o endereço antigo leva à página Projetos.
  const destino = redirecionamentoDoFiltroAntigo(parametros.situacao, parametros.unidade);
  if (destino) redirect(destino);
  const [{ projetos, unidades, unidadeId, unidadeIndisponivel, blocos }, pastaDrive] = await Promise.all([
    carregarPainelPortal(ctx, parametros.unidade),
    buscarPastaDriveDoCliente(ctx),
  ]);
  const primeiroNome = (sessao?.user?.name ?? "").trim().split(/\s+/)[0] || "cliente";

  // O Painel lista só os projetos em andamento (inclui os que vão começar); os demais ficam na página Projetos.
  const emAndamento = projetos.filter((p) => projetoNoFiltroPortal(p.status, "andamento"));
  const ultima = projetos[0]?.ultimaAtualizacao ?? null;
  // Com todas as unidades e mais de uma cadastrada, cada linha diz de qual unidade é.
  const mostrarUnidade = !unidadeId && unidades.length > 1;
  const hrefRelatorio = (secao: string) => {
    const busca = new URLSearchParams({ montado: "1", secao });
    if (unidadeId) busca.set("unidade", unidadeId);
    return `/portal/relatorios?${busca}`;
  };
  const verTodos = (
    <Link href={hrefPortalProjetos("todos", unidadeId)} className="text-[13px] font-medium text-azul-esc hover:underline">
      Ver todos<span className="sr-only"> os projetos</span>
    </Link>
  );

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl">Olá, {primeiroNome}</h1>
          <p className="mt-1 text-sm text-cinza">Acompanhamento dos seus projetos{ultima ? ` · atualizado em ${descreverAtualizacao(ultima)}` : ""}.</p>
        </div>
        <Link href={unidadeId ? `/portal/relatorios?unidade=${encodeURIComponent(unidadeId)}` : "/portal/relatorios"} className={`${botaoSecundario} max-sm:w-full`}>
          Gerar relatório
        </Link>
      </div>

      <SeletorDeUnidade acao="/portal" unidades={unidades} unidadeId={unidadeId} />

      {unidadeIndisponivel ? (
        <div>
          <Vazio titulo="Unidade indisponível." descricao="Selecione uma unidade disponível para continuar." />
          <Link href={hrefPainelPortal()} className="mt-3 inline-block text-sm text-azul-esc underline">Ver todas as unidades</Link>
        </div>
      ) : projetos.length === 0 ? (
        <Vazio titulo={unidadeId ? "Nenhum projeto nesta unidade." : "Nenhum projeto cadastrado ainda."} descricao="Quando houver projetos, o andamento aparece aqui." />
      ) : (
        <>
          {blocos && <SituacaoGeralDoPainel situacao={blocos.situacao} />}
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
            />
          )}

          {blocos && (
            <div className="mt-6">
              <LinhaDoTempo proximos={blocos.proximos} feitos={blocos.feitos} mostrarUnidade={mostrarUnidade} hrefRelatorio={hrefRelatorio} />
            </div>
          )}
        </>
      )}

      {blocos && (
        <div className="mt-6">
          <SeusConsultores consultores={blocos.consultores} />
        </div>
      )}

      <section aria-labelledby="documentos-titulo" className="mt-6 rounded-cartao border border-linha bg-branco px-5 py-4">
        <h2 id="documentos-titulo" className="text-base font-semibold">Documentos</h2>
        {pastaDrive ? (
          <>
            <p className="mt-1.5 text-[13px] text-cinza">Licenças, protocolos, relatórios e laudos entregues ficam na pasta da sua empresa no Google Drive.</p>
            <a href={pastaDrive} target="_blank" rel="noopener noreferrer" className={`${botaoSecundario} mt-3 max-sm:w-full`}>
              Abrir pasta no Google Drive <span aria-hidden="true">↗</span>
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          </>
        ) : (
          <p className="mt-1.5 text-[13px] text-cinza">A pasta de documentos da sua empresa ainda não foi cadastrada. Fale com a Múltiplus.</p>
        )}
      </section>
    </div>
  );
}
