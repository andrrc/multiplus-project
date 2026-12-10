/**
 * Detalhe da tarefa (protótipo 05-tarefa): `buscarTarefa` traz as ocorrências anteriores concluídas da série, com os
 * comprovantes arquivados, e a última cobrança de cada subtarefa. Roda pela role RLS-restrita, como a administração.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buscarTarefa } from "@/lib/projetos-tarefas";
import { fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";

const admin = { usuarioId: "td-admin", perfil: "ADMIN" as const };
const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

beforeAll(async () => {
  await limparFixtures();
  await ownerDb.usuario.create({ data: { id: "td-admin", nome: "Talita detalhe", email: "talita.td@teste.local", perfil: "ADMIN" } });
  await ownerDb.cliente.create({ data: { id: "td-c", razaoSocial: "Cliente detalhe", tipo: "PESSOA_FISICA", segmento: "Teste", origemContato: "Teste" } });
  await ownerDb.projeto.create({ data: { id: "td-p", clienteId: "td-c", nome: "Projeto detalhe" } });
  const serie = { projetoId: "td-p", nome: "Registros mensais", periodicidade: "MENSAL" as const, serieId: "td-atual" };
  await ownerDb.tarefa.createMany({ data: [
    { ...serie, id: "td-atual", prazo: dia("2030-03-30"), status: "EM_ANDAMENTO" },
    { ...serie, id: "td-jan", prazo: dia("2030-01-30"), status: "CONCLUIDO" },
    { ...serie, id: "td-fev", prazo: dia("2030-02-28"), status: "CONCLUIDO" },
    { ...serie, id: "td-cancelada", prazo: dia("2029-12-30"), status: "CANCELADO" },
    { ...serie, id: "td-desativada", prazo: dia("2029-11-30"), status: "CONCLUIDO", ativo: false },
    { id: "td-avulsa", projetoId: "td-p", nome: "Avulsa", prazo: dia("2030-03-30") },
  ] });
  await ownerDb.subtarefa.createMany({ data: [
    { id: "td-s-jan", tarefaId: "td-jan", titulo: "Foto de janeiro", status: "CONCLUIDO" },
    { id: "td-s1", tarefaId: "td-atual", titulo: "Foto de março" },
    { id: "td-s2", tarefaId: "td-atual", titulo: "Planilha de março" },
  ] });
  const arquivo = (id: string, alvo: { tarefaId?: string; subtarefaId?: string }) =>
    ({ id, ...alvo, chave: `td/${id}`, nomeOriginal: `${id}.jpg`, tipo: "image/jpeg", tamanhoBytes: 10, enviadoPorNome: "Carlos" });
  await ownerDb.arquivoComprovante.createMany({ data: [
    arquivo("td-a1", { tarefaId: "td-fev" }),
    arquivo("td-a2", { subtarefaId: "td-s-jan" }),
    arquivo("td-a3", { subtarefaId: "td-s-jan" }),
    arquivo("td-a4", { tarefaId: "td-desativada" }),
  ] });
  await ownerDb.historicoItem.createMany({ data: [
    { id: "td-h1", subtarefaId: "td-s1", evento: "COBRANCA", autorNome: "Talita detalhe", depois: "Carlos", criadoEm: new Date("2030-03-01T10:00:00Z") },
    { id: "td-h2", subtarefaId: "td-s1", evento: "COBRANCA", autorNome: "Talita detalhe", depois: "Carlos", criadoEm: new Date("2030-03-04T08:00:00Z") },
  ] });
});

afterAll(async () => { await limparFixtures(); await fecharConexoes(); });

describe("detalhe da tarefa", () => {
  it("traz as ocorrências anteriores concluídas e ativas da série, a mais recente primeiro, com os comprovantes delas", async () => {
    const tarefa = await buscarTarefa(admin, "td-atual");
    expect(tarefa?.ocorrenciasAnteriores.itens.map((o) => o.id)).toEqual(["td-fev", "td-jan"]);
    expect(tarefa?.ocorrenciasAnteriores.comprovantes).toBe(3);
  });

  it("tarefa fora de série não tem ocorrências anteriores", async () => {
    expect((await buscarTarefa(admin, "td-avulsa"))?.ocorrenciasAnteriores).toEqual({ itens: [], comprovantes: 0 });
  });

  it("marca a última cobrança de cada subtarefa", async () => {
    const tarefa = await buscarTarefa(admin, "td-atual");
    const porId = new Map(tarefa?.subtarefas.map((s) => [s.id, s.ultimaCobranca]));
    expect(porId.get("td-s1")).toEqual(new Date("2030-03-04T08:00:00Z"));
    expect(porId.get("td-s2")).toBeNull();
  });

  it("continua só da administração", async () => {
    await expect(buscarTarefa({ usuarioId: "td-admin", perfil: "ADMIN_INTERNO" }, "td-atual")).rejects.toThrow("Ação restrita ao Administrador.");
  });
});
