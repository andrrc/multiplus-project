/**
 * Fase 5.4 — dados do relatório do cliente e da lista de resumos mensais. A prévia da página e o PDF
 * (`/api/portal/relatorio`) usam a mesma `montarRelatorioCliente`, para saírem com o mesmo conteúdo.
 * Tudo é lido sob o RLS do cliente e pelas funções do portal, sem ampliar o que o Painel já mostra.
 */
import type { DadosResumoMensal } from "@/lib/resumo-mensal-regras";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { projetosAtivosDoCliente, trilhasDosProjetos } from "@/lib/portal-cliente";
import { lerObrigacoesDoCliente } from "@/lib/painel-cliente";
import { pendenciasDaEmpresa, situacaoGeral, type Pendencia, type SituacaoGeral } from "@/lib/painel-cliente-regras";
import {
  faixaDoPeriodo, intervaloDoPeriodo, linhasDeEntregas, linhasDeProjetos, linhasDeVencimentos,
  type LinhaEntrega, type LinhaProjeto, type LinhaVencimento, type PeriodoRelatorio, type ProjetoDoRelatorio, type SecaoRelatorio,
} from "@/lib/relatorio-cliente-regras";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import type { TrilhaDeEtapas } from "@/lib/etapas-portal-regras";

function exigirCliente(ctx: ContextoUsuario) {
  if (ctx.perfil !== "CLIENTE") throw new Error("Visão exclusiva do cliente.");
}

export type ParametrosRelatorio = {
  periodo: PeriodoRelatorio;
  unidade?: string;
  secoes: SecaoRelatorio[];
  /** Fase 5.5 — no "Ver como o cliente", o rodapé diz quem da Múltiplus gerou, e não o usuário da leitura. */
  geradoPor?: string;
};

export type RelatorioCliente = {
  empresa: string;
  unidade: string;
  /** Unidade escolhida e válida; ausente em "Todas as unidades". */
  unidadeId: string | null;
  periodo: string;
  /** Os dias do período ("01/12 a 09/12"), mostrados entre parênteses depois do rótulo, como no protótipo. */
  faixa?: string;
  /** Dia civil da situação mostrada em projetos e vencimentos (decisão 2a). */
  situacaoEm: Date;
  geradoEm: Date;
  geradoPor: string;
  secoes: SecaoRelatorio[];
  /** Seção 1 (5.3b-1): o mesmo cálculo do Painel; `null` quando a seção não foi escolhida. */
  situacao: SituacaoGeral | null;
  projetos: LinhaProjeto[];
  /** Seção 3 (5.3b-1): o mesmo "Precisa de vocês" do Painel. */
  pendencias: Pendencia[];
  entregas: LinhaEntrega[];
  vencimentos: LinhaVencimento[];
  /** Mostra a unidade em cada linha quando o relatório cobre todas as unidades e a empresa tem mais de uma. */
  mostrarUnidade: boolean;
};

export type MontagemRelatorio =
  | { situacao: "ok"; relatorio: RelatorioCliente; unidades: Array<{ id: string; nome: string }> }
  | { situacao: "unidade-indisponivel"; unidades: Array<{ id: string; nome: string }> }
  | { situacao: "sem-empresa" };

