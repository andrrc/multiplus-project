/**
 * `comTransacaoCompartilhada`: as chamadas a `comContextoDeUsuario` com o mesmo contexto feitas dentro dela usam a mesma
 * transação (um BEGIN/COMMIT e um par de `set_config`), inclusive em paralelo; contexto diferente e chamadas fora dela seguem
 * com a própria transação, e a RLS continua valendo pelo contexto.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comContextoDeUsuario, comTransacaoCompartilhada } from "@/lib/prisma-app";
import { fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

let admin: ContextoUsuario;
let externo: ContextoUsuario;

const transacao = (ctx: ContextoUsuario) =>
  comContextoDeUsuario(ctx, async (tx) => {
    const [{ id, usuario }] = await tx.$queryRaw<{ id: string; usuario: string }[]>`SELECT txid_current()::text AS id, current_setting('app.usuario_id') AS usuario`;
    return { id, usuario };
  });

beforeAll(async () => {
  await limparFixtures();
  const a = await ownerDb.usuario.create({ data: { nome: "admin tx", perfil: "ADMIN", email: "admin@transacao-compartilhada.teste" } });
  const e = await ownerDb.usuario.create({ data: { nome: "externo tx", perfil: "ADMIN_EXTERNO", email: "externo@transacao-compartilhada.teste" } });
  admin = { usuarioId: a.id, perfil: "ADMIN" };
  externo = { usuarioId: e.id, perfil: "ADMIN_EXTERNO" };
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("comTransacaoCompartilhada", () => {
  it("reaproveita a transação nas chamadas com o mesmo contexto, inclusive em Promise.all", async () => {
    const { externa, internas } = await comTransacaoCompartilhada(admin, async () => ({
      externa: await transacao(admin),
      internas: await Promise.all([transacao(admin), transacao(admin), transacao(admin)]),
    }));
    expect(new Set([externa.id, ...internas.map((t) => t.id)]).size).toBe(1);
    expect(internas.every((t) => t.usuario === admin.usuarioId)).toBe(true);
  });

  it("abre outra transação para outro contexto e fora do escopo", async () => {
    const [mesma, outra] = await comTransacaoCompartilhada(admin, () => Promise.all([transacao(admin), transacao(externo)]));
    expect(outra.id).not.toBe(mesma.id);
    expect(outra.usuario).toBe(externo.usuarioId);
    const [fora1, fora2] = await Promise.all([transacao(admin), transacao(admin)]);
    expect(fora1.id).not.toBe(fora2.id);
  });

  it("depois do COMMIT, uma chamada que sobrou do escopo abre a própria transação", async () => {
    let depois: Promise<{ id: string }> | undefined;
    const dentro = await comTransacaoCompartilhada(admin, async () => {
      const t = await transacao(admin);
      depois = new Promise((resolver) => setTimeout(resolver, 50)).then(() => transacao(admin));
      return t;
    });
    expect((await depois!).id).not.toBe(dentro.id);
  });

  it("um erro dentro do escopo desfaz a transação inteira", async () => {
    await expect(comTransacaoCompartilhada(admin, async () => {
      await comContextoDeUsuario(admin, (tx) => tx.etiqueta.create({ data: { nome: "tx-compartilhada", cor: "#BFDBFE" } }));
      throw new Error("falhou");
    })).rejects.toThrow("falhou");
    expect(await ownerDb.etiqueta.count({ where: { nome: "tx-compartilhada" } })).toBe(0);
  });
});
