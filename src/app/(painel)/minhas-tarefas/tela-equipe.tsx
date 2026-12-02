import Link from "next/link";
import { interpretarBuscaLista } from "@/lib/busca-lista";
import { podeCobrarNaEquipe } from "@/lib/cobranca-regras";
import { codigoDoItem, listarItensDaEquipe, podeConferirNaEquipe, selecionarItensDaEquipe, textoDosResponsaveis } from "@/lib/itens-da-equipe";
import { interpretarTipoLista, ROTULOS_STATUS_LISTA } from "@/lib/minhas-tarefas-lista";
import type { ContextoUsuario } from "@/lib/prisma-app";
import type { LimitesSemaforo } from "@/lib/semaforo";
import { interpretarSituacao, rotulosSituacao } from "@/lib/situacao-prazo";
import { botaoSecundarioPequeno } from "@/ui/botoes";
import { CelulaLista, CelulaPrazo, LinhaLista, StatusPonto, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";
import { BotaoCobrar } from "../cobranca/botao-cobrar";
import { FiltrosListagens } from "../filtros-listagens";

export type ParametrosEquipe = {
  situacao?: string | string[];
  busca?: string | string[];
  cliente?: string;
  projeto?: string;
  responsavel?: string | string[];
  tipo?: string | string[];
  todos?: string;
};

const COLUNAS = [
  { titulo: "Item", largura: "34%" },
  { titulo: "Projeto e cliente", largura: "23%" },
  { titulo: "Prazo", largura: "14%" },
  { titulo: "Status", largura: "16%" },
  { titulo: "Ação", largura: "13%" },
];

/**
 * Aba "Da equipe" de Minhas tarefas: tarefas e subtarefas abertas nos projetos do colaborador interno, de todos os responsáveis,
 * só para leitura. As ações são "Conferir", que abre a página do item (onde a conferência já existe) quando um colaborador
 * externo enviou comprovante, e "Cobrar", só no item atrasado cujo responsável tem conta (Fase 4b-1, decisão 5 da análise).
 * Concluir não existe aqui: é da aba "Minhas".
 */
export async function TelaEquipe({ ctx, parametros, limites }: { ctx: ContextoUsuario; parametros: ParametrosEquipe; limites: LimitesSemaforo }) {
  const todos = await listarItensDaEquipe(ctx);
  const busca = interpretarBuscaLista(parametros.busca);
  const clienteId = typeof parametros.cliente === "string" ? parametros.cliente : "";
  const projetoId = typeof parametros.projeto === "string" ? parametros.projeto : "";
  const tipoFiltro = interpretarTipoLista(parametros.tipo);
  const responsavelParametro = typeof parametros.responsavel === "string" ? parametros.responsavel : "";
  const mostrarConcluidas = parametros.todos === "1";

  const situacaoFiltro = interpretarSituacao(parametros.situacao);
  const { clientes, projetos, responsaveis, contagemTipo, contagens, visiveis } = selecionarItensDaEquipe(
    todos, { busca, clienteId, projetoId, tipo: tipoFiltro, responsavel: parametros.responsavel, situacao: situacaoFiltro, mostrarConcluidas }, limites.diasAmareloAte,
  );

  return (
    <>
      <FiltrosListagens
        key={`equipe|${clienteId}|${projetoId}|${responsavelParametro}|${situacaoFiltro}|${tipoFiltro}|${mostrarConcluidas}`}
        rota="/minhas-tarefas"
        aba="equipe"
        clientes={clientes}
        projetos={projetos}
        tarefas={[]}
        responsaveis={responsaveis}
        responsavelInicial={responsavelParametro}
        ocultarTarefa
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
          {visiveis.map(({ item, situacao }) => (
            <LinhaLista key={item.chave}>
              <CelulaLista larga>
                <TituloLinha href={`/minhas-tarefas/${item.tarefaId}`}>{item.titulo}</TituloLinha>
                <TextoSecundario>
                  <span className="tabular-nums text-faint">{codigoDoItem(item)}</span>
                  {item.tarefaNome && <span> · Subtarefa de {item.tarefaNome}</span>}
                </TextoSecundario>
                <TextoSecundario>Responsável: {textoDosResponsaveis(item)}</TextoSecundario>
              </CelulaLista>
              <CelulaLista larga>
                <TextoPrincipal>{item.projeto.nome}</TextoPrincipal>
                <TextoSecundario>{item.cliente.razaoSocial}</TextoSecundario>
              </CelulaLista>
              <CelulaLista rotulo="Prazo"><CelulaPrazo prazo={item.prazo} status={item.status} ativo limites={limites} emConferenciaDesde={item.emConferenciaDesde} /></CelulaLista>
              <CelulaLista rotulo="Status"><StatusPonto status={item.status}>{ROTULOS_STATUS_LISTA[item.status] ?? item.status}</StatusPonto></CelulaLista>
              <CelulaLista rotulo="Ação">
                {/* Acima do link esticado do título, para o botão continuar clicável. */}
                <div className="relative z-10">
                  {podeConferirNaEquipe(item) && (
                    <Link href={`/minhas-tarefas/${item.tarefaId}`} className={botaoSecundarioPequeno} title="Um colaborador externo enviou comprovantes: abra o item para conferir.">Conferir</Link>
                  )}
                  {podeCobrarNaEquipe({ atrasado: situacao === "atrasado", emConferenciaDesde: item.emConferenciaDesde, responsaveis: item.responsaveis }) && (
                    <BotaoCobrar tarefaId={item.tarefaId} tipo={item.tipo === "tarefa" ? "TAREFA" : "SUBTAREFA"} itemId={item.id} rotulo="Cobrar" pequeno />
                  )}
                </div>
              </CelulaLista>
            </LinhaLista>
          ))}
        </TabelaLista>
      )}
    </>
  );
}
