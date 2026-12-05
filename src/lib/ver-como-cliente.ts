/**
 * Fase 5.5 — "Ver como o cliente" (docs/analises/fase5-5-ver-como-cliente.md). A administração abre o portal de uma
 * empresa sem trocar a sessão: o servidor confere o perfil ADMIN, escolhe no banco um usuário CLIENTE ativo da
 * própria empresa, grava o registro da visualização e devolve um contexto de leitura com `somenteLeitura`, que faz a
 * transação nascer `READ ONLY` no Postgres. As páginas e rotas da visão leem com esse contexto pelas mesmas funções do
 * portal, e por isso mostram exatamente o que o cliente vê.
 */
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

export const PAGINAS_DA_VISAO = ["PAINEL", "PROJETOS", "PROJETO", "RELATORIOS", "RELATORIO_PDF", "RESUMO_PDF"] as const;
export type PaginaDaVisao = (typeof PAGINAS_DA_VISAO)[number];

export const MENSAGEM_SEM_ACESSO = "A empresa ainda não tem acesso ativo ao portal.";

export type VisaoDoCliente =
  | { situacao: "ok"; empresa: { id: string; nome: string }; leitura: ContextoUsuario; geradoPor: string }
  | { situacao: "sem-acesso"; empresa: { id: string; nome: string } }
  | { situacao: "inexistente" };

function exigirAdmin(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN") throw new Error("Visão do cliente restrita à administração.");
}

/** Usuário CLIENTE ativo mais antigo da empresa ativa; todos veem o mesmo portal, que é por empresa. */
async function situacaoDaEmpresa(ctx: ContextoUsuario, clienteId: string) {
  return comContextoDeUsuario(ctx, async (tx) => {
    const cliente = await tx.cliente.findUnique({
      where: { id: clienteId },
      select: {
        id: true, razaoSocial: true, ativo: true,
        usuarios: {
          where: { perfil: "CLIENTE", ativo: true },
          select: { id: true },
          orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
          take: 1,
        },
      },
    });
    const administrador = await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { nome: true } });
    return { cliente, administrador };
  });
}

/** Só diz se a empresa tem com quem abrir a visão, para o botão da ficha. Não grava registro. */
export async function visaoDisponivel(ctx: ContextoUsuario, clienteId: string): Promise<boolean> {
  exigirAdmin(ctx);
  const { cliente } = await situacaoDaEmpresa(ctx, clienteId);
  return Boolean(cliente?.ativo && cliente.usuarios.length > 0);
}

/**
 * Abre a visão de uma página: confere o ADMIN, escolhe o usuário e grava o registro (com o contexto da
 * administradora, antes de qualquer leitura como cliente). Empresa sem acesso ativo não gera registro.
 */
export async function abrirVisaoDoCliente(ctx: ContextoUsuario, clienteId: string, pagina: PaginaDaVisao): Promise<VisaoDoCliente> {
  exigirAdmin(ctx);
  const { cliente, administrador } = await situacaoDaEmpresa(ctx, clienteId);
  if (!cliente) return { situacao: "inexistente" };
  const empresa = { id: cliente.id, nome: cliente.razaoSocial };
  const usuarioCliente = cliente.ativo ? cliente.usuarios[0] : undefined;
  if (!usuarioCliente) return { situacao: "sem-acesso", empresa };

  // administradorId e criadoEm vêm da sessão pelo gatilho do banco; o valor daqui é só para satisfazer o tipo.
  await comContextoDeUsuario(ctx, (tx) => tx.visualizacaoComoCliente.create({
    data: { administradorId: ctx.usuarioId, clienteId: cliente.id, usuarioClienteId: usuarioCliente.id, pagina },
    select: { id: true },
  }));
  return {
    situacao: "ok",
    empresa,
    leitura: { usuarioId: usuarioCliente.id, perfil: "CLIENTE", somenteLeitura: true },
    geradoPor: `${administrador?.nome ?? "Administração"} (Múltiplus)`,
  };
}

/** Última visualização da empresa, para o quadro do portal na ficha. */
export async function ultimaVisualizacao(ctx: ContextoUsuario, clienteId: string) {
  exigirAdmin(ctx);
  return comContextoDeUsuario(ctx, (tx) => tx.visualizacaoComoCliente.findFirst({
    where: { clienteId },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: { criadoEm: true, administrador: { select: { nome: true } } },
  }));
}
