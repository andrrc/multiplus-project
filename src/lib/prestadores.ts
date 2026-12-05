/**
 * Prestadores de serviço (docs/analises/externo-prestador-de-servico.md): a empresa do colaborador externo que não é funcionário
 * do cliente, como um laboratório que atende vários clientes. Só a administração grava (RLS de `prestadores`); não há exclusão,
 * o prestador é desativado (RF-039). Desativar não desativa as contas: os externos dele só deixam de receber item novo (decisão 4a).
 */
import type { Prisma } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import {
  chaveDoNome,
  limparDadosPrestador,
  validarDadosPrestador,
  type DadosPrestador,
  type MotivoRecusaPrestador,
} from "@/lib/prestadores-regras";

export type PrestadorDaLista = {
  id: string;
  nome: string;
  cnpj: string | null;
  ativo: boolean;
  /** Contas de colaborador externo ativas ligadas ao prestador. */
  totalUsuarios: number;
};

export type OpcaoPrestador = { id: string; nome: string; ativo: boolean };

export type ResultadoPrestador =
  | { sucesso: true; prestadorId: string }
  | { sucesso: false; motivo: MotivoRecusaPrestador };

/** Lista de Configurações → Prestadores de serviço, em ordem alfabética, com os desativados no fim. */
export async function listarPrestadores(ctx: ContextoUsuario): Promise<PrestadorDaLista[]> {
  if (ctx.perfil !== "ADMIN") return [];
  const prestadores = await comContextoDeUsuario(ctx, (tx) =>
    tx.prestador.findMany({
      select: {
        id: true,
        nome: true,
        cnpj: true,
        ativo: true,
        _count: { select: { usuarios: { where: { ativo: true } } } },
      },
      orderBy: [{ ativo: "desc" }, { nome: "asc" }],
    }),
  );
  return prestadores.map((p) => ({ id: p.id, nome: p.nome, cnpj: p.cnpj, ativo: p.ativo, totalUsuarios: p._count.usuarios }));
}

/** Prestadores que o cadastro de usuário oferece: os ativos e, na edição, o atual da pessoa mesmo desativado. */
export async function listarPrestadoresDoCadastro(ctx: ContextoUsuario, incluirId?: string | null): Promise<OpcaoPrestador[]> {
  if (ctx.perfil !== "ADMIN") return [];
  return comContextoDeUsuario(ctx, (tx) =>
    tx.prestador.findMany({
      where: incluirId ? { OR: [{ ativo: true }, { id: incluirId }] } : { ativo: true },
      select: { id: true, nome: true, ativo: true },
      orderBy: { nome: "asc" },
    }),
  );
}

/**
 * Confere a duplicidade de nome (sem diferença de caixa e espaços) e de CNPJ, entre todos os prestadores, inclusive os
 * desativados: o mesmo laboratório não pode virar duas empresas. `ignorarId` é o próprio prestador, na edição.
 */
export async function conferirDuplicidadePrestador(
  tx: Prisma.TransactionClient,
  dados: { nome: string; cnpj: string | null },
  ignorarId?: string,
): Promise<MotivoRecusaPrestador | null> {
  const outros = await tx.prestador.findMany({
    where: ignorarId ? { id: { not: ignorarId } } : {},
    select: { nome: true, cnpj: true },
  });
  const chave = chaveDoNome(dados.nome);
  if (outros.some((p) => chaveDoNome(p.nome) === chave)) return "nome_duplicado";
  if (dados.cnpj && outros.some((p) => p.cnpj === dados.cnpj)) return "cnpj_duplicado";
  return null;
}

/** Cadastra um prestador ativo. Usado em Configurações; o "+ Novo prestador" do usuário grava junto com a conta. */
export async function criarPrestador(ctx: ContextoUsuario, dados: DadosPrestador): Promise<ResultadoPrestador> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };
  const erro = validarDadosPrestador(dados);
  if (erro) return { sucesso: false, motivo: erro };
  const limpos = limparDadosPrestador(dados);
  return comContextoDeUsuario(ctx, async (tx) => {
    const duplicado = await conferirDuplicidadePrestador(tx, limpos);
    if (duplicado) return { sucesso: false as const, motivo: duplicado };
    const prestador = await tx.prestador.create({ data: limpos, select: { id: true } });
    return { sucesso: true as const, prestadorId: prestador.id };
  });
}

/** Edita nome e CNPJ. As contas ligadas continuam as mesmas. */
export async function atualizarPrestador(ctx: ContextoUsuario, prestadorId: string, dados: DadosPrestador): Promise<ResultadoPrestador> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };
  const erro = validarDadosPrestador(dados);
  if (erro) return { sucesso: false, motivo: erro };
  const limpos = limparDadosPrestador(dados);
  return comContextoDeUsuario(ctx, async (tx) => {
    if (!(await tx.prestador.findUnique({ where: { id: prestadorId }, select: { id: true } }))) {
      return { sucesso: false as const, motivo: "nao_encontrado" as const };
    }
    const duplicado = await conferirDuplicidadePrestador(tx, limpos, prestadorId);
    if (duplicado) return { sucesso: false as const, motivo: duplicado };
    await tx.prestador.update({ where: { id: prestadorId }, data: limpos });
    return { sucesso: true as const, prestadorId };
  });
}

/** Desativa ou reativa (decisão 4a): as contas ficam como estão e são desativadas uma a uma, na tela de usuários. */
export async function definirPrestadorAtivo(ctx: ContextoUsuario, prestadorId: string, ativo: boolean): Promise<ResultadoPrestador> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };
  const { count } = await comContextoDeUsuario(ctx, (tx) => tx.prestador.updateMany({ where: { id: prestadorId }, data: { ativo } }));
  return count > 0 ? { sucesso: true, prestadorId } : { sucesso: false, motivo: "nao_encontrado" };
}
