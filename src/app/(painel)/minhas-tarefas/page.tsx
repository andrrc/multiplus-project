/**
 * Página da rota `src/app/(painel)/minhas-tarefas/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import { auth } from "@/server/auth";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { listarSubtarefasAtribuidas, listarTarefasAtribuidas } from "@/lib/projetos-tarefas";
import { concluirSubtarefaFormAction, concluirTarefaFormAction } from "@/app/(painel)/projetos/actions";
import { acaoDaLinha, interpretarAba, interpretarTipoLista, ROTULOS_STATUS_LISTA as status } from "@/lib/minhas-tarefas-lista";
import { AbasMinhasTarefas } from "./abas";
import { TelaEquipe, type ParametrosEquipe } from "./tela-equipe";
import { selecionarMinhas, type SubtarefaMinha, type TarefaMinha } from "@/lib/minhas-tarefas-selecao";
import { botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";
import Link from "next/link";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { interpretarSituacao, rotulosSituacao } from "@/lib/situacao-prazo";
import { FiltrosListagens } from "../filtros-listagens";
import { interpretarBuscaLista } from "@/lib/busca-lista";
import { TelaTarefasExterno } from "./tela-externo";
import { CelulaLista, CelulaPrazo, LinhaLista, StatusPonto, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";


const COLUNAS = [
  { titulo: "Item", largura: "32%" },
  { titulo: "Projeto e cliente", largura: "23%" },
  { titulo: "Prazo", largura: "14%" },
  { titulo: "Status", largura: "17%" },
  { titulo: "Ação", largura: "14%" },
];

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
  aguardam: number;
  projeto: { nome: string };
  cliente: { razaoSocial: string };
  prazo: Date | null;
  status: string;
  /** Envio com comprovante aguardando conferência: o prazo não conta (etapa 2). */
  emConferenciaDesde?: Date | null;
  aguardandoOutras: boolean;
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
    aguardam: t._count.subtarefas,
    projeto: { nome: t.projeto.nome },
    cliente: { razaoSocial: t.projeto.cliente.razaoSocial },
    prazo: t.prazo,
    status: t.status,
    emConferenciaDesde: t.emConferenciaDesde,
    aguardandoOutras: t.aguardandoOutras,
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
    aguardam: 0,
    projeto: { nome: s.tarefa.projeto.nome },
    cliente: { razaoSocial: s.tarefa.projeto.cliente.razaoSocial },
    prazo: s.prazo,
    status: s.status,
    emConferenciaDesde: s.emConferenciaDesde,
    aguardandoOutras: false,
    acao: acaoDaLinha({ tipo: "subtarefa", meu: true, status: s.status, ativo: s.ativo, comprovanteExigido: s.comprovanteExigido, pedidoPendente: s.pedidoPendente }),
});

