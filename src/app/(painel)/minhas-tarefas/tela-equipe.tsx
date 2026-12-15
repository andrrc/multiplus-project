import Link from "next/link";
import { interpretarBuscaLista } from "@/lib/busca-lista";
import { podeCobrarNaEquipe } from "@/lib/cobranca-regras";
import { codigoDoItem, papelNaEquipe, selecionarItensDaEquipe, type ItemDaEquipe } from "@/lib/itens-da-equipe";
import { rotulosDaEspera, type EsperasDoInterno } from "@/lib/aguardando-outras-pessoas";
import { interpretarTipoLista, ROTULOS_STATUS_LISTA } from "@/lib/minhas-tarefas-lista";
import { ROTULO_PERIODICIDADE } from "@/lib/projeto-detalhe-regras";
import type { LimitesSemaforo } from "@/lib/semaforo";
import { interpretarSituacao, rotulosSituacao } from "@/lib/situacao-prazo";
import { botaoPrimarioPequeno, botaoSecundarioPequeno } from "@/ui/botoes";
import { CelulaLista, CelulaPrazo, LinhaLista, StatusPonto, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";
import { concluirSubtarefaFormAction, concluirTarefaFormAction } from "@/app/(painel)/projetos/actions";
import { BotaoCobrar } from "../cobranca/botao-cobrar";
import { FiltrosListagens } from "../filtros-listagens";
import { BotaoConcluir } from "./botao-concluir";

export type ParametrosEquipe = {
  situacao?: string | string[];
  busca?: string | string[];
  cliente?: string;
  projeto?: string;
  responsavel?: string | string[];
  tipo?: string | string[];
  todos?: string;
  aguardando?: string;
};

// Como no protótipo: a coluna de ação não tem título.
const COLUNAS = [
  { titulo: "Item", largura: "28%" },
  { titulo: "Projeto e cliente", largura: "19%" },
  { titulo: "Responsável", largura: "14%" },
  { titulo: "Prazo", largura: "13%" },
  { titulo: "Status", largura: "15%" },
  { titulo: "", largura: "11%" },
];

/**
 * Aba "Da equipe" de Minhas tarefas: tarefas e subtarefas abertas nos projetos do colaborador interno, de todos os responsáveis.
 * Nos itens de outras pessoas ele só consulta, confere ("Conferir", quando um colaborador externo enviou comprovante) e cobra
 * ("Cobrar", no item atrasado cujo responsável tem conta, Fase 4b-1). Nos itens em que ele é o responsável há o mesmo
 * "Concluir" da aba "Minhas" (decisão de 11/12/2026, protótipo `colaborador-interno/02-minhas-tarefas`).
 */
export function TelaEquipe({ todos, parametros, limites, esperas }: { todos: readonly ItemDaEquipe[]; parametros: ParametrosEquipe; limites: LimitesSemaforo; esperas: EsperasDoInterno }) {
  const busca = interpretarBuscaLista(parametros.busca);
  const clienteId = typeof parametros.cliente === "string" ? parametros.cliente : "";
  const projetoId = typeof parametros.projeto === "string" ? parametros.projeto : "";
  const tipoFiltro = interpretarTipoLista(parametros.tipo);
  const responsavelParametro = typeof parametros.responsavel === "string" ? parametros.responsavel : "";
  const mostrarConcluidas = parametros.todos === "1";
  const soAguardando = parametros.aguardando === "1";

  const situacaoFiltro = interpretarSituacao(parametros.situacao);
  const { clientes, projetos, responsaveis, totalAguardando, contagemTipo, contagens, visiveis } = selecionarItensDaEquipe(
    todos, { busca, clienteId, projetoId, tipo: tipoFiltro, responsavel: parametros.responsavel, situacao: situacaoFiltro, mostrarConcluidas, soAguardando }, limites.diasAmareloAte, esperas,
  );

  return (
    <>
      <FiltrosListagens
        key={`equipe|${clienteId}|${projetoId}|${responsavelParametro}|${situacaoFiltro}|${tipoFiltro}|${mostrarConcluidas}|${soAguardando}`}
        rota="/minhas-tarefas"
        aba="equipe"
        clientes={clientes}
        projetos={projetos}
        tarefas={[]}
        responsaveis={responsaveis}
        responsavelInicial={responsavelParametro}
        ocultarTarefa
        botaoAguardando={{ total: totalAguardando, ativoInicial: soAguardando }}
        tipoLista={{ inicial: tipoFiltro, contagens: contagemTipo }}
        clienteInicial={clienteId}
        projetoInicial={projetoId}
        buscaInicial={busca}
        placeholderBusca="Buscar por nome, projeto, cliente ou ID"
        incluirFiltroConcluidas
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
          titulo={todos.length === 0 ? "Nada nos seus projetos ainda." : "Nenhum item nesta seleção."}
          descricao={todos.length === 0 ? "Quando houver tarefas nos projetos atribuídos a você, elas aparecem aqui." : "Ajuste a busca ou os filtros."}
        />
      ) : (
        <TabelaLista rotulo="Tabela de itens da equipe" colunas={COLUNAS}>
          {visiveis.map(({ item, situacao, motivo }) => {
            const href = `/minhas-tarefas/${item.tarefaId}${item.tipo === "subtarefa" ? `?subtarefa=${item.id}#subtarefa-${item.id}` : ""}`;
            return (
              <LinhaLista key={item.chave}>
                <CelulaLista larga>
                  <TituloLinha href={href}>
                    <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{item.tipo === "tarefa" ? "Tarefa" : "Subtarefa"}</span>{" "}
                    {item.titulo}
                  </TituloLinha>
                  <TextoSecundario>
                    <span className="tabular-nums text-faint">{codigoDoItem(item)}</span>
                    {item.tarefaNome && <span> · em {item.tarefaNome}</span>}
                    {item.progresso && <span className="tabular-nums"> · {item.progresso.concluidas}/{item.progresso.total} subtarefas</span>}
                    {item.periodicidade && <span> · Recorrente: {ROTULO_PERIODICIDADE[item.periodicidade].toLowerCase()}</span>}
                  </TextoSecundario>
                </CelulaLista>
                <CelulaLista larga>
                  <TextoPrincipal>{item.projeto.nome}</TextoPrincipal>
                  <TextoSecundario>{item.cliente.razaoSocial}</TextoSecundario>
                </CelulaLista>
                <CelulaLista rotulo="Responsável">
                  {item.responsaveis.length === 0 ? <TextoSecundario>Sem responsável</TextoSecundario> : item.responsaveis.map((r) => (
                    <span key={r.valor} className="block min-w-0">
                      <span className="block truncate text-ink max-md:whitespace-normal">{r.voce ? <b className="font-semibold">Você</b> : r.nome}</span>
                      <TextoSecundario>{papelNaEquipe(r)}</TextoSecundario>
                    </span>
                  ))}
                </CelulaLista>
                <CelulaLista rotulo="Prazo"><CelulaPrazo prazo={item.prazo} status={item.status} ativo limites={limites} emConferenciaDesde={item.emConferenciaDesde} /></CelulaLista>
                <CelulaLista rotulo="Status"><StatusPonto status={item.status}>{ROTULOS_STATUS_LISTA[item.status] ?? item.status}</StatusPonto></CelulaLista>
                <CelulaLista alinharADireita>
                  {/* Acima do link esticado do título, para os botões continuarem clicáveis. */}
                  <div className="relative z-10 flex flex-wrap items-center justify-end gap-1.5 max-md:justify-start">
                    {motivo === "conferir" && (
                      <Link href={href} className={botaoPrimarioPequeno} title="Um colaborador externo enviou comprovantes: abra o item para conferir.">Conferir</Link>
                    )}
                    {(motivo === undefined || motivo === "responsavel") && podeCobrarNaEquipe({ atrasado: situacao === "atrasado", emConferenciaDesde: item.emConferenciaDesde, responsaveis: item.responsaveis }) && (
                      <BotaoCobrar tarefaId={item.tarefaId} tipo={item.tipo === "tarefa" ? "TAREFA" : "SUBTAREFA"} itemId={item.id} rotulo="Cobrar" comoLink />
                    )}
                    {item.acao === "concluir" && (
                      <BotaoConcluir titulo={item.titulo} concluir={(item.tipo === "tarefa" ? concluirTarefaFormAction : concluirSubtarefaFormAction).bind(null, item.id)}
                        apoio={item.permiteAnexoApoio ? { tipo: item.tipo === "tarefa" ? "TAREFA" : "SUBTAREFA", itemId: item.id } : undefined} />
                    )}
                    {item.acao === "comprovante" && (
                      <Link href={`/minhas-tarefas/${item.tarefaId}`} className={botaoSecundarioPequeno} title="Este item exige comprovante: envie os arquivos na página dele.">Enviar comprovante</Link>
                    )}
                    {(motivo === "confirmacao" || motivo === "responsavel") && <span className="text-[12.5px] text-cinza">{rotulosDaEspera[motivo]}</span>}
                  </div>
                </CelulaLista>
              </LinhaLista>
            );
          })}
        </TabelaLista>
      )}
    </>
  );
}
