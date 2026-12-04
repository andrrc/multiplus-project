/**
 * Fase 5.3b-1 — leitura das obrigações e dos consultores do cliente pelas funções do portal
 * (`obrigacoes_portal` e `consultores_portal`, SECURITY DEFINER). O banco confere o perfil, a empresa, a unidade e
 * os desativados, e devolve só as colunas permitidas (docs/analises/fase5-3b-painel-do-cliente.md, seção 4).
 * Usado pelo Painel (`portal-cliente.ts`) e pelo relatório (`relatorio-cliente.ts`), sob a transação do cliente.
 */
import type { Prisma } from "@prisma/client";
import { classificarObrigacao, type ConsultorEntrada, type Obrigacao } from "@/lib/painel-cliente-regras";

type LinhaObrigacao = {
  tipo: "TAREFA" | "SUBTAREFA"; id: string; nome: string; projeto_id: string; projeto_nome: string; unidade_nome: string | null;
  prazo: Date | null; status: string; responsavel_empresa: boolean; responsavel_nome: string | null; responsavel_cargo: string | null;
  pedido_pendente_em: Date | null; pedido_pendente_arquivos: number | null;
};

export async function lerObrigacoesDoCliente(tx: Prisma.TransactionClient, unidadeId: string | null, agora: Date): Promise<Obrigacao[]> {
  const linhas = await tx.$queryRaw<LinhaObrigacao[]>`SELECT * FROM obrigacoes_portal(${unidadeId}::text)`;
  return linhas.map((linha) => classificarObrigacao({
    tipo: linha.tipo,
    id: linha.id,
    nome: linha.nome,
    projetoId: linha.projeto_id,
    projeto: linha.projeto_nome,
    unidade: linha.unidade_nome,
    prazo: linha.prazo,
    status: linha.status,
    responsavelEmpresa: linha.responsavel_empresa,
    responsavelNome: linha.responsavel_nome,
    responsavelCargo: linha.responsavel_cargo,
    pedidoPendenteEm: linha.pedido_pendente_em,
    pedidoPendenteArquivos: linha.pedido_pendente_arquivos,
  }, agora));
}

export async function lerConsultoresDoCliente(tx: Prisma.TransactionClient, unidadeId: string | null): Promise<ConsultorEntrada[]> {
  const linhas = await tx.$queryRaw<Array<{
    geral: boolean; nome: string; cargo: string | null; email: string | null; telefone: string | null; projeto_ids: string[];
  }>>`SELECT * FROM consultores_portal(${unidadeId}::text)`;
  return linhas.map((linha) => ({
    geral: linha.geral,
    nome: linha.nome,
    cargo: linha.cargo?.trim() || null,
    email: linha.email,
    telefone: linha.telefone,
    projetoIds: linha.projeto_ids,
  }));
}
