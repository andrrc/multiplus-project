/** RF-014/RF-032 — limites compartilhados e proteção dos contadores de autenticação. */
import { afterAll, afterEach, beforeEach, expect, it } from "vitest";
import { reservarLimites, finalizarLimites } from "@/lib/rate-limit-banco";
import { ownerDb, appDb, fecharConexoes } from "./setup/helpers";

beforeEach(async () => { await ownerDb.limiteAutenticacao.deleteMany(); });
afterEach(async () => { await ownerDb.limiteAutenticacao.deleteMany(); });
afterAll(async () => { await fecharConexoes(); });

it("não grava endereços em texto e bloqueia acesso direto pela role restrita", async () => {
  await reservarLimites([{ chave: "login:email:pessoa@teste.local", limite: 5 }], true);
  const linhas = await ownerDb.limiteAutenticacao.findMany();
  expect(linhas).toHaveLength(1);
  expect(linhas[0].chave).not.toContain("pessoa@teste.local");
  await expect(appDb.limiteAutenticacao.findMany()).rejects.toThrow(/permission denied/i);
});

it("não apaga falhas concorrentes quando uma reserva termina com sucesso", async () => {
  const limite = [{ chave: "login:email:concorrente@teste.local", limite: 5 }];
  const sucesso = await reservarLimites(limite, true);
  const falha = await reservarLimites(limite, true);
  if (!sucesso || !falha) throw new Error("Reservas deveriam ser aceitas");
  await finalizarLimites(falha, false);
  await finalizarLimites(sucesso, true);
  const registro = await ownerDb.limiteAutenticacao.findFirstOrThrow();
  expect(registro.falhas).toBe(1);
  expect(registro.pendentes).toBe(0);
});

it("bloqueia ao atingir o limite e conta falhas diretas sem reserva pendente", async () => {
  const limite = [{ chave: "recuperacao:email:limite@teste.local", limite: 2 }];
  const primeira = await reservarLimites(limite, false);
  const segunda = await reservarLimites(limite, false);
  expect(primeira?.[0].falhas).toBe(1);
  expect(segunda?.[0].falhas).toBe(2);
  expect(segunda?.[0].expiraEm.getTime()).toBe(primeira?.[0].expiraEm.getTime());
  expect(await reservarLimites(limite, false)).toBeNull();
  const registro = await ownerDb.limiteAutenticacao.findFirstOrThrow();
  expect(registro).toMatchObject({ falhas: 2, pendentes: 0 });
  expect(registro.expiraEm.getTime()).toBe(primeira?.[0].expiraEm.getTime());
});

it("reinicia a janela de uma chave expirada e limpa as outras expiradas", async () => {
  const passado = new Date(Date.now() - 1000);
  await ownerDb.limiteAutenticacao.create({ data: { chave: "outra-expirada", falhas: 3, pendentes: 0, expiraEm: passado } });
  const limite = [{ chave: "login:ip:10.0.0.1", limite: 2 }];
  const reserva = await reservarLimites(limite, true);
  if (!reserva) throw new Error("Reserva deveria ser aceita");
  const [chaveInterna] = reserva.map((r) => r.chave);
  await ownerDb.limiteAutenticacao.update({ where: { chave: chaveInterna }, data: { falhas: 2, pendentes: 0, expiraEm: passado } });
  const nova = await reservarLimites(limite, true);
  expect(nova?.[0].falhas).toBe(0);
  expect(nova?.[0].expiraEm.getTime()).toBeGreaterThan(Date.now());
  const linhas = await ownerDb.limiteAutenticacao.findMany();
  expect(linhas).toHaveLength(1);
  expect(linhas[0]).toMatchObject({ chave: chaveInterna, falhas: 0, pendentes: 1 });
});

it("finaliza várias chaves de uma vez e ignora reservas de janelas antigas", async () => {
  const limites = [
    { chave: "login:email:lote@teste.local", limite: 5 },
    { chave: "login:ip:10.0.0.2", limite: 20 },
  ];
  const reserva = await reservarLimites(limites, true);
  if (!reserva) throw new Error("Reserva deveria ser aceita");
  await finalizarLimites(reserva, false);
  let linhas = await ownerDb.limiteAutenticacao.findMany({ orderBy: { chave: "asc" } });
  expect(linhas.map((l) => [l.falhas, l.pendentes])).toEqual([[1, 0], [1, 0]]);

  const antiga = reserva.map((r) => ({ ...r, expiraEm: new Date(r.expiraEm.getTime() - 1) }));
  const atual = await reservarLimites(limites, true);
  if (!atual) throw new Error("Reserva deveria ser aceita");
  await finalizarLimites(antiga, true);
  linhas = await ownerDb.limiteAutenticacao.findMany();
  expect(linhas.every((l) => l.pendentes === 1 && l.falhas === 1)).toBe(true);
  await finalizarLimites(atual, true);
  linhas = await ownerDb.limiteAutenticacao.findMany();
  expect(linhas.every((l) => l.pendentes === 0 && l.falhas === 0)).toBe(true);
});
