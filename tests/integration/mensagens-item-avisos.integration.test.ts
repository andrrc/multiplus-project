import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { enviarEmail } from "@/lib/email";
import { dispararEventoNotificacao } from "@/lib/notificacoes";
import { enviarMensagemItem } from "@/lib/mensagens-item";
import { avisarMensagem } from "@/lib/mensagens-item-avisos";
import { ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

vi.mock("@/lib/email", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/email")>();
  return { ...original, enviarEmail: vi.fn(async () => {}) };
});

let tarefaId: string;
let admin: ContextoUsuario;
let outroAdmin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], clienteId?: string) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, clienteId, email: `${nome}@aviso-mensagem.teste` } });
  return { usuarioId: id, perfil };
}

const avisosDe = (ctx: ContextoUsuario) => ownerDb.notificacao.findMany({ where: { evento: "MENSAGEM_ITEM", usuarioId: ctx.usuarioId } });

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Avisos de Mensagem", segmento: "Teste", origemContato: "Teste" } });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto Avisos" } });
  const outroProjeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Outro projeto" } });
  [admin, outroAdmin, interno, internoAlheio, externo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"),
    usuario("outro-admin", "ADMIN"),
    usuario("interno", "ADMIN_INTERNO"),
    usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"),
    usuario("cliente", "CLIENTE", empresa.id),
  ]);
  tarefaId = (await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa dos avisos", responsavelUsuarioId: externo.usuarioId } })).id;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: outroProjeto.id },
  ] });
});

beforeEach(async () => {
  await ownerDb.notificacao.deleteMany({ where: { evento: "MENSAGEM_ITEM" } });
  await ownerDb.registroEnvioPrazo.deleteMany({ where: { chave: { startsWith: "mensagem-item:" } } });
  vi.mocked(enviarEmail).mockClear();
});

afterAll(async () => {
  await ownerDb.notificacao.deleteMany({ where: { evento: "MENSAGEM_ITEM" } });
  await ownerDb.registroEnvioPrazo.deleteMany({ where: { chave: { startsWith: "mensagem-item:" } } });
  await ownerDb.mensagemItem.deleteMany();
  await limparFixtures();
  await fecharConexoes();
});

describe("avisos de mensagem", () => {
  it("a mensagem do externo avisa a administração e o interno do projeto, sem o autor, o interno alheio e o cliente", async () => {
    const mensagem = await enviarMensagemItem(externo, { tipo: "TAREFA", id: tarefaId }, null, "Segredo da conversa: senha 1234");
    await avisarMensagem(externo.usuarioId, mensagem);

    for (const [ctx, esperado] of [[admin, 1], [outroAdmin, 1], [interno, 1], [internoAlheio, 0], [externo, 0], [cliente, 0]] as const) {
      expect(await avisosDe(ctx), `avisos de ${ctx.perfil}`).toHaveLength(esperado);
    }
    const doAdmin = (await avisosDe(admin))[0];
    expect(doAdmin).toMatchObject({ titulo: "Nova mensagem do colaborador", url: `/tarefas/${tarefaId}#mensagens-${tarefaId}` });
    expect((await avisosDe(interno))[0].url).toBe(`/minhas-tarefas/${tarefaId}#mensagens-${tarefaId}`);
    expect(doAdmin.mensagem).toBe("Há uma nova mensagem em “Tarefa dos avisos”. Abra o item para ler e responder.");
  });

  it("a resposta da equipe avisa só o externo dono da conversa, e o aviso não leva o texto", async () => {
    const mensagem = await enviarMensagemItem(admin, { tipo: "TAREFA", id: tarefaId }, externo.usuarioId, "Resposta confidencial: use a senha 4321");
    await avisarMensagem(admin.usuarioId, mensagem);

    expect(await avisosDe(externo)).toHaveLength(1);
    for (const ctx of [admin, outroAdmin, interno, internoAlheio, cliente]) expect(await avisosDe(ctx)).toHaveLength(0);
    const aviso = (await avisosDe(externo))[0];
    expect(aviso).toMatchObject({ titulo: "Nova mensagem da Múltiplus", url: `/minhas-tarefas/${tarefaId}#mensagens-${tarefaId}` });
    // Nem o aviso no sistema nem o e-mail levam o corpo da mensagem.
    const emails = JSON.stringify(vi.mocked(enviarEmail).mock.calls);
    expect(vi.mocked(enviarEmail)).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: "externo@aviso-mensagem.teste" }));
    for (const conteudo of [aviso.titulo, aviso.mensagem, emails]) expect(conteudo).not.toMatch(/confidencial|4321/);
  });

  it("reenviar o aviso da mesma mensagem não duplica nem o aviso nem o e-mail", async () => {
    const mensagem = await enviarMensagemItem(externo, { tipo: "TAREFA", id: tarefaId }, null, "Repetida");
    await Promise.all([avisarMensagem(externo.usuarioId, mensagem), avisarMensagem(externo.usuarioId, mensagem)]);
    await avisarMensagem(externo.usuarioId, mensagem);
    expect(await avisosDe(admin)).toHaveLength(1);
    expect(await avisosDe(interno)).toHaveLength(1);
    expect(vi.mocked(enviarEmail).mock.calls.filter(([e]) => e.to === "admin@aviso-mensagem.teste")).toHaveLength(1);
  });

  it("respeita a preferência por perfil e nunca entrega ao cliente", async () => {
    const preferencias = await ownerDb.preferenciaNotificacao.findMany({ where: { evento: "MENSAGEM_ITEM" } });
    expect(preferencias.map((p) => p.perfil).sort()).toEqual(["ADMIN", "ADMIN_EXTERNO", "ADMIN_INTERNO", "CLIENTE"]);
    expect(preferencias.every((p) => p.email && p.inApp)).toBe(true);
    try {
      await ownerDb.preferenciaNotificacao.updateMany({ where: { evento: "MENSAGEM_ITEM", perfil: "ADMIN_EXTERNO" }, data: { inApp: false, email: true } });
      await dispararEventoNotificacao("MENSAGEM_ITEM", {
        titulo: "Teste", mensagem: "Teste", dedupeKey: "mensagem-item:preferencia",
        usuarioIds: [externo.usuarioId, cliente.usuarioId, interno.usuarioId],
      });
      expect(await avisosDe(externo)).toHaveLength(0);
      expect(await avisosDe(cliente)).toHaveLength(0);
      expect(await avisosDe(interno)).toHaveLength(1);
      // O canal só e-mail do externo continua ativo; o cliente não recebe e-mail.
      const destinatarios = vi.mocked(enviarEmail).mock.calls.map(([e]) => e.to);
      expect(destinatarios).toContain("externo@aviso-mensagem.teste");
      expect(destinatarios).not.toContain("cliente@aviso-mensagem.teste");
    } finally {
      await ownerDb.preferenciaNotificacao.updateMany({ where: { evento: "MENSAGEM_ITEM" }, data: { email: true, inApp: true } });
      await ownerDb.registroEnvioPrazo.deleteMany({ where: { chave: { startsWith: "mensagem-item:preferencia" } } });
    }
  });
});
