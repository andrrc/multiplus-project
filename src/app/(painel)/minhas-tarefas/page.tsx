/**
 * Página da rota `src/app/(painel)/minhas-tarefas/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import { auth } from "@/server/auth";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { carregarTrabalhoDoInterno, listarSubtarefasAtribuidas, listarTarefasAtribuidas } from "@/lib/projetos-tarefas";
import { rotulosDaEspera } from "@/lib/aguardando-outras-pessoas";
import { concluirSubtarefaFormAction, concluirTarefaFormAction } from "@/app/(painel)/projetos/actions";
import { acaoDaLinha, interpretarAba, interpretarTipoLista, ROTULOS_STATUS_LISTA as status } from "@/lib/minhas-tarefas-lista";
import { AbasMinhasTarefas } from "./abas";
import { BotaoConcluir } from "./botao-concluir";
import { TelaEquipe, type ParametrosEquipe } from "./tela-equipe";
import { selecionarMinhas, type ParametrosMinhas, type SubtarefaMinha, type TarefaMinha } from "@/lib/minhas-tarefas-selecao";
import { contarItensDaEquipeAbertos, listarItensDaEquipe, selecionarItensDaEquipe } from "@/lib/itens-da-equipe";
import { botaoPrimarioPequeno, botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";
import Link from "next/link";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { ROTULO_PERIODICIDADE } from "@/lib/projeto-detalhe-regras";
import { interpretarSituacao, rotulosSituacao } from "@/lib/situacao-prazo";
import { FiltrosListagens } from "../filtros-listagens";
import { interpretarBuscaLista } from "@/lib/busca-lista";
import { TelaTarefasExterno } from "./tela-externo";
import { CelulaLista, CelulaPrazo, LinhaLista, StatusPonto, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";

// Como no protótipo: a coluna de ação não tem título.
const COLUNAS = [
  { titulo: "Item", largura: "32%" },
  { titulo: "Projeto e cliente", largura: "23%" },
  { titulo: "Prazo", largura: "14%" },
  { titulo: "Status", largura: "17%" },
  { titulo: "", largura: "14%" },
];

const ICONE_EXPORTAR = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>;

/** Seleção sem filtro nenhum: é o que a contagem da aba "Minhas" mostra. */
const SEM_FILTROS: ParametrosMinhas = { busca: "", clienteId: "", projetoId: "", tipo: "todos", situacao: "todos", soAguardando: false };

/** Linha da lista: uma tarefa ou uma subtarefa do colaborador, já com a situação do prazo e a ação da linha. */
type LinhaMinhas = {
  chave: string;
  tipo: "tarefa" | "subtarefa";
  id: string;
  titulo: string;
  codigo: string;
  /** Tarefa de origem, quando a linha é uma subtarefa. */
  tarefaOrigem?: { id: string; nome: string };
  complemento?: string;
  periodicidade: keyof typeof ROTULO_PERIODICIDADE | null;
  aguardam: number;
  projeto: { nome: string };
  cliente: { razaoSocial: string };
  prazo: Date | null;
  status: string;
  /** Envio com comprovante aguardando conferência: o prazo não conta (etapa 2). */
  emConferenciaDesde?: Date | null;
  acao: ReturnType<typeof acaoDaLinha>;
};

/** Linha da lista para uma tarefa do colaborador. */
const linhaDaTarefa = (t: TarefaMinha): LinhaMinhas => ({
    chave: `tarefa:${t.id}`,
    tipo: "tarefa",
    id: t.id,
    titulo: t.nome,
    codigo: codigoTarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal),
    complemento: t.subtarefas.length > 0 ? `${t.subtarefas.filter((s) => s.status === "CONCLUIDO").length}/${t.subtarefas.length} subtarefas` : undefined,
    periodicidade: t.periodicidade,
    aguardam: t._count.subtarefas,
    projeto: { nome: t.projeto.nome },
    cliente: { razaoSocial: t.projeto.cliente.razaoSocial },
    prazo: t.prazo,
    status: t.status,
    emConferenciaDesde: t.emConferenciaDesde,
    acao: acaoDaLinha({ tipo: "tarefa", meu: t.meu, status: t.status, ativo: t.ativo, comprovanteExigido: t.comprovanteExigido, pedidoPendente: t.solicitacoesConclusao.length > 0 }),
});

