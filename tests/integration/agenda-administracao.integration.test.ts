/**
 * Agenda da administração: o banco devolve só os prazos do mês e as tarefas de série, e o resultado continua o mesmo
 * (tarefas antigas fora do mês somem, séries antigas projetam no mês e a ocorrência gravada não é duplicada).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listarItensAgenda } from "@/lib/projetos-tarefas";
import { ownerDb, limparFixtures, fecharConexoes } from "./setup/helpers";

const data = (valor: string) => new Date(`${valor}T00:00:00.000Z`);
const inicio = data("2030-01-01");
const fim = new Date("2030-01-31T23:59:59.000Z");
const ctx = { usuarioId: "agadm-admin", perfil: "ADMIN" as const };

beforeAll(async () => {
  await limparFixtures();
  await ownerDb.usuario.create({ data: { id: ctx.usuarioId, nome: "Admin agenda", email: "admin.agadm@teste.local", perfil: "ADMIN" } });
  await ownerDb.cliente.create({ data: { id: "agadm-cliente", razaoSocial: "Cliente agenda adm", cnpj: "55666777000302", segmento: "Industrial", origemContato: "Indicação" } });
  await ownerDb.projeto.create({ data: { id: "agadm-p", clienteId: "agadm-cliente", nome: "Projeto agenda adm" } });
  await ownerDb.tarefa.createMany({ data: [
    { id: "agadm-antiga", projetoId: "agadm-p", nome: "Antiga fora do mês", prazo: data("2020-03-10") },
    { id: "agadm-sem-prazo", projetoId: "agadm-p", nome: "Sem prazo" },
    { id: "agadm-ultimo-dia", projetoId: "agadm-p", nome: "Último dia do mês", prazo: new Date("2030-01-31T12:00:00.000Z") },
    { id: "agadm-r1", projetoId: "agadm-p", nome: "Relatório mensal", prazo: data("2029-11-15"), prazoOriginal: data("2029-11-15"), periodicidade: "MENSAL", serieId: "agadm-s1", status: "CONCLUIDO" },
    { id: "agadm-r2", projetoId: "agadm-p", nome: "Relatório mensal", prazo: data("2029-12-15"), prazoOriginal: data("2029-11-15"), periodicidade: "MENSAL", serieId: "agadm-s1" },
    { id: "agadm-g1", projetoId: "agadm-p", nome: "Coleta mensal", prazo: data("2029-12-20"), prazoOriginal: data("2029-12-20"), periodicidade: "MENSAL", serieId: "agadm-s2", status: "CONCLUIDO" },
    { id: "agadm-g2", projetoId: "agadm-p", nome: "Coleta mensal", prazo: data("2030-01-20"), prazoOriginal: data("2029-12-20"), periodicidade: "MENSAL", serieId: "agadm-s2" },
  ] });
});

afterAll(async () => { await limparFixtures(); await fecharConexoes(); });

describe("agenda da administração", () => {
  it("lista os prazos do mês, projeta séries antigas e não duplica a ocorrência gravada", async () => {
    const itens = await listarItensAgenda(ctx, inicio, fim);
    expect(itens.map(({ id, nome, prazo, projetada }) => ({ id, nome, prazo, projetada }))).toEqual([
      { id: `projetada-agadm-r2-${data("2030-01-15").toISOString()}`, nome: "Relatório mensal", prazo: data("2030-01-15"), projetada: true },
      { id: "agadm-g2", nome: "Coleta mensal", prazo: data("2030-01-20"), projetada: false },
      { id: "agadm-ultimo-dia", nome: "Último dia do mês", prazo: new Date("2030-01-31T12:00:00.000Z"), projetada: false },
    ]);
  });
});
