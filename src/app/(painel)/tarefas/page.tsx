/**
 * Página da rota `src/app/(painel)/tarefas/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import { interpretarResponsavel, urlExportacaoPdf } from "@/lib/filtro-responsavel";
import Link from "next/link";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { listarClientesParaProjeto, listarProjetosParaFiltro, listarPrazos, listarResponsaveisParaFiltro } from "@/lib/projetos-tarefas";
import { FiltrosListagens } from "../filtros-listagens";
import { interpretarBuscaLista } from "@/lib/busca-lista";
import { papelDoResponsavel } from "@/lib/papel-responsavel";
import { hrefDeOrdenacao, interpretarOrdem } from "@/lib/ordenacao-lista";
import { buscarEOrdenarTarefas, CHAVES_ORDEM_TAREFAS } from "@/lib/lista-tarefas";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { calcularDiasRestantes } from "@/lib/datas";
import { contarSituacoes, interpretarSituacao, rotulosSituacao, situacaoDoPrazo } from "@/lib/situacao-prazo";
import { codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { ROTULO_PERIODICIDADE } from "@/lib/projeto-detalhe-regras";
import { botaoSecundario } from "@/ui/botoes";
import { CelulaLista, CelulaPrazo, LinhaLista, LinkSecundario, StatusPonto, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";

const status: Record<string, string> = {
  A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento do cliente", VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada", PROTOCOLADO: "Protocolado", SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão", COM_EXIGENCIA_A_CUMPRIR: "Com exigência a cumprir", CONCLUIDO: "Concluída", CANCELADO: "Cancelada",
};

const COLUNAS = [
  { titulo: "Tarefa", largura: "30%" },
  { titulo: "Projeto e cliente", largura: "23%" },
  { titulo: "Responsável", largura: "15%" },
  { titulo: "Prazo", largura: "14%" },
  { titulo: "Status", largura: "18%" },
];

const ICONE_EXPORTAR = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>;

/** Linha abaixo do nome, como no protótipo: "TAR-… · 1/3 subtarefas · Recorrente: mensal". */
function ResumoTarefa({ codigo, progresso, periodicidade }: { codigo: string; progresso?: { concluidas: number; total: number }; periodicidade: keyof typeof ROTULO_PERIODICIDADE | null }) {
  return <TextoSecundario>
    <span className="tabular-nums text-faint">{codigo}</span>
    {progresso && progresso.total > 0 && <> · <span className="tabular-nums" aria-label={`${progresso.concluidas} de ${progresso.total} subtarefas concluídas`}>{progresso.concluidas}/{progresso.total} subtarefas</span></>}
    {periodicidade && <> · Recorrente: {ROTULO_PERIODICIDADE[periodicidade].toLowerCase()}</>}
  </TextoSecundario>;
}

