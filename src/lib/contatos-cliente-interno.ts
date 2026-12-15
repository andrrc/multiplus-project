import type { PessoaDaEmpresa, PontoDeContatoDoInterno } from "@/lib/pessoas-cliente-interno";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

type ContatosDoCliente = { pessoas: PessoaDaEmpresa[]; pontoContato: PontoDeContatoDoInterno | null };

export async function buscarContatosDoClienteParaInterno(ctx: ContextoUsuario, clienteId: string): Promise<ContatosDoCliente | null> {
  if (ctx.perfil !== "ADMIN_INTERNO") return null;
  const [cartoes] = await comContextoDeUsuario(ctx, (tx) => tx.$queryRaw<ContatosDoCliente[]>`
    SELECT pessoas, "pontoContato" FROM pessoas_e_contato_do_cliente_para_interno(${clienteId})
  `);
  return cartoes ?? null;
}
