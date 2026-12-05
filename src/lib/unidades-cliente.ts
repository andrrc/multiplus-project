import { Prisma } from "@prisma/client";
import { normalizarCnpj, validarCnpj } from "@/lib/cnpj";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

export const OPCOES_UNIDADE = {
  where: { ativo: true },
  select: { id: true, nome: true },
  orderBy: [{ principal: "desc" }, { nome: "asc" }, { id: "asc" }],
} satisfies Prisma.UnidadeClienteFindManyArgs;

export class ErroUnidadeCliente extends Error {}

function exigirAdmin(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN") throw new ErroUnidadeCliente("Ação restrita ao Administrador.");
}

function validarNome(nome: string) {
  const limpo = nome.trim();
  if (!limpo || limpo.length > 120) throw new ErroUnidadeCliente("Informe um nome de até 120 caracteres.");
  return limpo;
}

export async function listarUnidadesAdministracao(ctx: ContextoUsuario, clienteId: string) {
  exigirAdmin(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.unidadeCliente.findMany({
    where: { clienteId },
    orderBy: OPCOES_UNIDADE.orderBy,
    select: {
      id: true, nome: true, cnpj: true, principal: true, ativo: true,
      _count: { select: { projetos: { where: { ativo: true } } } },
      // Fase 5.2b — pasta do Drive própria da unidade, com quem trocou por último.
      pastaDrive: { select: { url: true, atualizadoEm: true, atualizadoPor: { select: { nome: true } } } },
    },
  }));
}

export async function cadastrarUnidadeCliente(ctx: ContextoUsuario, clienteId: string, dados: { nome: string; cnpj: string }) {
  exigirAdmin(ctx);
  const nome = validarNome(dados.nome);
  if (!validarCnpj(dados.cnpj)) throw new ErroUnidadeCliente("CNPJ inválido.");
  const cnpj = normalizarCnpj(dados.cnpj);

  try {
    return await comContextoDeUsuario(ctx, async (tx) => {
      const cliente = await tx.cliente.findFirst({ where: { id: clienteId, tipo: "PESSOA_JURIDICA", ativo: true }, select: { id: true } });
      if (!cliente) throw new ErroUnidadeCliente("Escolha uma pessoa jurídica ativa.");
      return tx.unidadeCliente.create({ data: { clienteId, nome, cnpj } });
    });
  } catch (erro) {
    if ((erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002")
        || (erro instanceof Error && erro.message.includes("Este CNPJ já está cadastrado."))) {
      throw new ErroUnidadeCliente("Este CNPJ já está cadastrado.");
    }
    throw erro;
  }
}

export async function atualizarUnidadeCliente(
  ctx: ContextoUsuario,
  clienteId: string,
  unidadeId: string,
  dados: { nome: string } | { ativo: boolean },
) {
  exigirAdmin(ctx);
  try {
    return await comContextoDeUsuario(ctx, async (tx) => {
      const unidade = await tx.unidadeCliente.findFirst({
        where: { id: unidadeId, clienteId, cliente: { ativo: true } },
        select: { id: true, principal: true, _count: { select: { projetos: { where: { ativo: true } } } } },
      });
      if (!unidade) throw new ErroUnidadeCliente("Unidade indisponível.");
      if ("nome" in dados) return tx.unidadeCliente.update({ where: { id: unidade.id }, data: { nome: validarNome(dados.nome) } });
      if (!dados.ativo) {
        if (unidade.principal) throw new ErroUnidadeCliente("A unidade principal não pode ser desativada.");
        const total = unidade._count.projetos;
        if (total) throw new ErroUnidadeCliente(`Resolva o vínculo de ${total} ${total === 1 ? "projeto ativo" : "projetos ativos"} antes de desativar a unidade.`);
      }
      return tx.unidadeCliente.update({ where: { id: unidade.id }, data: { ativo: dados.ativo } });
    });
  } catch (erro) {
    if (erro instanceof Error && erro.message.includes("A unidade ainda tem projetos ativos.")) {
      throw new ErroUnidadeCliente("Resolva os vínculos dos projetos ativos antes de desativar a unidade.");
    }
    throw erro;
  }
}

/** Valida no mesmo contexto do projeto. O gatilho também protege o vínculo contra alterações concorrentes. */
export async function unidadeParaProjeto(
  tx: Prisma.TransactionClient,
  clienteId: string,
  unidadeId: string | null | undefined,
) {
  const cliente = await tx.cliente.findFirst({ where: { id: clienteId, ativo: true }, select: { tipo: true } });
  if (!cliente) throw new ErroUnidadeCliente("Cliente ativo não encontrado.");
  if (cliente.tipo === "PESSOA_FISICA" && !unidadeId) return null;
  if (unidadeId && cliente.tipo === "PESSOA_JURIDICA") {
    const unidade = await tx.unidadeCliente.findFirst({
      where: { id: unidadeId, clienteId, ativo: true },
      select: { id: true },
    });
    if (unidade) return unidade.id;
  }
  throw new ErroUnidadeCliente(cliente.tipo === "PESSOA_FISICA"
    ? "Clientes pessoa física não têm unidade."
    : "Escolha uma unidade ativa deste cliente.");
}