export default async function TarefasPage({ searchParams }: { searchParams: Promise<{ responsavel?: string | string[]; cliente?: string; projeto?: string; situacao?: string | string[]; busca?: string | string[]; ordem?: string | string[]; todos?: string }> }) {
  // A página é administrativa; a action de domínio também verifica ADMIN antes de ler dados.
  const ctx = await exigirAcessoARota("/tarefas");
  const filtros = await searchParams;
  // A situação do prazo é aplicada nesta página, fora da consulta; a exportação em PDF a recebe junto dos demais filtros.
  // O seletor de tarefa saiu desta lista (protótipo, 10/12/2026); um `tarefa` antigo na URL é ignorado.
  const { situacao: situacaoParametro, ...filtrosDaConsulta } = filtros;
  delete (filtrosDaConsulta as { tarefa?: string }).tarefa;
  const hrefExportacao = urlExportacaoPdf("/api/exportacao-pdf/tarefas", { ...filtrosDaConsulta, situacao: typeof situacaoParametro === "string" ? situacaoParametro : undefined });
  const colunas = COLUNAS.map((coluna) => {
    const chave = coluna.titulo === "Tarefa" ? "tarefa" : coluna.titulo === "Prazo" ? "prazo" : null;
    if (!chave) return coluna;
    const ordemAtiva = interpretarOrdem(filtros.ordem, CHAVES_ORDEM_TAREFAS);
    return { ...coluna, ordenacao: { href: hrefDeOrdenacao("/tarefas", filtros, ordemAtiva, chave), direcao: ordemAtiva?.chave === chave ? ordemAtiva.direcao : null } };
  });
  // As subtarefas concluídas aparecem em toda linha, como no protótipo (10/12/2026; antes, só com filtro de responsável).
  const responsavelInvalido = interpretarResponsavel(filtros.responsavel).tipo === "invalido";
  const responsavelInicial = typeof filtros.responsavel === "string" ? filtros.responsavel : filtros.responsavel ? "invalido" : "";
  // Por padrão, concluídas e canceladas ficam fora; `todos=1` solicita a lista completa.
  const pendentes = filtros.todos !== "1";
  const busca = interpretarBuscaLista(filtros.busca);
  const ordem = interpretarOrdem(filtros.ordem, CHAVES_ORDEM_TAREFAS);
  // Busca lista, filtros e limites em paralelo, mantendo a consulta principal restrita no servidor.
  const [tarefasConsulta, projetos, clientes, limites, responsaveis] = await Promise.all([
    listarPrazos(ctx, { clienteId: filtros.cliente, projetoId: filtros.projeto, responsavel: filtros.responsavel, pendentes }, true),
    listarProjetosParaFiltro(ctx),
    listarClientesParaProjeto(ctx),
    buscarLimitesSemaforo(ctx),
    listarResponsaveisParaFiltro(ctx, "tarefas", { clienteId: filtros.cliente, projetoId: filtros.projeto, pendentes }),
  ]);

  // Cada tarefa recebe sua situação de prazo; as contagens dos botões usam a lista antes desse filtro.
  const situacaoFiltro = interpretarSituacao(situacaoParametro);
  const itens = buscarEOrdenarTarefas(tarefasConsulta, busca, ordem).map((tarefa) => ({
    tarefa,
    situacao: situacaoDoPrazo(
      { diasRestantes: tarefa.prazo ? calcularDiasRestantes(tarefa.prazo) : null, fechado: tarefa.status === "CONCLUIDO" || tarefa.status === "CANCELADO" || tarefa.ativo === false, emConferencia: !!tarefa.emConferenciaDesde },
      limites.diasAmareloAte,
    ),
  }));
  const contagens = contarSituacoes(itens.map((item) => item.situacao));
  // Itens abertos vêm antes dos concluídos e cancelados, mantendo a ordem da consulta dentro de cada grupo.
  const visiveis = (situacaoFiltro === "todos" ? itens : itens.filter((item) => item.situacao === situacaoFiltro))
    .sort((a, b) => Number(a.situacao === "fechado") - Number(b.situacao === "fechado"));

  return <div className="w-full max-w-[1280px]">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <h1 className="text-2xl leading-[1.2]">Tarefas</h1>
      <Link href={hrefExportacao} className={botaoSecundario} title="Exporta a lista com os filtros aplicados">{ICONE_EXPORTAR}Exportar PDF</Link>
    </div>
    <FiltrosListagens
      key={`${responsavelInicial}|${filtros.cliente ?? ""}|${filtros.projeto ?? ""}|${situacaoFiltro}`}
      rota="/tarefas"
      clientes={clientes}
      projetos={projetos.map(({ id, nome, cliente }) => ({ id, nome, cliente: { id: cliente.id, razaoSocial: cliente.razaoSocial } }))}
      tarefas={[]}
      responsaveis={responsaveis}
      responsavelInicial={responsavelInicial}
      clienteInicial={filtros.cliente}
      projetoInicial={filtros.projeto}
      situacaoInicial={situacaoFiltro}
      buscaInicial={busca}
      ordemAtual={filtros.ordem && typeof filtros.ordem === "string" ? filtros.ordem : ""}
      placeholderBusca="Buscar por tarefa, projeto, cliente ou ID"
      mostrarConcluidasInicial={!pendentes}
      incluirFiltroConcluidas
      ocultarTarefa
      rotulosSituacao={rotulosSituacao(limites.diasAmareloAte)}
      contagens={contagens}
      total={visiveis.length}
      singular="tarefa"
      plural="tarefas"
    />
    {responsavelInvalido && <p role="alert" className="mb-3 text-sm text-critico">Filtro de responsável inválido. Selecione um responsável ou “Todos os responsáveis”.</p>}
    {visiveis.length === 0 ? <Vazio titulo="Nenhuma tarefa nesta seleção." descricao="Não há tarefas ativas ou os filtros não encontraram tarefas." /> : (
      <TabelaLista rotulo="Tabela de tarefas" colunas={colunas}>
        {visiveis.map(({ tarefa }) => {
          const nomeResponsavel = tarefa.responsavel?.nome ?? tarefa.responsavelUsuario?.nome;
          return <LinhaLista key={tarefa.id}>
            <CelulaLista larga>
              <TituloLinha href={`/tarefas/${tarefa.id}`}>{tarefa.nome}</TituloLinha>
              <ResumoTarefa codigo={codigoTarefa(tarefa.projeto.cliente.numeroIdentificacao, tarefa.projeto.numeroLocal, tarefa.numeroLocal)} progresso={tarefa.progressoSubtarefas} periodicidade={tarefa.periodicidade} />
              {tarefa._count.subtarefas > 0 && <span className="mt-px block text-[12.5px] text-ambar">{tarefa._count.subtarefas} {tarefa._count.subtarefas === 1 ? "subtarefa aguarda" : "subtarefas aguardam"} atribuição</span>}
            </CelulaLista>
            <CelulaLista larga>
              <TextoPrincipal><LinkSecundario href={`/projetos/${tarefa.projeto.id}`}>{tarefa.projeto.nome}</LinkSecundario></TextoPrincipal>
              <TextoSecundario><LinkSecundario href={`/clientes/${tarefa.projeto.cliente.id}`} suave>{tarefa.projeto.cliente.razaoSocial}</LinkSecundario></TextoSecundario>
            </CelulaLista>
            <CelulaLista rotulo="Responsável">
              {nomeResponsavel ? <>
                <TextoPrincipal>{nomeResponsavel}</TextoPrincipal>
                <TextoSecundario>{papelDoResponsavel(tarefa)}</TextoSecundario>
              </> : <span className="text-faint">Sem responsável</span>}
            </CelulaLista>
            <CelulaLista rotulo="Prazo"><CelulaPrazo prazo={tarefa.prazo} status={tarefa.status} ativo={tarefa.ativo} limites={limites} emConferenciaDesde={tarefa.emConferenciaDesde} /></CelulaLista>
            <CelulaLista rotulo="Status"><StatusPonto status={tarefa.status}>{status[tarefa.status]}</StatusPonto></CelulaLista>
          </LinhaLista>;
        })}
      </TabelaLista>
    )}
  </div>;
}
