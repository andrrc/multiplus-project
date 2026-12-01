import Link from "next/link";
import { correspondeABusca, interpretarBuscaLista } from "@/lib/busca-lista";
import { interpretarResponsavel } from "@/lib/filtro-responsavel";
import { codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { listarItensDaEquipe, podeConferirNaEquipe, type ItemDaEquipe } from "@/lib/itens-da-equipe";
import { situacaoDoItem } from "@/lib/lista-tarefas";
import { interpretarTipoLista, ROTULOS_STATUS_LISTA, tipoNaLista } from "@/lib/minhas-tarefas-lista";
import type { ContextoUsuario } from "@/lib/prisma-app";
import type { LimitesSemaforo } from "@/lib/semaforo";
import { contarSituacoes, interpretarSituacao, rotulosSituacao } from "@/lib/situacao-prazo";
import { botaoSecundarioPequeno } from "@/ui/botoes";
import { CelulaLista, CelulaPrazo, LinhaLista, StatusPonto, TabelaLista, TextoPrincipal, TextoSecundario, TituloLinha, Vazio } from "@/ui/lista";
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

const codigoDoItem = (item: ItemDaEquipe) => item.tipo === "tarefa"
  ? codigoTarefa(item.cliente.numeroIdentificacao, item.projeto.numeroLocal, item.numeroLocal)
  : codigoSubtarefa(item.cliente.numeroIdentificacao, item.projeto.numeroLocal, item.tarefaNumeroLocal, item.numeroLocal);

/** Quem responde pelo item, no texto da linha: "Você", o nome, e "(externo)" quando é colaborador externo. */
const textoDosResponsaveis = (item: ItemDaEquipe) => item.responsaveis.length === 0
  ? "sem responsável"
  : item.responsaveis.map((r) => (r.voce ? "Você" : r.externo ? `${r.nome} (externo)` : r.nome)).join(", ");

/**
 * Aba "Da equipe" de Minhas tarefas: tarefas e subtarefas abertas nos projetos do colaborador interno, de todos os responsáveis,
 * só para leitura. A única ação é "Conferir", que abre a página do item (onde a conferência já existe) quando um colaborador
 * externo enviou comprovante. Concluir e cobrar não existem aqui: concluir é da aba "Minhas" e o "Cobrar" entra na Fase 4.
 */
export async function TelaEquipe({ ctx, parametros, limites }: { ctx: ContextoUsuario; parametros: ParametrosEquipe; limites: LimitesSemaforo }) {
  const todos = await listarItensDaEquipe(ctx);
  const busca = interpretarBuscaLista(parametros.busca);
  const clienteId = typeof parametros.cliente === "string" ? parametros.cliente : "";
  const projetoId = typeof parametros.projeto === "string" ? parametros.projeto : "";
  const tipoFiltro = interpretarTipoLista(parametros.tipo);
  const responsavelParametro = typeof parametros.responsavel === "string" ? parametros.responsavel : "";
  const filtroResponsavel = interpretarResponsavel(parametros.responsavel);
  const mostrarConcluidas = parametros.todos === "1";

  const clientes = [...new Map(todos.map((i) => [i.cliente.id, i.cliente.razaoSocial])).entries()]
    .map(([id, razaoSocial]) => ({ id, razaoSocial }))
    .sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"));
  const projetos = [...new Map(todos.map((i) => [i.projeto.id, { id: i.projeto.id, nome: i.projeto.nome, cliente: { id: i.cliente.id } }])).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const responsaveis = [...new Map(todos.flatMap((i) => i.responsaveis).map((r) => [r.valor, { valor: r.valor, nome: r.voce ? `${r.nome} (você)` : r.nome }])).values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const daSelecao = todos.filter((item) =>
    (!clienteId || item.cliente.id === clienteId)
    && (!projetoId || item.projeto.id === projetoId)
    && correspondeABusca(busca, [item.titulo, item.tarefaNome ?? "", item.projeto.nome, item.cliente.razaoSocial, codigoDoItem(item)])
    && (filtroResponsavel.tipo === "todos"
      || (filtroResponsavel.tipo === "sem" ? item.responsaveis.length === 0
        : filtroResponsavel.tipo === "invalido" ? false
          : item.responsaveis.some((r) => r.valor === `${filtroResponsavel.tipo}:${filtroResponsavel.id}`))));
  const contagemTipo = {
    todos: daSelecao.length,
    tarefas: daSelecao.filter((i) => i.tipo === "tarefa").length,
    subtarefas: daSelecao.filter((i) => i.tipo === "subtarefa").length,
  };
  const comSituacao = daSelecao
    .filter((item) => tipoNaLista(item.tipo, tipoFiltro))
    .map((item) => ({ item, situacao: situacaoDoItem({ prazo: item.prazo, status: item.status, ativo: true, emConferenciaDesde: item.emConferenciaDesde }, limites.diasAmareloAte) }))
    // Concluídas e canceladas só aparecem com "Mostrar concluídas e canceladas".
    .filter(({ situacao }) => mostrarConcluidas || situacao !== "fechado");
  const situacaoFiltro = interpretarSituacao(parametros.situacao);
  const contagens = contarSituacoes(comSituacao.map(({ situacao }) => situacao));
  const visiveis = (situacaoFiltro === "todos" ? comSituacao : comSituacao.filter(({ situacao }) => situacao === situacaoFiltro))
    .sort((a, b) => Number(a.situacao === "fechado") - Number(b.situacao === "fechado"));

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
          {visiveis.map(({ item }) => (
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
                </div>
              </CelulaLista>
            </LinhaLista>
          ))}
        </TabelaLista>
      )}
    </>
  );
}
