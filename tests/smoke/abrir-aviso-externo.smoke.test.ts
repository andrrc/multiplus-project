import { afterAll, expect, it, vi } from "vitest";
import { GET } from "@/app/api/avisos/[id]/abrir/route";
import { obterContexto } from "@/server/auth/contexto";
import { fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

vi.mock("@/server/auth/contexto", () => ({ obterContexto: vi.fn() }));

afterAll(fecharConexoes);

it("redireciona um aviso antigo para a subtarefa enquanto ela é do externo", async () => {
  await limparFixtures();
  try {
    const externo = await ownerDb.usuario.create({ data: { nome: "Externo", email: "aviso.externo@teste.local", perfil: "ADMIN_EXTERNO" } });
    const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa avisos", segmento: "Teste", origemContato: "Teste" } });
    const projeto = await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Projeto de teste" } });
    const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Relatório", prazo: new Date("2035-02-01"), responsavelUsuarioId: externo.id } });
    const subtarefa = await ownerDb.subtarefa.create({ data: { tarefaId: tarefa.id, titulo: "Registro fotográfico", atribuidoAUsuarioId: externo.id } });
    const aviso = await ownerDb.notificacao.create({ data: {
      usuarioId: externo.id, evento: "ATRIBUICAO_RECEBIDA", titulo: "Nova atribuição", mensagem: "Você recebeu uma subtarefa.",
      url: `/minhas-tarefas/${tarefa.id}`, alvoTipo: "SUBTAREFA", alvoId: subtarefa.id,
    } });
    vi.mocked(obterContexto).mockResolvedValue({ usuarioId: externo.id, perfil: "ADMIN_EXTERNO" });

    const abrir = () => GET(new Request(`https://app.teste/api/avisos/${aviso.id}/abrir`), { params: Promise.resolve({ id: aviso.id }) });
    const destino = await abrir();
    expect(destino.status).toBe(303);
    expect(destino.headers.get("Location")).toBe(`/minhas-tarefas/${tarefa.id}?subtarefa=${subtarefa.id}#subtarefa-${subtarefa.id}`);

    await ownerDb.subtarefa.update({ where: { id: subtarefa.id }, data: { atribuidoAUsuarioId: null } });
    const semAcesso = await abrir();
    expect(semAcesso.status).toBe(303);
    expect(semAcesso.headers.get("Location")).toBe("/minhas-notificacoes");
  } finally {
    await limparFixtures();
  }
});
