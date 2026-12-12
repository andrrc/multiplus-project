import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { carregarComentariosDasSubtarefas, criarComentario, listarComentarios, listarComentariosRecentes, listarUsuariosMencionaveis } from "@/lib/comentarios";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

let projetoId: string;
let tarefaId: string;
let subtarefaId: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], clienteId?: string) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, clienteId, email: `${nome}@coment-interno.teste` } });
  return { usuarioId: id, perfil };
}

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Comentários", segmento: "Teste", origemContato: "Teste" } });
  projetoId = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto Comentários" } })).id;
  const outroProjeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Outro projeto" } });
  [admin, interno, internoAlheio, externo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"),
    usuario("interno", "ADMIN_INTERNO"),
    usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"),
    usuario("cliente", "CLIENTE", empresa.id),
  ]);
  tarefaId = (await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa comentada", responsavelUsuarioId: externo.usuarioId } })).id;
  subtarefaId = (await ownerDb.subtarefa.create({ data: { tarefaId, titulo: "Subtarefa comentada" } })).id;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: outroProjeto.id },
    { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaId },
  ] });
});

afterAll(async () => {
  await ownerDb.comentario.deleteMany();
  await limparFixtures();
  await fecharConexoes();
});

describe("comentários do colaborador interno nos níveis da tarefa e do projeto", () => {
  it("o interno atribuído ao projeto comenta e lê nos dois níveis, e a administração lê o que ele escreveu", async () => {
    const naTarefa = await criarComentario(interno, { tarefaId }, "Combinei a visita com o cliente.");
    const noProjeto = await criarComentario(interno, { projetoId }, "Projeto segue no prazo.");
    expect(naTarefa).toMatchObject({ tarefaId, autorId: interno.usuarioId });
    expect(noProjeto).toMatchObject({ projetoId, autorId: interno.usuarioId });

    for (const ctx of [interno, admin]) {
      expect((await listarComentarios(ctx, { tarefaId })).map((c) => c.id), `tarefa para ${ctx.perfil}`).toContain(naTarefa.id);
      expect((await listarComentarios(ctx, { projetoId })).map((c) => c.id), `projeto para ${ctx.perfil}`).toContain(noProjeto.id);
    }
  });

  it("a administração escreve e o interno atribuído lê, nos dois níveis", async () => {
    const naTarefa = await criarComentario(admin, { tarefaId }, "Atenção ao prazo desta tarefa.");
    const noProjeto = await criarComentario(admin, { projetoId }, "Reunião com o cliente na sexta.");
    expect((await listarComentarios(interno, { tarefaId })).map((c) => c.id)).toContain(naTarefa.id);
    expect((await listarComentarios(interno, { projetoId })).map((c) => c.id)).toContain(noProjeto.id);
  });

  it("o interno lê o comentário de outra pessoa com o nome dela, em qualquer nível, sem abrir a tabela de usuários", async () => {
    const daSubtarefa = await criarComentario(admin, { subtarefaId }, "Falta anexar a ART.");
    const daTarefa = await criarComentario(admin, { tarefaId }, "Prazo combinado com o órgão.");
    const noProjeto = await criarComentario(admin, { projetoId }, "Contrato assinado.");
    for (const [alvo, comentario] of [[{ subtarefaId }, daSubtarefa], [{ tarefaId }, daTarefa], [{ projetoId }, noProjeto]] as const) {
      const lidos = await listarComentarios(interno, alvo);
      expect(lidos.find((c) => c.id === comentario.id)?.autor, `autor em ${Object.keys(alvo)[0]}`).toEqual({ nome: "admin" });
    }
    // A função só devolve o nome (nada de e-mail, telefone ou perfil) e só dos comentários que quem chama já pode ler.
    const ids = [daSubtarefa.id, daTarefa.id, noProjeto.id];
    const chamar = (ctx: ContextoUsuario) => comoUsuario(ctx, (tx) => tx.$queryRaw<Record<string, string>[]>`SELECT * FROM nomes_dos_autores_de_comentarios(${ids}::text[])`);
    const doInterno = await chamar(interno);
    expect(doInterno).toHaveLength(3);
    for (const linha of doInterno) expect(Object.keys(linha).sort()).toEqual(["comentario_id", "nome"]);
    for (const ctx of [internoAlheio, externo, cliente]) expect(await chamar(ctx), `autores para ${ctx.perfil}`).toEqual([]);
  });

  it("o interno de outro projeto, o externo e o cliente não leem nem escrevem", async () => {
    for (const ctx of [internoAlheio, externo, cliente]) {
      expect(await listarComentarios(ctx, { tarefaId }), `leitura na tarefa por ${ctx.perfil}`).toEqual([]);
      expect(await listarComentarios(ctx, { projetoId }), `leitura no projeto por ${ctx.perfil}`).toEqual([]);
      await expect(criarComentario(ctx, { tarefaId }, "Não deveria entrar."), `escrita na tarefa por ${ctx.perfil}`).rejects.toThrow();
      await expect(criarComentario(ctx, { projetoId }, "Não deveria entrar."), `escrita no projeto por ${ctx.perfil}`).rejects.toThrow();
    }
  });

  it("só a administração e o interno atribuído são mencionáveis; o externo e o interno alheio ficam de fora", async () => {
    for (const alvo of [{ tarefaId }, { projetoId }]) {
      const ids = (await listarUsuariosMencionaveis(admin, alvo)).map((u) => u.id);
      expect(ids).toContain(interno.usuarioId);
      expect(ids).not.toContain(externo.usuarioId);
      expect(ids).not.toContain(internoAlheio.usuarioId);
    }
    // O interno menciona a administração, e a menção vale (o id precisa estar entre os mencionáveis).
    await expect(criarComentario(interno, { tarefaId }, "Veja isto, @admin.", null, null, [admin.usuarioId])).resolves.toBeTruthy();
    await expect(criarComentario(interno, { tarefaId }, "Veja isto, @externo.", null, null, [externo.usuarioId])).rejects.toThrow(/não tem acesso/);
  });

  it("a carga em lote das subtarefas devolve, para cada uma, o mesmo que a leitura individual", async () => {
    const outraSubtarefaId = (await ownerDb.subtarefa.create({ data: { tarefaId, titulo: "Outra subtarefa" } })).id;
    const vaziaId = (await ownerDb.subtarefa.create({ data: { tarefaId, titulo: "Subtarefa sem comentários" } })).id;
    await criarComentario(admin, { subtarefaId: outraSubtarefaId }, "Primeiro, @interno.", null, null, [interno.usuarioId]);
    await criarComentario(interno, { subtarefaId: outraSubtarefaId }, "Segundo.");
    await criarComentario(interno, { subtarefaId }, "Na primeira subtarefa.");
    const ids = [subtarefaId, outraSubtarefaId, vaziaId];
    for (const ctx of [admin, interno, internoAlheio, externo, cliente]) {
      const { porSubtarefa, usuariosMencionaveis } = await carregarComentariosDasSubtarefas(ctx, ids);
      for (const id of ids) {
        expect(porSubtarefa.get(id), `comentários de ${id} para ${ctx.perfil}`).toEqual(await listarComentarios(ctx, { subtarefaId: id }));
        expect(usuariosMencionaveis, `mencionáveis de ${id} para ${ctx.perfil}`).toEqual(await listarUsuariosMencionaveis(ctx, { subtarefaId: id }));
      }
    }
    expect((await carregarComentariosDasSubtarefas(admin, [outraSubtarefaId])).porSubtarefa.get(outraSubtarefaId)?.map((c) => c.texto)).toEqual(["Primeiro, @interno.", "Segundo."]);
    expect(await carregarComentariosDasSubtarefas(admin, [])).toEqual({ porSubtarefa: new Map(), usuariosMencionaveis: [] });
  });
});

describe("comentários recentes da linha do tempo", () => {
  it("lê só os mais novos, com autor, e conta o total que a RLS deixa ler", async () => {
    const todos = await listarComentarios(admin, { tarefaId });
    expect(todos.length).toBeGreaterThan(2);
    const maisNovos = [...todos].sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime() || (a.id < b.id ? 1 : -1)).slice(0, 2);
    const recentes = await listarComentariosRecentes(admin, { tarefaId }, 2);
    expect(recentes.total).toBe(todos.length);
    expect(recentes.comentarios).toEqual(maisNovos);

    const semCorte = await listarComentariosRecentes(interno, { tarefaId }, 300);
    expect(semCorte.total).toBe(semCorte.comentarios.length);
    expect(semCorte.comentarios.map((c) => c.id).sort()).toEqual((await listarComentarios(interno, { tarefaId })).map((c) => c.id).sort());

    for (const ctx of [internoAlheio, externo, cliente]) {
      expect(await listarComentariosRecentes(ctx, { tarefaId }, 2), `recentes para ${ctx.perfil}`).toEqual({ comentarios: [], total: 0 });
    }
  });
});
