import { Perfil, type Prisma } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

/**
 * RF-039 / RN-007 / ADR-008 — desativação (soft delete) das entidades que já existem.
 * Projeto, Tarefa e Subtarefa entram aqui na Sprint 4, quando tiverem CRUD.
 */
export type EntidadeDesativavel =
  | "cliente"
  | "pessoaEnvolvida"
  | "documento"
  | "usuario"
  | "projeto"
  | "tarefa"
  | "subtarefa";

export type ResultadoDesativacao =
  | { sucesso: true }
  | { sucesso: false; motivo: "sem_permissao" | "auto_desativacao" | "nao_encontrado" | "cliente_desativado" };

/**
 * Acessos "das pessoas da empresa" de um cliente: o usuário do perfil Cliente do cadastro e os colaboradores externos
 * cuja pessoa envolvida é desse cliente. Ficam de fora a equipe da Múltiplus e os prestadores de serviço, que não têm
 * pessoa envolvida (docs/analises/desativar-cliente-bloquear-acessos.md, decisão 1).
 */
function acessosDaEmpresa(clienteId: string): Prisma.UsuarioWhereInput {
  return {
    OR: [
      { perfil: Perfil.CLIENTE, clienteId },
      { perfil: Perfil.ADMIN_EXTERNO, pessoaEnvolvida: { clienteId } },
    ],
  };
}

/** Para as confirmações da ficha: quantos acessos a desativação bloquearia e quantos a reativação devolveria. */
export async function contarAcessosDaEmpresa(
  ctx: ContextoUsuario,
  clienteId: string,
): Promise<{ ativos: number; bloqueadosComCliente: number }> {
  if (ctx.perfil !== "ADMIN") return { ativos: 0, bloqueadosComCliente: 0 };
  return comContextoDeUsuario(ctx, async (tx) => {
    const [ativos, bloqueadosComCliente] = await Promise.all([
      tx.usuario.count({ where: { AND: [acessosDaEmpresa(clienteId), { ativo: true }] } }),
      tx.usuario.count({ where: { AND: [acessosDaEmpresa(clienteId), { bloqueadoComCliente: true }] } }),
    ]);
    return { ativos, bloqueadosComCliente };
  });
}

/**
 * O cliente da empresa do usuário está desativado? Vale para o perfil Cliente (pelo cadastro) e para o externo (pela
 * pessoa envolvida). Desbloquear esse acesso é recusado até o cliente ser reativado (decisão 3).
 */
async function empresaDoUsuarioDesativada(tx: Prisma.TransactionClient, usuarioId: string): Promise<boolean> {
  const usuario = await tx.usuario.findUnique({
    where: { id: usuarioId },
    select: { cliente: { select: { ativo: true } }, pessoaEnvolvida: { select: { cliente: { select: { ativo: true } } } } },
  });
  return usuario?.cliente?.ativo === false || usuario?.pessoaEnvolvida?.cliente?.ativo === false;
}

/**
 * RF-039 — desativa ou reativa um registro. Nunca apaga: o histórico (comentários,
 * conclusões, vínculos) continua no banco, e reativar devolve o registro ao estado exato
 * anterior, porque a cascata do ADR-008 é por herança e não marca os filhos.
 *
 * A checagem de perfil acontece aqui *e* no banco: as políticas `*_write` são todas
 * ADMIN-only, então mesmo uma chamada que escapasse desta função não conseguiria
 * desativar nada (RN-007). A redundância é proposital — esconder o botão não é permissão,
 * e um `throw` na Server Action também não seria, sozinho.
 */
