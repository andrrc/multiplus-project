import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, PrismaClient } from "@prisma/client";
import type { Perfil } from "@prisma/client";

/**
 * Cliente Prisma conectado como a role `multiplus_app` (RLS-restrita — ver
 * prisma/migrations/*_rls_policies). Usar para toda operação já autenticada
 * (após login). Login, criação de token e validação de token continuam na
 * role dona das tabelas (`src/lib/prisma.ts`), que roda antes de existir
 * sessão de usuário.
 */
const globalForPrismaApp = globalThis as unknown as {
  prismaApp: PrismaClient | undefined;
};

if (!process.env.APP_DATABASE_URL) {
  throw new Error("APP_DATABASE_URL é obrigatória para a conexão com RLS.");
}

export const prismaApp =
  globalForPrismaApp.prismaApp ??
  new PrismaClient({
    datasources: { db: { url: process.env.APP_DATABASE_URL } },
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrismaApp.prismaApp = prismaApp;
}

export type ContextoUsuario = {
  usuarioId: string;
  perfil: Perfil;
  /**
   * Fase 5.5 — "Ver como o cliente": a transação nasce `READ ONLY` no Postgres, e qualquer escrita falha no banco.
   * Só `src/lib/ver-como-cliente.ts` monta esse contexto, a partir de uma sessão ADMIN conferida no servidor.
   */
  somenteLeitura?: true;
};

type TransacaoCompartilhada = { chave: string; tx: Prisma.TransactionClient; aberta: boolean };

/** Transação aberta por `comTransacaoCompartilhada`, visível às chamadas feitas dentro dela (inclusive em `Promise.all`). */
const transacaoCompartilhada = new AsyncLocalStorage<TransacaoCompartilhada>();

const chaveDoContexto = (ctx: ContextoUsuario) => `${ctx.usuarioId}|${ctx.perfil}|${ctx.somenteLeitura ? "leitura" : "escrita"}`;

function abrirTransacao<T>(
  ctx: ContextoUsuario,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  compartilhar: boolean,
): Promise<T> {
  return prismaApp.$transaction(
    async (tx) => {
      // Precisa ser o primeiro comando da transação: depois de qualquer consulta o Postgres recusa a troca de modo.
      if (ctx.somenteLeitura) await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      await tx.$executeRaw`SELECT set_config('app.usuario_id', ${ctx.usuarioId}, true)`;
      await tx.$executeRaw`SELECT set_config('app.perfil', ${ctx.perfil}, true)`;
      if (!compartilhar) return fn(tx);
      const estado: TransacaoCompartilhada = { chave: chaveDoContexto(ctx), tx, aberta: true };
      try {
        return await transacaoCompartilhada.run(estado, () => fn(tx));
      } finally {
        // Algo disparado lá dentro e que termine depois do COMMIT abre a própria transação, em vez de usar uma já fechada.
        estado.aberta = false;
      }
    },
    // Padrão do Prisma (maxWait 2s) estoura fácil em dev com Turbopack compilando a
    // rota na hora (bloqueia a thread JS o suficiente pra perder a janela de espera
    // por uma conexão livre do pool) — não é sinal de pool esgotado de verdade.
    { maxWait: 10_000, timeout: 10_000 },
  );
}

/**
 * Executa `fn` numa transação com `app.usuario_id`/`app.perfil` setados via
 * `set_config(..., true)` (equivalente a SET LOCAL, mas parametrizável —
 * evita concatenar valores direto no SQL). As políticas de RLS do Postgres
 * leem essas duas variáveis para decidir o que cada perfil enxerga/altera.
 *
 * Dentro de `comTransacaoCompartilhada` com o mesmo contexto, reaproveita a transação dela em vez de abrir outra.
 */
export function comContextoDeUsuario<T>(
  ctx: ContextoUsuario,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const atual = transacaoCompartilhada.getStore();
  if (atual?.aberta && atual.chave === chaveDoContexto(ctx)) return fn(atual.tx);
  return abrirTransacao(ctx, fn, false);
}

/**
 * Abre uma transação com o contexto do usuário e faz toda chamada a `comContextoDeUsuario` com o mesmo contexto, feita
 * dentro de `fn`, usar essa mesma transação: um BEGIN, um par de `set_config` e um COMMIT para várias leituras de `src/lib`,
 * numa conexão só do pool. A RLS é a mesma, porque o contexto é o mesmo. Feita para leituras de página: um erro de SQL em
 * qualquer uma delas desfaz a transação inteira, então não envolver aqui chamadas que capturam erro do banco e seguem adiante.
 */
export function comTransacaoCompartilhada<T>(ctx: ContextoUsuario, fn: () => Promise<T>): Promise<T> {
  const atual = transacaoCompartilhada.getStore();
  if (atual?.aberta && atual.chave === chaveDoContexto(ctx)) return fn();
  return abrirTransacao(ctx, () => fn(), true);
}