export async function montarRelatorioCliente(ctx: ContextoUsuario, parametros: ParametrosRelatorio, agora = new Date()): Promise<MontagemRelatorio> {
  exigirCliente(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const usuario = await tx.usuario.findUnique({
      where: { id: ctx.usuarioId },
      select: { nome: true, clienteId: true, cliente: { select: { razaoSocial: true, ativo: true } } },
    });
    if (!usuario?.clienteId || !usuario.cliente?.ativo) return { situacao: "sem-empresa" as const };
    const unidades = await tx.unidadeCliente.findMany({
      where: { clienteId: usuario.clienteId, ativo: true },
      select: { id: true, nome: true },
      orderBy: [{ principal: "desc" }, { nome: "asc" }, { id: "asc" }],
    });
    // Unidade alheia, desativada ou inventada não revela nada: só diz que está indisponível, como no Painel.
    const unidade = parametros.unidade ? unidades.find(({ id }) => id === parametros.unidade) : undefined;
    if (parametros.unidade && !unidade) return { situacao: "unidade-indisponivel" as const, unidades };

    const projetos = await tx.projeto.findMany({
      where: { ...projetosAtivosDoCliente(usuario.clienteId), unidadeId: unidade?.id },
      select: { id: true, nome: true, status: true, dataPrevistaConclusao: true, unidade: { select: { nome: true } } },
      orderBy: [{ nome: "asc" }, { id: "asc" }],
    });
    const secoes = parametros.secoes;
    // A trilha só alimenta projetos, entregas e vencimentos; sem essas seções, nenhuma etapa é lida.
    const usaTrilha = secoes.includes("projetos") || secoes.includes("entregas") || secoes.includes("vencimentos");
    const trilhas = usaTrilha ? await trilhasDosProjetos(tx, projetos.map(({ id }) => id)) : new Map<string, TrilhaDeEtapas>();
    const comTrilha: ProjetoDoRelatorio[] = usaTrilha
      ? projetos.map((projeto) => ({
        id: projeto.id,
        nome: projeto.nome,
        status: projeto.status,
        unidade: projeto.unidade?.nome ?? null,
        dataPrevistaConclusao: projeto.dataPrevistaConclusao,
        trilha: trilhas.get(projeto.id)!,
      }))
      : [];

    const intervalo = intervaloDoPeriodo(parametros.periodo, agora);
    // Situação geral e pendências mostram o dia da geração, como projetos e vencimentos (decisão 2a da 5.4).
    const obrigacoes = secoes.includes("situacao") || secoes.includes("pendencias")
      ? await lerObrigacoesDoCliente(tx, unidade?.id ?? null, agora)
      : [];
    const relatorio: RelatorioCliente = {
      empresa: usuario.cliente.razaoSocial,
      unidade: unidade?.nome ?? "Todas as unidades",
      unidadeId: unidade?.id ?? null,
      periodo: intervalo.rotulo,
      faixa: faixaDoPeriodo(intervalo),
      situacaoEm: new Date(dataDeHojeEmSaoPaulo(agora)),
      geradoEm: agora,
      geradoPor: parametros.geradoPor ?? usuario.nome,
      secoes,
      situacao: secoes.includes("situacao") ? situacaoGeral(obrigacoes) : null,
      projetos: secoes.includes("projetos") ? linhasDeProjetos(comTrilha) : [],
      pendencias: secoes.includes("pendencias") ? pendenciasDaEmpresa(obrigacoes) : [],
      entregas: secoes.includes("entregas") ? linhasDeEntregas(comTrilha, intervalo) : [],
      vencimentos: secoes.includes("vencimentos") ? linhasDeVencimentos(comTrilha, agora) : [],
      mostrarUnidade: !unidade && unidades.length > 1,
    };
    return { situacao: "ok" as const, relatorio, unidades };
  });
}

/** Resumos mensais já enviados da empresa do cliente; o RLS limita à empresa e aos enviados (Fase 6.2). */
export async function listarResumosMensaisDoCliente(ctx: ContextoUsuario) {
  exigirCliente(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.resumoMensal.findMany({
    where: { enviadoEm: { not: null } },
    select: { id: true, mes: true, enviadoEm: true },
    orderBy: { mes: "desc" },
  }));
}

/** Um resumo enviado da própria empresa, ou null (inexistente, de outra empresa ou ainda não enviado). */
export async function buscarResumoMensalDoCliente(ctx: ContextoUsuario, resumoId: string) {
  exigirCliente(ctx);
  const resumo = await comContextoDeUsuario(ctx, (tx) => tx.resumoMensal.findFirst({
    where: { id: resumoId, enviadoEm: { not: null } },
    select: { id: true, mes: true, enviadoEm: true, dados: true },
  }));
  return resumo ? { ...resumo, dados: resumo.dados as DadosResumoMensal } : null;
}
