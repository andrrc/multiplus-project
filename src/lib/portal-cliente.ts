import type { Prisma, StatusProjeto } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import {
  descreverAtualizacao, montarTrilha, statusDaEtapa, type Atualizacao, type AtualizacaoEntrada, type TrilhaDeEtapas,
} from "@/lib/etapas-portal-regras";
import { lerConsultoresDoCliente, lerObrigacoesDoCliente } from "@/lib/painel-cliente";
import {
  feitoRecentemente, pendenciasDaEmpresa, proximosNoventaDias, responsaveisPorProjeto, situacaoGeral,
} from "@/lib/painel-cliente-regras";
import type { ProjetoDoRelatorio } from "@/lib/relatorio-cliente-regras";

// O portal fornece leitura restrita ao cliente associado à sessão autenticada.
function exigirCliente(ctx: ContextoUsuario) {
  if (ctx.perfil !== "CLIENTE") throw new Error("Visão exclusiva do cliente.");
}

/** Escopo de projetos do portal, reutilizado na preparação do resumo mensal sob o RLS do cliente. */
export function projetosAtivosDoCliente(clienteId: string) {
  return { clienteId, ativo: true, cliente: { ativo: true } } satisfies Prisma.ProjetoWhereInput;
}

type LinhaEtapa = {
  id: string; nome: string; status: string; prazo: Date | null; concluida_em: Date | null;
  responsavel_externo: boolean; responsavel_nome: string | null;
};

function trilhaDasLinhas(linhas: LinhaEtapa[]) {
  return montarTrilha(linhas.map((linha) => ({
    id: linha.id,
    nome: linha.nome,
    status: statusDaEtapa(linha.status),
    prazo: linha.prazo,
    concluidaEm: linha.concluida_em,
    responsavelExterno: linha.responsavel_externo,
    responsavelNome: linha.responsavel_nome,
  })));
}

function descreverAtualizacoes(linhas: AtualizacaoEntrada[]) {
  return linhas.map(descreverAtualizacao).filter((atualizacao): atualizacao is Atualizacao => atualizacao !== null);
}

function agruparPor<T extends Record<K, string>, K extends keyof T>(linhas: T[], chave: K) {
  const grupos = new Map<string, T[]>();
  for (const linha of linhas) {
    const grupo = grupos.get(linha[chave]);
    if (grupo) grupo.push(linha);
    else grupos.set(linha[chave], [linha]);
  }
  return grupos;
}

/**
 * Contagem de subtarefas e nome do responsável de cada tarefa, pelas funções em lote do portal: duas consultas para
 * todas as tarefas. Tarefa sem subtarefa contável fica com contagens zeradas, como na função escalar.
 */
async function subtarefasEResponsaveis(tx: Prisma.TransactionClient, tarefaIds: string[]) {
  if (tarefaIds.length === 0) return { contagens: new Map<string, { total: number; concluidas: number }>(), responsaveis: new Map<string, string | null>() };
  const [contagens, responsaveis] = await Promise.all([
    tx.$queryRaw<Array<{ tarefa_id: string; total: number; concluidas: number }>>`SELECT tarefa_id, total, concluidas FROM contar_subtarefas_portal_lote(${tarefaIds}::text[])`,
    tx.$queryRaw<Array<{ tarefa_id: string; nome: string | null }>>`SELECT tarefa_id, nome FROM responsaveis_nome_portal(${tarefaIds}::text[])`,
  ]);
  return {
    contagens: new Map(contagens.map(({ tarefa_id, total, concluidas }) => [tarefa_id, { total, concluidas }])),
    responsaveis: new Map(responsaveis.map(({ tarefa_id, nome }) => [tarefa_id, nome])),
  };
}

/** Fase 5.3 — etapas do projeto pela função do portal, que confere projeto, cliente e sessão no banco. */
export async function trilhaDoProjeto(tx: Prisma.TransactionClient, projetoId: string) {
  return trilhaDasLinhas(await tx.$queryRaw<LinhaEtapa[]>`SELECT * FROM etapas_portal(${projetoId})`);
}

/** Trilhas de vários projetos por `etapas_portal_lote`, com as mesmas checagens e ordem de `etapas_portal`: uma consulta. */
export async function trilhasDosProjetos(tx: Prisma.TransactionClient, projetoIds: string[]) {
  if (projetoIds.length === 0) return new Map<string, TrilhaDeEtapas>();
  const etapas = await tx.$queryRaw<Array<LinhaEtapa & { projeto_id: string }>>`SELECT * FROM etapas_portal_lote(${projetoIds}::text[])`;
  const etapasPorProjeto = agruparPor(etapas, "projeto_id");
  return new Map(projetoIds.map((id) => [id, trilhaDasLinhas(etapasPorProjeto.get(id) ?? [])]));
}

