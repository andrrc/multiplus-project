/**
 * Aba "Da equipe" de Minhas tarefas (protótipo colaborador-interno/02-minhas-tarefas): tudo o que está nos projetos atribuídos ao
 * colaborador interno, de todos os responsáveis, só para leitura. A consulta roda com o contexto dele, então a RLS limita aos
 * projetos dele (e esconde projeto, tarefa e cliente desativados). O que a RLS não entrega, o nome de quem é responsável, vem
 * da função `responsaveis_da_equipe`, que devolve só o nome, se é externo e o vínculo com a pessoa envolvida. Nenhum valor
 * financeiro, proposta, laudo, e-mail ou telefone entra aqui: os `select` abaixo são explícitos.
 */
import { correspondeABusca } from "@/lib/busca-lista";
import { estaEmEspera, motivoDaEspera, ordemDaEspera, type EsperasDoInterno } from "@/lib/aguardando-outras-pessoas";
import { tarefaEmAberto } from "@/lib/lista-meus-projetos";
import { interpretarResponsavel } from "@/lib/filtro-responsavel";
import { codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { situacaoDoItem } from "@/lib/lista-tarefas";
import { acaoDaLinha, tipoNaLista, type TipoLista } from "@/lib/minhas-tarefas-lista";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { contarSituacoes, type FiltroSituacao } from "@/lib/situacao-prazo";
import { emConferenciaDesde, PEDIDO_PENDENTE_PARA_PRAZO } from "@/lib/prazo-em-conferencia";

export type ResponsavelDoItem = {
  /** Valor do filtro por responsável: `usuario:<id>` (tem conta) ou `pessoa:<id>` (pessoa envolvida do cliente, sem conta). */
  valor: string;
  nome: string;
  externo: boolean;
  /** O próprio colaborador que está olhando a lista (aparece como "Você"). */
  voce: boolean;
};

export type LinhaResponsavel = {
  tipo: "TAREFA" | "SUBTAREFA";
  item_id: string;
  usuario_id: string;
  nome: string;
  externo: boolean;
  pessoa_envolvida_id: string | null;
};

/**
 * Junta quem tem conta (função do banco) com a pessoa envolvida do cliente que é responsável, sem repetir a pessoa que tem
 * os dois vínculos: a conta vinculada a ela já a representa.
 */
export function montarResponsaveis(
  eu: string,
  contas: readonly LinhaResponsavel[],
  pessoa: { id: string; nome: string } | null,
): ResponsavelDoItem[] {
  const lista = new Map<string, ResponsavelDoItem>();
  for (const conta of contas) {
    lista.set(`usuario:${conta.usuario_id}`, { valor: `usuario:${conta.usuario_id}`, nome: conta.nome, externo: conta.externo, voce: conta.usuario_id === eu });
  }
  if (pessoa && !contas.some((conta) => conta.pessoa_envolvida_id === pessoa.id)) {
    lista.set(`pessoa:${pessoa.id}`, { valor: `pessoa:${pessoa.id}`, nome: pessoa.nome, externo: false, voce: false });
  }
  return [...lista.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Papel de quem responde, na coluna "Responsável": quem olha a lista é "Você"; a pessoa do cliente sem conta não entra no sistema. */
export function papelNaEquipe(responsavel: ResponsavelDoItem): string {
  if (responsavel.voce) return "Colaborador interno";
  if (responsavel.externo) return "Colaborador externo";
  return responsavel.valor.startsWith("pessoa:") ? "Sem acesso ao sistema" : "Equipe Múltiplus";
}

const projetoDoItem = {
  select: { id: true, nome: true, numeroLocal: true, cliente: { select: { id: true, razaoSocial: true, numeroIdentificacao: true } } },
} as const;

const pedidoDaEquipe = { ...PEDIDO_PENDENTE_PARA_PRAZO, select: { ...PEDIDO_PENDENTE_PARA_PRAZO.select, id: true } } as const;

/** Agrupa as linhas de `responsaveis_da_equipe` por item numa passada só, mantendo a ordem em que a função as devolveu. */
export function agruparContasPorItem(contas: readonly LinhaResponsavel[]): Map<string, LinhaResponsavel[]> {
  const porItem = new Map<string, LinhaResponsavel[]>();
  for (const conta of contas) {
    const chave = `${conta.tipo}:${conta.item_id}`;
    const grupo = porItem.get(chave);
    if (grupo) grupo.push(conta);
    else porItem.set(chave, [conta]);
  }
  return porItem;
}

/** Itens que a aba "Da equipe" mostra sem filtro: os abertos (concluídos e cancelados só aparecem com "Mostrar concluídas"). */
const STATUS_FECHADOS = ["CONCLUIDO", "CANCELADO"] as const;

export async function listarItensDaEquipe(ctx: ContextoUsuario, opcoes: { projetoId?: string } = {}) {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Visão exclusiva do colaborador interno.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const tarefas = await tx.tarefa.findMany({
      where: { ativo: true, projeto: { ativo: true }, ...(opcoes.projetoId ? { projetoId: opcoes.projetoId } : {}) },
      select: {
        id: true,
        numeroLocal: true,
        nome: true,
        prazo: true,
        status: true,
        periodicidade: true,
        comprovanteExigido: true,
        responsavelUsuarioId: true,
        responsavelId: true,
        responsavel: { select: { id: true, nome: true } },
        projeto: projetoDoItem,
        solicitacoesConclusao: pedidoDaEquipe,
        subtarefas: {
          where: { ativo: true },
          select: {
            id: true,
            numeroLocal: true,
            titulo: true,
            prazo: true,
            status: true,
            comprovanteExigido: true,
            atribuidoA: { select: { id: true, nome: true } },
            solicitacoesConclusao: pedidoDaEquipe,
          },
        },
      },
      orderBy: [{ prazo: { sort: "asc", nulls: "last" } }, { nome: "asc" }],
    });
    const contas = tarefas.length
      ? await tx.$queryRaw<LinhaResponsavel[]>`SELECT tipo, item_id, usuario_id, nome, externo, pessoa_envolvida_id FROM responsaveis_da_equipe(${tarefas.map((t) => t.id)}::text[])`
      : [];
    const usuario = await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { pessoaEnvolvidaId: true } });
    const contasPorItem = agruparContasPorItem(contas);
    const contasDoItem = (tipo: LinhaResponsavel["tipo"], id: string) => contasPorItem.get(`${tipo}:${id}`) ?? [];

    return tarefas.flatMap((tarefa) => {
      const daTarefa = montarResponsaveis(ctx.usuarioId, contasDoItem("TAREFA", tarefa.id), tarefa.responsavel);
      const linhaDaTarefa = {
        chave: `tarefa:${tarefa.id}`,
        tipo: "tarefa" as const,
        id: tarefa.id,
        tarefaId: tarefa.id,
        titulo: tarefa.nome,
        numeroLocal: tarefa.numeroLocal,
        tarefaNumeroLocal: tarefa.numeroLocal,
        tarefaNome: null as string | null,
        projeto: { id: tarefa.projeto.id, nome: tarefa.projeto.nome, numeroLocal: tarefa.projeto.numeroLocal },
        cliente: tarefa.projeto.cliente,
        prazo: tarefa.prazo,
        status: tarefa.status as string,
        emConferenciaDesde: emConferenciaDesde(tarefa.solicitacoesConclusao),
        responsaveis: daTarefa,
        periodicidade: tarefa.periodicidade,
        progresso: tarefa.subtarefas.length > 0 ? { concluidas: tarefa.subtarefas.filter((s) => s.status === "CONCLUIDO").length, total: tarefa.subtarefas.length } : null,
        pedidoId: tarefa.solicitacoesConclusao[0]?.id,
        tarefaMaeAberta: true,
        permiteAnexoApoio: tarefa.responsavelUsuarioId === ctx.usuarioId
          || (tarefa.responsavelId !== null && tarefa.responsavelId === usuario?.pessoaEnvolvidaId),
        // Concluir só no item em que quem olha é o responsável, como na aba "Minhas"; o banco confere de novo ao pedir.
        acao: acaoDaLinha({ tipo: "tarefa", meu: daTarefa.some((r) => r.voce), status: tarefa.status, ativo: true, comprovanteExigido: tarefa.comprovanteExigido, pedidoPendente: tarefa.solicitacoesConclusao.length > 0 }),
      };
      const subtarefas = tarefa.subtarefas.map((sub) => {
        const responsaveis = montarResponsaveis(ctx.usuarioId, contasDoItem("SUBTAREFA", sub.id), sub.atribuidoA);
        return {
        chave: `subtarefa:${sub.id}`,
        tipo: "subtarefa" as const,
        id: sub.id,
        tarefaId: tarefa.id,
        titulo: sub.titulo,
        numeroLocal: sub.numeroLocal,
        tarefaNumeroLocal: tarefa.numeroLocal,
        tarefaNome: tarefa.nome as string | null,
        projeto: linhaDaTarefa.projeto,
        cliente: tarefa.projeto.cliente,
        prazo: sub.prazo,
        status: sub.status as string,
        emConferenciaDesde: emConferenciaDesde(sub.solicitacoesConclusao),
        responsaveis,
        periodicidade: null as typeof tarefa.periodicidade,
        progresso: null as { concluidas: number; total: number } | null,
        pedidoId: sub.solicitacoesConclusao[0]?.id,
        tarefaMaeAberta: tarefaEmAberto({ ativo: true, status: tarefa.status }),
        permiteAnexoApoio: responsaveis.some((r) => r.voce),
        acao: acaoDaLinha({ tipo: "subtarefa", meu: responsaveis.some((r) => r.voce), status: sub.status, ativo: true, comprovanteExigido: sub.comprovanteExigido, pedidoPendente: sub.solicitacoesConclusao.length > 0 }),
        };
      });
      return [linhaDaTarefa, ...subtarefas];
    });
  });
}