export default async function MinhasTarefasPage({ searchParams }: { searchParams: Promise<{ situacao?: string | string[]; busca?: string | string[]; cliente?: string; projeto?: string; aguardando?: string; tipo?: string | string[]; aba?: string | string[]; responsavel?: string | string[]; todos?: string }> }) {
  const ctx = await exigirAcessoARota("/minhas-tarefas");
  const parametros = await searchParams;
  const { situacao: situacaoParametro, busca: buscaParametro, cliente, projeto, aguardando, tipo: tipoParametro } = parametros;

  // A aba "Da equipe" é só do colaborador interno: os projetos dele, de todos os responsáveis, só para leitura.
  if (ctx.perfil === "ADMIN_INTERNO" && interpretarAba(parametros.aba) === "equipe") {
    const limitesEquipe = await buscarLimitesSemaforo(ctx);
    return (
      <div className="w-full max-w-[1280px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-2xl">Minhas tarefas</h1>
          {/* A exportação leva a aba e os filtros da tela. */}
          <Link
            href={urlExportacaoPdf("/api/exportacao-pdf/minhas-tarefas", {
              aba: "equipe",
              cliente: typeof cliente === "string" ? cliente : undefined,
              projeto: typeof projeto === "string" ? projeto : undefined,
              responsavel: typeof parametros.responsavel === "string" ? parametros.responsavel : undefined,
              busca: typeof buscaParametro === "string" ? buscaParametro : undefined,
              situacao: typeof situacaoParametro === "string" ? situacaoParametro : undefined,
              tipo: typeof tipoParametro === "string" ? tipoParametro : undefined,
              todos: parametros.todos === "1" ? "1" : undefined,
            })}
            className={botaoSecundario}
            title="Exporta a lista com os filtros aplicados"
          >Exportar PDF</Link>
        </div>
        <p className="mt-1 text-sm text-cinza">Tudo o que está aberto nos projetos atribuídos a você, de todos os responsáveis. Aqui você só consulta e confere.</p>
        <AbasMinhasTarefas atual="equipe" />
        <div className="mt-4"><TelaEquipe ctx={ctx} parametros={parametros as ParametrosEquipe} limites={limitesEquipe} /></div>
      </div>
    );
  }
  const [tarefas, subtarefasDoColaborador, limites] = await Promise.all([
    listarTarefasAtribuidas(ctx),
    // As subtarefas entram na lista só para o colaborador interno; o externo tem a tela própria, abaixo.
    ctx.perfil === "ADMIN_INTERNO" ? listarSubtarefasAtribuidas(ctx) : Promise.resolve([]),
    buscarLimitesSemaforo(ctx),
  ]);

  // O colaborador externo tem uma tela própria, pensada para o celular; os dados são os mesmos.
  if (ctx.perfil === "ADMIN_EXTERNO") {
    const sessao = await auth();
    return <TelaTarefasExterno nome={sessao?.user?.name ?? ""} tarefas={tarefas} limites={limites} />;
  }

  // Busca, cliente, projeto, tipo e situação valem sobre as tarefas e subtarefas que a consulta já entregou a este colaborador.
  // A seleção é a mesma função que o PDF usa, então a exportação traz a lista que a tela mostra.
  const busca = interpretarBuscaLista(buscaParametro);
  const clienteId = typeof cliente === "string" ? cliente : "";
  const projetoId = typeof projeto === "string" ? projeto : "";
  const tipoFiltro = interpretarTipoLista(tipoParametro);
  const soAguardando = aguardando === "1";
  const situacaoFiltro = interpretarSituacao(situacaoParametro);
  const selecao = selecionarMinhas(tarefas, subtarefasDoColaborador, { busca, clienteId, projetoId, tipo: tipoFiltro, situacao: situacaoFiltro, soAguardando }, limites.diasAmareloAte);
  const { clientes, projetos, totalAguardando, contagemTipo, contagens } = selecao;
  const visiveis = selecao.visiveis.map(({ item, situacao }) => ({ linha: item.tipo === "tarefa" ? linhaDaTarefa(item.tarefa) : linhaDaSubtarefa(item.subtarefa), situacao }));
  const semItens = tarefas.length === 0 && subtarefasDoColaborador.length === 0;

  return (
    <div className="w-full max-w-[1280px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl">Minhas tarefas</h1>
        {ctx.perfil === "ADMIN_INTERNO" && (
          <Link
            href={urlExportacaoPdf("/api/exportacao-pdf/minhas-tarefas", {
              cliente: clienteId, projeto: projetoId, busca,
              situacao: situacaoFiltro === "todos" ? undefined : situacaoFiltro,
              tipo: tipoFiltro === "todos" ? undefined : tipoFiltro,
              aguardando: soAguardando ? "1" : undefined,
            })}
            className={botaoSecundario}
            title="Exporta a lista com os filtros aplicados"
          >Exportar PDF</Link>
        )}
      </div>
      <p className="mt-1 text-sm text-cinza">Tarefas e subtarefas em que você é o responsável, em ordem de prazo.</p>
      {ctx.perfil === "ADMIN_INTERNO" && <AbasMinhasTarefas atual="minhas" />}

      <FiltrosListagens
        key={`${clienteId}|${projetoId}|${situacaoFiltro}|${soAguardando}|${tipoFiltro}`}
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
          {visiveis.map(({ linha: l }) => (
            <LinhaLista key={l.chave}>
              <CelulaLista larga>
                <TituloLinha href={`/minhas-tarefas/${l.tarefaOrigem?.id ?? l.id}`}>{l.titulo}</TituloLinha>
                <TextoSecundario>
                  <span className="tabular-nums text-faint">{l.codigo}</span>
                  {l.tarefaOrigem && <span> · Subtarefa de {l.tarefaOrigem.nome}</span>}
                  {l.complemento && <span className="tabular-nums"> · {l.complemento}</span>}
                </TextoSecundario>
                {l.aguardam > 0 && <span className="mt-px block text-[12.5px] text-ambar">{l.aguardam} {l.aguardam === 1 ? "subtarefa aguarda" : "subtarefas aguardam"} atribuição</span>}
              </CelulaLista>
              <CelulaLista larga>
                <TextoPrincipal>{l.projeto.nome}</TextoPrincipal>
                <TextoSecundario>{l.cliente.razaoSocial}</TextoSecundario>
              </CelulaLista>
              <CelulaLista rotulo="Prazo"><CelulaPrazo prazo={l.prazo} status={l.status} ativo limites={limites} emConferenciaDesde={l.emConferenciaDesde} /></CelulaLista>
              <CelulaLista rotulo="Status"><StatusPonto status={l.status}>{status[l.status] ?? l.status}</StatusPonto></CelulaLista>
              <CelulaLista rotulo="Ação">
                {/* Acima do link esticado do título, para o botão continuar clicável. */}
                <div className="relative z-10">
                  {l.acao === "concluir" && (
                    <form action={(l.tipo === "tarefa" ? concluirTarefaFormAction : concluirSubtarefaFormAction).bind(null, l.id)}>
                      <button className={botaoSecundarioPequeno} title="Envia o pedido de conclusão; a administração confirma.">Concluir</button>
                    </form>
                  )}
                  {l.acao === "comprovante" && (
                    <Link href={`/minhas-tarefas/${l.tarefaOrigem?.id ?? l.id}`} className={botaoSecundarioPequeno} title="Este item exige comprovante: envie os arquivos na página dele.">Enviar comprovante</Link>
                  )}
                  {l.acao === null && l.aguardandoOutras && <span className="text-[12.5px] text-cinza">Aguardando outras pessoas</span>}
                </div>
              </CelulaLista>
            </LinhaLista>
          ))}
        </TabelaLista>
      )}
    </div>
  );
}