/** Linha da lista para uma subtarefa do colaborador. */
const linhaDaSubtarefa = (s: SubtarefaMinha): LinhaMinhas => ({
    chave: `subtarefa:${s.id}`,
    tipo: "subtarefa",
    id: s.id,
    titulo: s.titulo,
    codigo: codigoSubtarefa(s.tarefa.projeto.cliente.numeroIdentificacao, s.tarefa.projeto.numeroLocal, s.tarefa.numeroLocal, s.numeroLocal),
    tarefaOrigem: { id: s.tarefa.id, nome: s.tarefa.nome },
    periodicidade: null,
    aguardam: 0,
    projeto: { nome: s.tarefa.projeto.nome },
    cliente: { razaoSocial: s.tarefa.projeto.cliente.razaoSocial },
    prazo: s.prazo,
    status: s.status,
    emConferenciaDesde: s.emConferenciaDesde,
    acao: acaoDaLinha({ tipo: "subtarefa", meu: true, status: s.status, ativo: s.ativo, comprovanteExigido: s.comprovanteExigido, pedidoPendente: s.pedidoPendente }),
});

export default async function MinhasTarefasPage({ searchParams }: { searchParams: Promise<{ situacao?: string | string[]; busca?: string | string[]; cliente?: string; projeto?: string; aguardando?: string; tipo?: string | string[]; aba?: string | string[]; responsavel?: string | string[]; todos?: string }> }) {
  const ctx = await exigirAcessoARota("/minhas-tarefas");
  const parametros = await searchParams;
  const { situacao: situacaoParametro, busca: buscaParametro, cliente, projeto, aguardando, tipo: tipoParametro } = parametros;

  // O colaborador externo tem uma tela própria, pensada para o celular; os dados são os mesmos.
  if (ctx.perfil === "ADMIN_EXTERNO") {
    const [tarefasExterno, limitesExterno, sessao] = await Promise.all([listarTarefasAtribuidas(ctx), buscarLimitesSemaforo(ctx), auth()]);
    return <TelaTarefasExterno nome={sessao?.user?.name ?? ""} tarefas={tarefasExterno} limites={limitesExterno} />;
  }

  const interno = ctx.perfil === "ADMIN_INTERNO";
  const naEquipe = interno && interpretarAba(parametros.aba) === "equipe";
  // As duas abas mostram a contagem uma da outra. A lista da equipe só é carregada na aba dela; na aba "Minhas" basta a contagem.
  const [{ tarefas, esperas }, subtarefasDoColaborador, itensDaEquipe, contagemEquipe, limites] = await Promise.all([
    carregarTrabalhoDoInterno(ctx),
    interno ? listarSubtarefasAtribuidas(ctx) : Promise.resolve([]),
    naEquipe ? listarItensDaEquipe(ctx) : Promise.resolve([]),
    interno && !naEquipe ? contarItensDaEquipeAbertos(ctx) : Promise.resolve(0),
    buscarLimitesSemaforo(ctx),
  ]);
  const contagensAbas = {
    minhas: selecionarMinhas(tarefas, subtarefasDoColaborador, SEM_FILTROS, limites.diasAmareloAte, esperas).visiveis.length,
    equipe: naEquipe
      ? selecionarItensDaEquipe(itensDaEquipe, { ...SEM_FILTROS, responsavel: undefined, mostrarConcluidas: false }, limites.diasAmareloAte, esperas).visiveis.length
      : contagemEquipe,
  };

  const busca = interpretarBuscaLista(buscaParametro);
  const clienteId = typeof cliente === "string" ? cliente : "";
  const projetoId = typeof projeto === "string" ? projeto : "";
  const tipoFiltro = interpretarTipoLista(tipoParametro);
  const situacaoFiltro = interpretarSituacao(situacaoParametro);
  const mostrarConcluidas = parametros.todos === "1";

  // A exportação leva a aba e os filtros da tela.
  const exportar = interno && (
    <Link
      href={urlExportacaoPdf("/api/exportacao-pdf/minhas-tarefas", {
        aba: naEquipe ? "equipe" : undefined,
        cliente: clienteId || undefined,
        projeto: projetoId || undefined,
        responsavel: naEquipe && typeof parametros.responsavel === "string" ? parametros.responsavel : undefined,
        busca: busca || undefined,
        situacao: situacaoFiltro === "todos" ? undefined : situacaoFiltro,
        tipo: tipoFiltro === "todos" ? undefined : tipoFiltro,
        aguardando: aguardando === "1" ? "1" : undefined,
        todos: mostrarConcluidas ? "1" : undefined,
      })}
      className={botaoSecundario}
      title="Exporta a lista com os filtros aplicados"
    >{ICONE_EXPORTAR}Exportar PDF</Link>
  );

  const cabecalho = (dica: string) => (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl">Minhas tarefas</h1>
        {exportar}
      </div>
      {interno && <AbasMinhasTarefas atual={naEquipe ? "equipe" : "minhas"} contagens={contagensAbas} />}
      <p className="mt-3 text-sm text-cinza">{dica}</p>
    </>
  );

  // A aba "Da equipe" é só do colaborador interno: os projetos dele, de todos os responsáveis.
  if (naEquipe) {
    return (
      <div className="w-full max-w-[1280px]">
        {cabecalho("Tudo o que está aberto nos projetos atribuídos a você, de todos os responsáveis. Nos itens de outras pessoas você consulta, confere e cobra.")}
        <div className="mt-4"><TelaEquipe todos={itensDaEquipe} parametros={parametros as ParametrosEquipe} limites={limites} esperas={esperas} /></div>
      </div>
    );
  }

  // Busca, cliente, projeto, tipo e situação valem sobre as tarefas e subtarefas que a consulta já entregou a este colaborador.
  // A seleção é a mesma função que o PDF usa, então a exportação traz a lista que a tela mostra.
  const soAguardando = aguardando === "1";
  const selecao = selecionarMinhas(tarefas, subtarefasDoColaborador, { busca, clienteId, projetoId, tipo: tipoFiltro, situacao: situacaoFiltro, soAguardando, mostrarConcluidas }, limites.diasAmareloAte, esperas);
  const { clientes, projetos, totalAguardando, contagemTipo, contagens } = selecao;
  const visiveis = selecao.visiveis.map(({ item, motivo }) => ({ linha: item.tipo === "tarefa" ? linhaDaTarefa(item.tarefa) : linhaDaSubtarefa(item.subtarefa), motivo }));
  const semItens = tarefas.length === 0 && subtarefasDoColaborador.length === 0;

  return (
    <div className="w-full max-w-[1280px]">
      {cabecalho("Tarefas e subtarefas em que você atua. Os itens em espera aparecem depois dos que você pode executar.")}

      <FiltrosListagens
        key={`${clienteId}|${projetoId}|${situacaoFiltro}|${soAguardando}|${tipoFiltro}|${mostrarConcluidas}`}
        rota="/minhas-tarefas"
        clientes={clientes}
        projetos={projetos}
        tarefas={[]}
        responsaveis={[]}
        ocultarTarefa
        ocultarResponsavel
        botaoAguardando={{ total: totalAguardando, ativoInicial: soAguardando }}
        tipoLista={{ inicial: tipoFiltro, contagens: contagemTipo }}
        clienteInicial={clienteId}
        projetoInicial={projetoId}
        buscaInicial={busca}
        placeholderBusca="Buscar por nome, projeto, cliente ou ID"
        incluirFiltroConcluidas={interno}
        mostrarConcluidasInicial={mostrarConcluidas}
        situacaoInicial={situacaoFiltro}
        rotulosSituacao={rotulosSituacao(limites.diasAmareloAte)}
        contagens={contagens}
        total={visiveis.length}
        singular="item"
        plural="itens"
      />

      {visiveis.length === 0 ? (
        <Vazio
          titulo={semItens ? "Nada atribuído a você ainda." : "Nenhum item nesta seleção."}
          descricao={semItens ? "Quando uma tarefa ou subtarefa for atribuída a você, ela aparece aqui." : "Ajuste a busca ou os filtros."}
        />
      ) : (
        <TabelaLista rotulo="Tabela de minhas tarefas" colunas={COLUNAS}>
          {visiveis.map(({ linha: l, motivo }) => (
            <LinhaLista key={l.chave}>
              <CelulaLista larga>
                <TituloLinha href={`/minhas-tarefas/${l.tarefaOrigem?.id ?? l.id}`}>
                  <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{l.tipo === "tarefa" ? "Tarefa" : "Subtarefa"}</span>{" "}
                  {l.titulo}
                </TituloLinha>
                <TextoSecundario>
                  <span className="tabular-nums text-faint">{l.codigo}</span>
                  {l.tarefaOrigem && <span> · em {l.tarefaOrigem.nome}</span>}
                  {l.complemento && <span className="tabular-nums"> · {l.complemento}</span>}
                  {l.periodicidade && <span> · Recorrente: {ROTULO_PERIODICIDADE[l.periodicidade].toLowerCase()}</span>}
                </TextoSecundario>
                {l.aguardam > 0 && <span className="mt-px block text-[12.5px] text-ambar">{l.aguardam} {l.aguardam === 1 ? "subtarefa aguarda" : "subtarefas aguardam"} atribuição</span>}
              </CelulaLista>
              <CelulaLista larga>
                <TextoPrincipal>{l.projeto.nome}</TextoPrincipal>
                <TextoSecundario>{l.cliente.razaoSocial}</TextoSecundario>
              </CelulaLista>
              <CelulaLista rotulo="Prazo"><CelulaPrazo prazo={l.prazo} status={l.status} ativo limites={limites} emConferenciaDesde={l.emConferenciaDesde} /></CelulaLista>
              <CelulaLista rotulo="Status"><StatusPonto status={l.status}>{status[l.status] ?? l.status}</StatusPonto></CelulaLista>
              <CelulaLista alinharADireita>
                {/* Acima do link esticado do título, para o botão continuar clicável. */}
                <div className="relative z-10 flex flex-wrap items-center justify-end gap-1.5 max-md:justify-start">
                  {l.acao === "concluir" && (
                    <BotaoConcluir titulo={l.titulo} concluir={(l.tipo === "tarefa" ? concluirTarefaFormAction : concluirSubtarefaFormAction).bind(null, l.id)}
                      apoio={{ tipo: l.tipo === "tarefa" ? "TAREFA" : "SUBTAREFA", itemId: l.id }} />
                  )}
                  {l.acao === "comprovante" && (
                    <Link href={`/minhas-tarefas/${l.tarefaOrigem?.id ?? l.id}`} className={botaoSecundarioPequeno} title="Este item exige comprovante: envie os arquivos na página dele.">Enviar comprovante</Link>
                  )}
                  {motivo === "conferir" && <Link href={`/minhas-tarefas/${l.tarefaOrigem?.id ?? l.id}${l.tarefaOrigem ? `?subtarefa=${l.id}#subtarefa-${l.id}` : ""}`} className={botaoPrimarioPequeno}>Conferir</Link>}
                  {(motivo === "confirmacao" || motivo === "responsavel") && <span className="text-[12.5px] text-cinza">{rotulosDaEspera[motivo]}</span>}
                </div>
              </CelulaLista>
            </LinhaLista>
          ))}
        </TabelaLista>
      )}
    </div>
  );
}