/**
 * Contagem da aba "Da equipe" sem filtro nenhum, sem carregar a lista: os mesmos itens de `listarItensDaEquipe` (tarefas ativas
 * de projetos ativos e as subtarefas ativas delas, pela RLS do colaborador) que `selecionarItensDaEquipe` deixa visíveis sem
 * filtros, ou seja, os que não estão concluídos nem cancelados.
 */
export async function contarItensDaEquipeAbertos(ctx: ContextoUsuario): Promise<number> {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Visão exclusiva do colaborador interno.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const daTarefa = { ativo: true, projeto: { ativo: true } };
    const tarefas = await tx.tarefa.count({ where: { ...daTarefa, status: { notIn: [...STATUS_FECHADOS] } } });
    const subtarefas = await tx.subtarefa.count({ where: { ativo: true, status: { notIn: [...STATUS_FECHADOS] }, tarefa: daTarefa } });
    return tarefas + subtarefas;
  });
}

export type ItemDaEquipe = Awaited<ReturnType<typeof listarItensDaEquipe>>[number];

/** ID do item (tarefa ou subtarefa) no padrão hierárquico das listas. */
export const codigoDoItem = (item: ItemDaEquipe) => item.tipo === "tarefa"
  ? codigoTarefa(item.cliente.numeroIdentificacao, item.projeto.numeroLocal, item.numeroLocal)
  : codigoSubtarefa(item.cliente.numeroIdentificacao, item.projeto.numeroLocal, item.tarefaNumeroLocal, item.numeroLocal);

