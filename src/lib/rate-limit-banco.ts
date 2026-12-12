import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Limite = { chave: string; limite: number };
type Reserva = { chave: string; falhas: number; expiraEm: Date };
const CAPACIDADE = 50_000;
const JANELA_MS = 15 * 60 * 1000;
const chaveInterna = (chave: string) => createHash("sha256").update(chave).digest("hex");
// "expiraEm" é TIMESTAMP sem fuso gravado em UTC, como o Prisma faz; independe do TimeZone da sessão.
const emUtc = (data: Date) => Prisma.sql`(${data.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

/** Agrupa as posições em rodadas sem chave repetida, mantendo a ordem das repetições. */
function emRodadas(chaves: string[]): number[][] {
  const rodadas: number[][] = [];
  const vezes = new Map<string, number>();
  chaves.forEach((chave, posicao) => {
    const rodada = vezes.get(chave) ?? 0;
    vezes.set(chave, rodada + 1);
    (rodadas[rodada] ??= []).push(posicao);
  });
  return rodadas;
}

/** Reserva tentativas antes de consultar credenciais, serializando todos os processos. */
export async function reservarLimites(limites: Limite[], pendente: boolean): Promise<Reserva[] | null> {
  const itens = limites.map((item) => ({ ...item, chave: chaveInterna(item.chave) }));
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(731042938)`;
    const agora = new Date();
    const existentes = await tx.limiteAutenticacao.findMany({
      where: { chave: { in: itens.map((i) => i.chave) }, expiraEm: { gt: agora } },
    });
    if (itens.some((item) => {
      const registro = existentes.find((e) => e.chave === item.chave);
      return registro && registro.falhas + registro.pendentes >= item.limite;
    })) return null;
    // Só chaves novas criam linhas, então a limpeza dos expirados e o teto ficam restritos a esse caso.
    if (itens.length > existentes.length) {
      const [{ quantidade }] = await tx.$queryRaw<[{ quantidade: number }]>`
        WITH expirados AS (DELETE FROM limites_autenticacao WHERE "expiraEm" <= ${emUtc(agora)} RETURNING 1)
        SELECT ((SELECT count(*) FROM limites_autenticacao) - (SELECT count(*) FROM expirados))::int AS quantidade`;
      if (quantidade + itens.length - existentes.length > CAPACIDADE) return null;
    }
    const expiraEm = new Date(agora.getTime() + JANELA_MS);
    const [falhas, pendentes] = pendente ? [0, 1] : [1, 0];
    const reservas: Reserva[] = new Array(itens.length);
    for (const rodada of emRodadas(itens.map((i) => i.chave))) {
      const linhas = await tx.$queryRaw<Reserva[]>`
        INSERT INTO limites_autenticacao (chave, falhas, pendentes, "expiraEm")
        VALUES ${Prisma.join(rodada.map((p) => Prisma.sql`(${itens[p].chave}, ${falhas}::int, ${pendentes}::int, ${emUtc(expiraEm)})`))}
        ON CONFLICT (chave) DO UPDATE SET
          falhas = limites_autenticacao.falhas + EXCLUDED.falhas,
          pendentes = limites_autenticacao.pendentes + EXCLUDED.pendentes
        RETURNING chave, falhas, "expiraEm"`;
      const porChave = new Map(linhas.map((l) => [l.chave, l]));
      for (const p of rodada) {
        const { chave, falhas: total, expiraEm: expira } = porChave.get(itens[p].chave)!;
        reservas[p] = { chave, falhas: total, expiraEm: expira };
      }
    }
    return reservas;
  });
}

/** Finaliza uma reserva sem apagar tentativas concorrentes. */
export async function finalizarLimites(reservas: Reserva[], sucesso: boolean): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(731042938)`;
    for (const rodada of emRodadas(reservas.map((r) => r.chave))) {
      await tx.$executeRaw`
        UPDATE limites_autenticacao AS l SET
          pendentes = l.pendentes - 1,
          falhas = CASE
            WHEN NOT ${sucesso}::boolean THEN l.falhas + 1
            WHEN l.pendentes = 1 AND l.falhas = r.falhas THEN 0
            ELSE l.falhas
          END
        FROM (VALUES ${Prisma.join(rodada.map((p) => Prisma.sql`(${reservas[p].chave}, ${reservas[p].falhas}::int, ${emUtc(reservas[p].expiraEm)})`))})
          AS r(chave, falhas, "expiraEm")
        WHERE l.chave = r.chave AND l.pendentes >= 1 AND l."expiraEm" = r."expiraEm"`;
    }
  });
}