export async function definirAtivo(
  ctx: ContextoUsuario,
  entidade: EntidadeDesativavel,
  id: string,
  ativo: boolean,
  /**
   * Só para `cliente`. Ao desativar: bloqueia também os acessos ativos da empresa, marcando-os. Ao reativar: devolve os
   * acessos marcados. Sem a opção, a reativação só limpa a marca e os acessos continuam bloqueados.
   */
  opcoes: { acessosDaEmpresa?: boolean } = {},
): Promise<ResultadoDesativacao> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  // Sem isto, a Talita consegue se trancar para fora do próprio sistema: ela é a única
  // ADMIN, e só um ADMIN reativa usuário.
  if (entidade === "usuario" && id === ctx.usuarioId && !ativo) {
    return { sucesso: false, motivo: "auto_desativacao" };
  }

  const dados = ativo
    ? { ativo: true, desativadoEm: null, desativadoPor: null }
    : { ativo: false, desativadoEm: new Date(), desativadoPor: ctx.usuarioId };

  const afetados = await comContextoDeUsuario(ctx, async (tx): Promise<number | "cliente_desativado"> => {
    switch (entidade) {
      case "cliente": {
        const contagem = (await tx.cliente.updateMany({ where: { id }, data: dados })).count;
        if (contagem === 0) return 0;
        // Na mesma transação: o cliente não fica desativado com os acessos abertos, nem o contrário.
        if (!ativo && opcoes.acessosDaEmpresa) {
          await tx.usuario.updateMany({
            where: { AND: [acessosDaEmpresa(id), { ativo: true }] },
            // A versão nova derruba as sessões abertas de vez: sem ela, o cookie antigo voltaria a valer na reativação.
            data: { ...dados, bloqueadoComCliente: true, versaoSessao: { increment: 1 } },
          });
        } else if (ativo) {
          // Quem estava bloqueado antes da desativação não tem a marca e continua bloqueado.
          await tx.usuario.updateMany({
            where: { AND: [acessosDaEmpresa(id), { bloqueadoComCliente: true }] },
            data: opcoes.acessosDaEmpresa ? { ...dados, bloqueadoComCliente: false } : { bloqueadoComCliente: false },
          });
        }
        return contagem;
      }
      case "pessoaEnvolvida":
        return (await tx.pessoaEnvolvida.updateMany({ where: { id }, data: dados })).count;
      case "documento":
        return (await tx.documento.updateMany({ where: { id }, data: dados })).count;
      case "usuario":
        if (ativo && (await empresaDoUsuarioDesativada(tx, id))) return "cliente_desativado";
        // Bloquear ou reativar à mão tira o usuário da reativação automática do cliente.
        // Desativar também troca a versão da sessão, para o cookie antigo não voltar a valer na reativação.
        return (await tx.usuario.updateMany({
          where: { id },
          data: { ...dados, bloqueadoComCliente: false, ...(ativo ? {} : { versaoSessao: { increment: 1 } }) },
        })).count;
      case "projeto":
        return (await tx.projeto.updateMany({ where: { id }, data: dados })).count;
      case "tarefa":
        return (await tx.tarefa.updateMany({ where: { id }, data: dados })).count;
      case "subtarefa":
        return (await tx.subtarefa.updateMany({ where: { id }, data: dados })).count;
    }
  });

  // `updateMany` em vez de `update` de propósito: quando a RLS esconde a linha, o
  // `updateMany` devolve count 0, enquanto `update` estoura um erro de registro
  // inexistente — que confundiria "não existe" com "você não pode".
  if (afetados === "cliente_desativado") return { sucesso: false, motivo: "cliente_desativado" };
  return afetados > 0 ? { sucesso: true } : { sucesso: false, motivo: "nao_encontrado" };
}

/**
 * RF-039 — um registro desativado é somente leitura. A RLS já impede escrever nos
 * *filhos* de um cliente desativado (as políticas `*_write` exigem `cliente_esta_ativo`),
 * mas o próprio cliente continua gravável pelo Administrador, porque é o UPDATE que o
 * reativa. Esta função é a guarda que falta para as edições de conteúdo.
 */
export async function exigirClienteAtivo(
  ctx: ContextoUsuario,
  clienteId: string,
  /** Completa a mensagem de erro com a ação que foi barrada — "…antes de <acao>." */
  acao = "editar o cadastro",
): Promise<void> {
  const cliente = await comContextoDeUsuario(ctx, (tx) =>
    tx.cliente.findUnique({ where: { id: clienteId }, select: { ativo: true } }),
  );
  if (!cliente) throw new Error("Cliente não encontrado.");
  if (!cliente.ativo) {
    throw new Error(`Este cliente está desativado. Reative-o antes de ${acao}.`);
  }
}