/** Fase 5.3 — atualizações do projeto, da mais recente para a mais antiga, só das fontes permitidas ao cliente. */
async function atualizacoesDoProjeto(tx: Prisma.TransactionClient, projetoId: string, limite: number): Promise<Atualizacao[]> {
  return descreverAtualizacoes(await tx.$queryRaw<AtualizacaoEntrada[]>`SELECT * FROM atualizacoes_portal(${projetoId}, ${limite}::int)`);
}

/**
 * Última atividade, trilha e atualizações de vários projetos pelas funções em lote do portal, que conferem projeto,
 * cliente e sessão no banco como as escalares: três consultas para a página inteira, com o limite de atualizações por projeto.
 */
async function atividadeDosProjetos(tx: Prisma.TransactionClient, projetoIds: string[], limiteAtualizacoes: number) {
  if (projetoIds.length === 0) {
    return { ultimas: new Map<string, Date | null>(), trilhas: new Map<string, TrilhaDeEtapas>(), atualizacoes: new Map<string, Atualizacao[]>() };
  }
  const [ultimas, etapas, atualizacoes] = await Promise.all([
    tx.$queryRaw<Array<{ projeto_id: string; em: Date | null }>>`SELECT projeto_id, em FROM ultimas_atualizacoes_portal(${projetoIds}::text[])`,
    tx.$queryRaw<Array<LinhaEtapa & { projeto_id: string }>>`SELECT * FROM etapas_portal_lote(${projetoIds}::text[])`,
    tx.$queryRaw<Array<AtualizacaoEntrada & { projeto_id: string }>>`SELECT * FROM atualizacoes_portal_lote(${projetoIds}::text[], ${limiteAtualizacoes}::int)`,
  ]);
  const etapasPorProjeto = agruparPor(etapas, "projeto_id");
  const atualizacoesPorProjeto = agruparPor(atualizacoes, "projeto_id");
  return {
    ultimas: new Map(ultimas.map(({ projeto_id, em }) => [projeto_id, em])),
    trilhas: new Map(projetoIds.map((id) => [id, trilhaDasLinhas(etapasPorProjeto.get(id) ?? [])])),
    atualizacoes: new Map(projetoIds.map((id) => [id, descreverAtualizacoes(atualizacoesPorProjeto.get(id) ?? [])])),
  };
}

export async function listarProjetosPortal(ctx: ContextoUsuario) {
  return (await carregarPainelPortal(ctx)).projetos;
}

/**
 * Menu e barra superior do cliente (protótipos cliente/01 a 04): o nome da empresa no grupo do menu, o cargo no rodapé
 * e as unidades do seletor da barra. Lido com a sessão do próprio cliente, como as demais páginas do portal.
 */
export async function carregarShellDoCliente(ctx: ContextoUsuario) {
  exigirCliente(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const usuario = await tx.usuario.findUnique({
      where: { id: ctx.usuarioId },
      select: { cargo: true, clienteId: true, cliente: { select: { razaoSocial: true } } },
    });
    const unidades = usuario?.clienteId ? await tx.unidadeCliente.findMany({
      where: { clienteId: usuario.clienteId, ativo: true },
      select: { id: true, nome: true },
      orderBy: [{ principal: "desc" }, { nome: "asc" }, { id: "asc" }],
    }) : [];
    return { empresa: usuario?.cliente?.razaoSocial ?? null, cargo: usuario?.cargo?.trim() || null, unidades };
  });
}

/** Nomes das unidades ativas da empresa do cliente logado, para "O que você acessa" em Meu perfil. */
export async function listarUnidadesDoClienteLogado(ctx: ContextoUsuario) {
  exigirCliente(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.unidadeCliente.findMany({
    where: { ativo: true, cliente: { ativo: true, usuarios: { some: { id: ctx.usuarioId } } } },
    select: { id: true, nome: true },
    orderBy: [{ principal: "desc" }, { nome: "asc" }, { id: "asc" }],
  }));
}

/**
 * Fase 5.3b-1 — blocos do Painel completo: situação geral, "Precisa de vocês", linha do tempo e consultores, a partir das
 * obrigações e dos consultores lidos pelas funções do portal e dos projetos com a trilha.
 */
