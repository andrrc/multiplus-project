import { afterAll, expect, it, vi } from "vitest";
import { atualizarTarefaAction } from "@/app/(painel)/projetos/actions";
import { obterContexto } from "@/server/auth/contexto";
import { fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

vi.mock("@/server/auth/contexto", () => ({ obterContexto: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

afterAll(fecharConexoes);

it("salva a edição administrativa, conclui a ocorrência e gera o aviso de conclusão", async () => {
  await limparFixtures();
  const chave = { perfil: "ADMIN", evento: "TAREFA_CONCLUIDA" } as const;
  const original = await ownerDb.preferenciaNotificacao.findUnique({ where: { perfil_evento: chave } });
  try {
    await ownerDb.preferenciaNotificacao.upsert({
      where: { perfil_evento: chave }, create: { ...chave, email: false, inApp: true }, update: { email: false, inApp: true },
    });
    const autor = await ownerDb.usuario.create({ data: { nome: "Admin da conclusão", email: "autor.conclusao@teste.local", perfil: "ADMIN" } });
    const destinatario = await ownerDb.usuario.create({ data: { nome: "Admin de acompanhamento", email: "destino.conclusao@teste.local", perfil: "ADMIN" } });
    const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Cliente da conclusão", segmento: "Teste", origemContato: "Teste" } });
    const projeto = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Projeto da conclusão" } });
    const prazo = new Date("2027-01-10T00:00:00.000Z");
    const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Coleta mensal", prazo, prazoOriginal: prazo, periodicidade: "MENSAL" } });
    vi.mocked(obterContexto).mockResolvedValue({ usuarioId: autor.id, perfil: "ADMIN" });

    const formulario = new FormData();
    formulario.set("nome", "Coleta mensal revisada");
    formulario.set("prazo", "2027-01-10");
    formulario.set("periodicidade", "MENSAL");
    formulario.set("status", "CONCLUIDO");
    await expect(atualizarTarefaAction(tarefa.id, formulario, null)).resolves.toMatchObject({ status: "CONCLUIDO", nome: "Coleta mensal revisada" });

    const ocorrencias = await ownerDb.tarefa.findMany({ where: { serieId: tarefa.id, id: { not: tarefa.id } } });
    expect(ocorrencias).toMatchObject([{ prazo: new Date("2027-02-10T00:00:00.000Z"), status: "A_INICIAR" }]);
    const where = { usuarioId: destinatario.id, evento: chave.evento, entidadeId: tarefa.id } as const;
    await expect.poll(() => ownerDb.notificacao.findMany({ where })).toMatchObject([{ titulo: "Tarefa concluída: Coleta mensal revisada" }]);
  } finally {
    if (original) {
      await ownerDb.preferenciaNotificacao.update({ where: { perfil_evento: chave }, data: { email: original.email, inApp: original.inApp } });
    } else {
      await ownerDb.preferenciaNotificacao.deleteMany({ where: chave });
    }
    await limparFixtures();
  }
});
