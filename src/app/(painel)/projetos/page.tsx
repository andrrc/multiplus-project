/**
 * Página da rota `src/app/(painel)/projetos/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import Link from "next/link";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { listarClientesParaProjeto, listarProjetos } from "@/lib/projetos-tarefas";
import { formatarMoeda } from "@/lib/formatacao";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import { CHAVES_ORDEM_PROJETOS, ORDEM_PADRAO_PROJETOS, prepararListaProjetos } from "@/lib/lista-projetos";
import { hrefDeOrdenacao, interpretarOrdem } from "@/lib/ordenacao-lista";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";
import { rotulosSituacao } from "@/lib/situacao-prazo";
import { codigoProjeto } from "@/lib/identificadores-hierarquicos";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { CelulaLista, CelulaPrazo, CodigoLinha, LinhaLista, LinkSecundario, ProgressoBarra, StatusPonto, TabelaLista, TextoPrincipal, TituloLinha, Vazio } from "@/ui/lista";
import { FiltrosProjetos } from "./filtros-projetos";

const status: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };

const COLUNAS = [
  { titulo: "Projeto", largura: "25%" },
  { titulo: "Cliente", largura: "16%" },
  { titulo: "Proposta", largura: "8%" },
  { titulo: "Valor contratado", largura: "12%" },
  { titulo: "Progresso", largura: "12%" },
  { titulo: "Prazo", largura: "13%" },
  { titulo: "Status", largura: "14%" },
];

const ICONE_EXPORTAR = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>;
const ICONE_NOVO = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>;

export default async function ProjetosPage({ searchParams }: { searchParams: Promise<{ desativados?: string; busca?: string; situacao?: string | string[]; cliente?: string; todos?: string; ordem?: string | string[] }> }) {
  const ctx = await exigirAcessoARota("/projetos");
  const filtros = await searchParams;
  const { desativados, busca, situacao: situacaoParametro, cliente } = filtros;
  const incluir = desativados === "1";
  // Como em Tarefas, concluídos e cancelados ficam fora por padrão; `todos=1` mostra a lista completa.
  const mostrarFechados = filtros.todos === "1";
  const ordem = interpretarOrdem(filtros.ordem, CHAVES_ORDEM_PROJETOS);
  const [projetos, limites, clientes] = await Promise.all([listarProjetos(ctx, incluir, busca, cliente || undefined), buscarLimitesSemaforo(ctx), listarClientesParaProjeto(ctx)]);

  // Cada projeto recebe sua situação de prazo; as contagens dos botões usam a lista antes desse filtro.
  const { situacaoFiltro, contagens, visiveis } = prepararListaProjetos(projetos, limites, situacaoParametro, { mostrarFechados, ordem: ordem ?? ORDEM_PADRAO_PROJETOS });
  const colunas = COLUNAS.map((coluna) => {
    const chave = coluna.titulo === "Projeto" ? "projeto" : coluna.titulo === "Prazo" ? "prazo" : null;
    if (!chave) return coluna;
    return { ...coluna, ordenacao: { href: hrefDeOrdenacao("/projetos", filtros, ordem, chave), direcao: ordem?.chave === chave ? ordem.direcao : null } };
  });
  // A exportação leva os mesmos filtros da tela.
  const hrefExportacao = urlExportacaoPdf("/api/exportacao-pdf/projetos", {
    cliente, busca, desativados: incluir ? "1" : undefined, todos: mostrarFechados ? "1" : undefined,
    situacao: situacaoFiltro === "todos" ? undefined : situacaoFiltro, ordem: typeof filtros.ordem === "string" ? filtros.ordem : undefined,
  });

  return (
    <div className="w-full max-w-[1280px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl leading-[1.2]">Projetos</h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={hrefExportacao} className={botaoSecundario} title="Exporta a lista com os filtros aplicados">{ICONE_EXPORTAR}Exportar PDF</Link>
          <Link href="/projetos/novo" className={botaoPrimario}>{ICONE_NOVO}Novo projeto</Link>
        </div>
      </div>

      <FiltrosProjetos
        key={`${busca ?? ""}|${situacaoFiltro}|${incluir}|${mostrarFechados}|${cliente ?? ""}`}
        buscaInicial={busca ?? ""}
        clientes={clientes.map(({ id, razaoSocial }) => ({ id, razaoSocial }))}
        clienteInicial={cliente ?? ""}
        desativadosInicial={incluir}
        fechadosInicial={mostrarFechados}
        ordemAtual={typeof filtros.ordem === "string" ? filtros.ordem : ""}
        situacaoInicial={situacaoFiltro}
        rotulosSituacao={rotulosSituacao(limites.diasAmareloAte)}
        contagens={contagens}
        total={visiveis.length}
      />

      {visiveis.length === 0 ? (
        <Vazio titulo="Nenhum projeto encontrado." descricao="Ajuste a busca ou os filtros, ou cadastre um projeto para acompanhar prazos ambientais." />
      ) : (
        <TabelaLista rotulo="Tabela de projetos" colunas={colunas}>
          {visiveis.map(({ projeto: p }) => {
            const conclusao = calcularPercentualConclusao(p.tarefas);
            return (
              <LinhaLista key={p.id}>
                <CelulaLista larga>
                  <TituloLinha href={`/projetos/${p.id}`}>{p.nome}</TituloLinha>
                  <CodigoLinha>{codigoProjeto(p.cliente.numeroIdentificacao, p.numeroLocal)}</CodigoLinha>
                </CelulaLista>
                <CelulaLista larga>
                  <TextoPrincipal><LinkSecundario href={`/clientes/${p.cliente.id}`}>{p.cliente.razaoSocial}</LinkSecundario></TextoPrincipal>
                </CelulaLista>
                <CelulaLista rotulo="Proposta">
                  {p.numeroProposta ? <span className="tabular-nums">{p.numeroProposta}</span> : <span className="text-faint">Não informada</span>}
                </CelulaLista>
                <CelulaLista rotulo="Valor" alinharADireita>
                  {p.valorContratado
                    ? <span className="whitespace-nowrap tabular-nums">{formatarMoeda(p.valorContratado.valorContratado)}</span>
                    : <span className="text-faint">Não informado</span>}
                </CelulaLista>
                <CelulaLista rotulo="Progresso"><ProgressoBarra concluidas={conclusao.concluidas} total={conclusao.total} /></CelulaLista>
                <CelulaLista rotulo="Prazo"><CelulaPrazo prazo={p.dataPrevistaConclusao} status={p.status} ativo={p.ativo} limites={limites} /></CelulaLista>
                <CelulaLista rotulo="Status">
                  <StatusPonto status={p.ativo ? p.status : "CANCELADO"}>{p.ativo ? status[p.status] : "Desativado"}</StatusPonto>
                </CelulaLista>
              </LinhaLista>
            );
          })}
        </TabelaLista>
      )}
    </div>
  );
}