async function blocosDoPainel(
  tx: Prisma.TransactionClient,
  unidadeId: string | null,
  projetos: Array<{ id: string; nome: string; status: StatusProjeto; dataPrevistaConclusao: Date | null; unidade: { nome: string } | null; trilha: TrilhaDeEtapas }>,
  agora: Date,
) {
  const [obrigacoes, consultores] = await Promise.all([lerObrigacoesDoCliente(tx, unidadeId, agora), lerConsultoresDoCliente(tx, unidadeId)]);
  const paraLinhaDoTempo: ProjetoDoRelatorio[] = projetos.map((projeto) => ({
    id: projeto.id, nome: projeto.nome, status: projeto.status, unidade: projeto.unidade?.nome ?? null,
    dataPrevistaConclusao: projeto.dataPrevistaConclusao, trilha: projeto.trilha,
  }));
  return {
    situacao: situacaoGeral(obrigacoes),
    pendencias: pendenciasDaEmpresa(obrigacoes),
    proximos: proximosNoventaDias(paraLinhaDoTempo, agora),
    feitos: feitoRecentemente(paraLinhaDoTempo, agora),
    consultores,
    responsaveis: responsaveisPorProjeto(consultores),
  };
}

/**
 * Projetos da empresa do cliente logado, na unidade escolhida, com a última atividade, a trilha e a última atualização.
 * Base comum do Painel e da página Projetos. Unidade de outra empresa ou inventada devolve `unidadeIndisponivel`.
 */
async function projetosDaSessao(tx: Prisma.TransactionClient, ctx: ContextoUsuario, unidade?: string | string[], limiteAtualizacoes = 1) {
  // O vínculo clienteId da própria sessão limita a busca ao cadastro associado.
  // O nome da empresa vem na mesma leitura, para o subtítulo do Painel e da página Projetos.
  const usuario = await tx.usuario.findUnique({
    where: { id: ctx.usuarioId },
    select: { clienteId: true, cliente: { select: { razaoSocial: true } } },
  });
  const empresa = usuario?.cliente?.razaoSocial ?? null;
  const unidades = usuario?.clienteId ? await tx.unidadeCliente.findMany({
    where: { clienteId: usuario.clienteId, ativo: true },
    select: { id: true, nome: true },
    orderBy: [{ principal: "desc" }, { nome: "asc" }, { id: "asc" }],
  }) : [];
  const unidadeId = unidades.find(({ id }) => id === unidade)?.id;
  const unidadeIndisponivel = Boolean(unidade) && !unidadeId;
  if (!usuario?.clienteId || unidadeIndisponivel) return { projetos: [], unidades, unidadeId, unidadeIndisponivel, empresa, temEmpresa: false };
  const projetos = await tx.projeto.findMany({
    where: { ...projetosAtivosDoCliente(usuario.clienteId), unidadeId },
    select: {
      id: true, numeroLocal: true, nome: true, status: true, dataInicio: true, dataPrevistaConclusao: true,
      cliente: { select: { numeroIdentificacao: true } },
      unidade: { select: { nome: true } },
      tarefas: { where: { ativo: true }, select: { id: true, status: true, ativo: true } },
    },
    orderBy: [{ atualizadoEm: "desc" }, { id: "asc" }],
  });
  // Lê uma atualização a mais que o limite só para saber se há outras além das mostradas.
  const atividade = await atividadeDosProjetos(tx, projetos.map(({ id }) => id), limiteAtualizacoes + 1);
  // Cada projeto recebe sua última atividade e o indicador agregado de conclusão.
  const comAtividade = projetos.map((projeto) => {
    const noticias = atividade.atualizacoes.get(projeto.id) ?? [];
    return {
      ...projeto, ultimaAtualizacao: atividade.ultimas.get(projeto.id) ?? null, conclusao: calcularPercentualConclusao(projeto.tarefas),
      trilha: atividade.trilhas.get(projeto.id) ?? trilhaDasLinhas([]),
      ultimaNoticia: noticias[0] ?? null,
      atualizacoes: noticias.slice(0, limiteAtualizacoes),
      maisAtualizacoes: noticias.length > limiteAtualizacoes,
    };
  });
  // Ordena por atividade mais recente; projetos sem data ficam ao final.
  comAtividade.sort((a, b) => (b.ultimaAtualizacao?.getTime() ?? 0) - (a.ultimaAtualizacao?.getTime() ?? 0));
  return { projetos: comAtividade, unidades, unidadeId, unidadeIndisponivel, empresa, temEmpresa: true };
}