export type ParametrosSelecaoEquipe = {
  busca: string;
  clienteId: string;
  projetoId: string;
  tipo: TipoLista;
  /** Valor cru do parâmetro `responsavel` da URL (`usuario:<id>`, `pessoa:<id>`, `sem`). */
  responsavel: string | string[] | undefined;
  situacao: FiltroSituacao;
  mostrarConcluidas: boolean;
  soAguardando: boolean;
};

/**
 * Seleção da aba "Da equipe": busca, cliente, projeto, responsável, tipo e situação do prazo sobre os itens que a consulta já
 * entregou. É lógica pura: a tela e o PDF chamam esta mesma função, então a exportação traz exatamente a lista que a tela mostra.
 */
export function selecionarItensDaEquipe(todos: readonly ItemDaEquipe[], parametros: ParametrosSelecaoEquipe, diasAmareloAte: number, esperas: EsperasDoInterno) {
  const { busca, clienteId, projetoId, tipo, responsavel, situacao, mostrarConcluidas, soAguardando } = parametros;
  const filtroResponsavel = interpretarResponsavel(responsavel);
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
  const linhas = daSelecao
    .map((item) => ({
      item,
      motivo: item.tarefaMaeAberta ? (esperas.porItem.get(item.chave) ?? motivoDaEspera({
        ...item, ativo: true, podeConferir: item.pedidoId !== undefined && esperas.pedidosQueEuConfiro.has(item.pedidoId),
      })) : undefined,
      situacao: situacaoDoItem({ prazo: item.prazo, status: item.status, ativo: true, emConferenciaDesde: item.emConferenciaDesde }, diasAmareloAte),
    }))
    // Concluídas e canceladas só aparecem com "Mostrar concluídas e canceladas".
    .filter(({ situacao: situacaoDoItemAtual }) => mostrarConcluidas || situacaoDoItemAtual !== "fechado");
  const bateComPrazo = (linha: (typeof linhas)[number]) => situacao === "todos" || linha.situacao === situacao;
  const totalAguardando = linhas.filter((linha) => tipoNaLista(linha.item.tipo, tipo) && bateComPrazo(linha) && estaEmEspera(linha.motivo)).length;
  const daEspera = soAguardando ? linhas.filter((linha) => estaEmEspera(linha.motivo)) : linhas;
  const contagemTipo = { todos: daEspera.length, tarefas: daEspera.filter(({ item }) => item.tipo === "tarefa").length, subtarefas: daEspera.filter(({ item }) => item.tipo === "subtarefa").length };
  const itens = daEspera.filter(({ item }) => tipoNaLista(item.tipo, tipo));
  const contagens = contarSituacoes(itens.map(({ situacao: s }) => s));
  const visiveis = itens.filter(bateComPrazo).sort((a, b) =>
    ordemDaEspera(a.situacao, a.motivo) - ordemDaEspera(b.situacao, b.motivo)
    || (a.item.prazo?.getTime() ?? Infinity) - (b.item.prazo?.getTime() ?? Infinity));
  return { clientes, projetos, responsaveis, totalAguardando, contagemTipo, contagens, visiveis };
}
