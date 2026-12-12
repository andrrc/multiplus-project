/**
 * Fase 5.2 — pasta do Google Drive da empresa. O sistema só guarda e mostra o link: quem abre a pasta é
 * decidido no compartilhamento do Drive. A leitura passa pelo RLS de `pastas_drive_cliente` (administração,
 * o próprio cliente e o interno que enxerga o cliente; nunca o externo). Só a administração grava.
 */
import { cache } from "react";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { normalizarLinkPastaDrive, type PastasDoCliente } from "@/lib/pasta-drive-regras";

export class ErroPastaDrive extends Error {}

export type PastaDrive = { url: string; atualizadoEm: Date; atualizadoPor: string | null };

/** Pasta de um cliente, para a ficha. `null` sem link cadastrado ou quando o perfil não pode lê-la. */
export async function buscarPastaDrive(ctx: ContextoUsuario, clienteId: string): Promise<PastaDrive | null> {
  if (ctx.perfil === "ADMIN_EXTERNO") return null;
  const souAdmin = ctx.perfil === "ADMIN";
  const pasta = await comContextoDeUsuario(ctx, (tx) => tx.pastaDriveCliente.findUnique({
    where: { clienteId },
    // Só a administração vê quem trocou o link por último.
    select: { url: true, atualizadoEm: true, atualizadoPor: souAdmin ? { select: { nome: true } } : false },
  }));
  if (!pasta?.url) return null;
  return { url: pasta.url, atualizadoEm: pasta.atualizadoEm, atualizadoPor: pasta.atualizadoPor?.nome ?? null };
}

/** Link da pasta da empresa do cliente logado, para o menu, o Painel e Meu perfil. */
export async function buscarPastaDriveDoCliente(ctx: ContextoUsuario): Promise<string | null> {
  if (ctx.perfil !== "CLIENTE") return null;
  const pasta = await comContextoDeUsuario(ctx, (tx) => tx.pastaDriveCliente.findFirst({
    where: { url: { not: null }, cliente: { ativo: true, usuarios: { some: { id: ctx.usuarioId } } } },
    select: { url: true },
  }));
  return pasta?.url ?? null;
}

/** Cadastra, troca ou remove (texto vazio) o link. Quem e quando são gravados pelo banco, a partir da sessão. */
export async function definirPastaDrive(ctx: ContextoUsuario, clienteId: string, entrada: string) {
  if (ctx.perfil !== "ADMIN") throw new ErroPastaDrive("Ação restrita ao Administrador.");
  let url: string | null = null;
  if (entrada.trim()) {
    const resultado = normalizarLinkPastaDrive(entrada);
    if (!resultado.ok) throw new ErroPastaDrive(resultado.erro);
    url = resultado.url;
  }

  return comContextoDeUsuario(ctx, async (tx) => {
    const cliente = await tx.cliente.findFirst({ where: { id: clienteId, ativo: true }, select: { id: true } });
    if (!cliente) throw new ErroPastaDrive("Cliente ativo não encontrado.");
    // Remover só esvazia o link: não há DELETE (RF-039).
    if (url === null) {
      await tx.pastaDriveCliente.updateMany({ where: { clienteId }, data: { url: null } });
      return null;
    }
    return tx.pastaDriveCliente.upsert({ where: { clienteId }, create: { clienteId, url }, update: { url }, select: { url: true } });
  });
}

/**
 * Fase 5.2b — a pasta da empresa e a de cada unidade ativa com pasta própria, para o menu, o Painel e Meu perfil.
 * O RLS de `pastas_drive_unidade` só entrega ao cliente as unidades ativas da própria empresa ativa.
 */
export async function buscarPastasDriveDoCliente(ctx: ContextoUsuario): Promise<PastasDoCliente> {
  if (ctx.perfil !== "CLIENTE") return { empresa: null, unidades: [] };
  return buscarPastasDriveDoClienteMemoizado(ctx.usuarioId, ctx.perfil, ctx.somenteLeitura);
}

// `cache()` compara argumentos por identidade: a chave são os campos do contexto, e não o objeto, para que o layout e a
// página compartilhem a mesma leitura na renderização.
const buscarPastasDriveDoClienteMemoizado = cache(async (
  usuarioId: string,
  perfil: ContextoUsuario["perfil"],
  somenteLeitura: ContextoUsuario["somenteLeitura"],
): Promise<PastasDoCliente> => {
  const ctx: ContextoUsuario = somenteLeitura ? { usuarioId, perfil, somenteLeitura } : { usuarioId, perfil };
  const [empresa, unidades] = await Promise.all([
    buscarPastaDriveDoCliente(ctx),
    comContextoDeUsuario(ctx, (tx) => tx.pastaDriveUnidade.findMany({
      where: { url: { not: null }, unidade: { ativo: true, cliente: { ativo: true, usuarios: { some: { id: ctx.usuarioId } } } } },
      select: { url: true, unidade: { select: { id: true, nome: true } } },
      orderBy: [{ unidade: { principal: "desc" } }, { unidade: { nome: "asc" } }, { unidadeId: "asc" }],
    })),
  ]);
  return { empresa, unidades: unidades.map((pasta) => ({ id: pasta.unidade.id, nome: pasta.unidade.nome, url: pasta.url })) };
});

/** Fase 5.2b — cadastra, troca ou remove (texto vazio) o link de uma unidade ativa. Quem e quando vêm do banco. */
export async function definirPastaDriveUnidade(ctx: ContextoUsuario, clienteId: string, unidadeId: string, entrada: string) {
  if (ctx.perfil !== "ADMIN") throw new ErroPastaDrive("Ação restrita ao Administrador.");
  let url: string | null = null;
  if (entrada.trim()) {
    const resultado = normalizarLinkPastaDrive(entrada);
    if (!resultado.ok) throw new ErroPastaDrive(resultado.erro);
    url = resultado.url;
  }

  return comContextoDeUsuario(ctx, async (tx) => {
    const unidade = await tx.unidadeCliente.findFirst({
      where: { id: unidadeId, clienteId, ativo: true, cliente: { ativo: true } },
      select: { id: true },
    });
    if (!unidade) throw new ErroPastaDrive("Unidade ativa não encontrada.");
    // Remover só esvazia o link: não há DELETE (RF-039).
    if (url === null) {
      await tx.pastaDriveUnidade.updateMany({ where: { unidadeId }, data: { url: null } });
      return null;
    }
    return tx.pastaDriveUnidade.upsert({
      where: { unidadeId },
      create: { unidadeId, clienteId, url },
      update: { url },
      select: { url: true },
    });
  });
}