/** Painel do cliente: os projetos e os blocos da 5.3b-1. `blocos` é `null` sem empresa ou com unidade indisponível. */
export async function carregarPainelPortal(ctx: ContextoUsuario, unidade?: string | string[], agora = new Date()) {
  exigirCliente(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const { temEmpresa, ...base } = await projetosDaSessao(tx, ctx, unidade);
    const blocos = temEmpresa ? await blocosDoPainel(tx, base.unidadeId ?? null, base.projetos, agora) : null;
    return { ...base, blocos };
  });
}

/** Atualizações mostradas no cartão aberto da página Projetos; as demais ficam no detalhe do projeto. */
export const ATUALIZACOES_NO_CARTAO = 10;

/**
 * Fase 5.3b-2 — página Projetos: os projetos com a trilha e os responsáveis da Múltiplus de cada um, lidos pela mesma
 * função dos consultores do Painel.
 */
export async function carregarProjetosPortal(ctx: ContextoUsuario, unidade?: string | string[]) {
  exigirCliente(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const { temEmpresa, ...base } = await projetosDaSessao(tx, ctx, unidade, ATUALIZACOES_NO_CARTAO);
    const responsaveis = temEmpresa
      ? responsaveisPorProjeto(await lerConsultoresDoCliente(tx, base.unidadeId ?? null))
      : new Map<string, string[]>();
    return { ...base, responsaveis };
  });
}

export async function buscarProjetoPortal(ctx: ContextoUsuario, projetoId: string) {
  // A mesma restrição por perfil e cliente é aplicada também à rota de detalhe.
  exigirCliente(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const usuario = await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { clienteId: true } });
    if (!usuario?.clienteId) return null;
    // O identificador da URL só retorna resultado quando pertence ao cliente da sessão.
    const projeto = await tx.projeto.findFirst({
      where: { id: projetoId, ...projetosAtivosDoCliente(usuario.clienteId) },
      select: {
        id: true, numeroLocal: true, nome: true, status: true, dataInicio: true, dataPrevistaConclusao: true,
        unidade: { select: { nome: true } },
        // Documento de apoio de tarefa não vai ao cliente; a RLS também o esconde (10/12/2026).
        documentos: { where: { ativo: true, tarefaId: null }, select: { id: true, nome: true, link: true }, orderBy: { criadoEm: "desc" } },
        cliente: { select: { numeroIdentificacao: true, documentos: { where: { ativo: true, projetoId: null }, select: { id: true, nome: true, link: true }, orderBy: { criadoEm: "desc" } } } },
        tarefas: {
          where: { ativo: true },
          select: { id: true, numeroLocal: true, nome: true, prazo: true, status: true, ativo: true },
          orderBy: [{ prazo: "asc" }, { nome: "asc" }],
        },
      },
    });
    // Não revela se o id existe para outro cliente: ambos os casos retornam null.
    if (!projeto) return null;
    // Consultas auxiliares independentes são executadas em paralelo para reduzir latência.
    const [ultimaAtualizacao, trilha, atualizacoes, porTarefa] = await Promise.all([
      tx.$queryRaw<Array<{ em: Date | null }>>`SELECT ultima_atualizacao_portal(${projeto.id}) AS em`,
      trilhaDoProjeto(tx, projeto.id),
      atualizacoesDoProjeto(tx, projeto.id, 50),
      // Contagem de subtarefas e nome de responsável passam pelas funções seguras do portal, em lote.
      subtarefasEResponsaveis(tx, projeto.tarefas.map(({ id }) => id)),
    ]);
    const tarefas = projeto.tarefas.map((tarefa) => {
      const contagem = porTarefa.contagens.get(tarefa.id) ?? { total: 0, concluidas: 0 };
      // Sem subtarefas, o progresso da tarefa deriva diretamente do status dela.
      const progresso = contagem.total === 0
        ? calcularPercentualConclusao([{ ativo: tarefa.ativo, status: tarefa.status }])
        : { total: contagem.total, concluidas: contagem.concluidas, percentual: Math.round((contagem.concluidas / contagem.total) * 100) };
      return { ...tarefa, responsavel: porTarefa.responsaveis.get(tarefa.id) ?? null, progresso };
    });
    // O indicador do projeto usa somente as tarefas ativas selecionadas acima.
    const conclusao = calcularPercentualConclusao(projeto.tarefas);
    // Junta documentos do projeto e documentos gerais do cliente sem expor outros registros.
    return {
      ...projeto,
      tarefas,
      trilha,
      atualizacoes,
      conclusao,
      ultimaAtualizacao: ultimaAtualizacao[0]?.em ?? null,
      documentos: [...projeto.documentos, ...projeto.cliente.documentos],
    };
  });
}
