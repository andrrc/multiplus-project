import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { carregarMensagens, dadosDoItemDaMensagem, enviarMensagemItem } from "@/lib/mensagens-item";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

let projetoId: string;
let tarefaId: string;
let subtarefaId: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let externoAlheio: ContextoUsuario;
let externoDaSubtarefa: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], clienteId?: string) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, clienteId, email: `${nome}@mensagem.teste` } });
  return { usuarioId: id, perfil };
}

type Destino = { tipo: "TAREFA" | "SUBTAREFA"; id: string };
const naTarefa = (): Destino => ({ tipo: "TAREFA", id: tarefaId });
const naSubtarefa = (): Destino => ({ tipo: "SUBTAREFA", id: subtarefaId });

/** Chama a função do banco pela role restrita, como a aplicação faz. */
const enviar = (ctx: ContextoUsuario, destino: Destino, para: ContextoUsuario | null, texto: string) =>
  comoUsuario(ctx, (tx) => tx.$queryRaw<{ id: string; texto: string; externoId: string; autorNome: string }[]>`
    SELECT * FROM enviar_mensagem_item(${destino.tipo}, ${destino.id}, CAST(${para?.usuarioId ?? null} AS text), ${texto})
  `);

const ler = (ctx: ContextoUsuario, destino: Destino) =>
  comoUsuario(ctx, (tx) => tx.mensagemItem.findMany({
    where: destino.tipo === "TAREFA" ? { tarefaId: destino.id } : { subtarefaId: destino.id },
    orderBy: { criadoEm: "asc" },
  }));

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Mensagens", segmento: "Teste", origemContato: "Teste" } });
  projetoId = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto Mensagens" } })).id;
  const outroProjeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Outro projeto" } });
  [admin, interno, internoAlheio, externo, externoAlheio, externoDaSubtarefa, cliente] = await Promise.all([
    usuario("admin", "ADMIN"),
    usuario("interno", "ADMIN_INTERNO"),
    usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"),
    usuario("externo-alheio", "ADMIN_EXTERNO"),
    usuario("externo-subtarefa", "ADMIN_EXTERNO"),
    usuario("cliente", "CLIENTE", empresa.id),
  ]);
  tarefaId = (await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa de mensagens", responsavelUsuarioId: externo.usuarioId } })).id;
  subtarefaId = (await ownerDb.subtarefa.create({
    data: { tarefaId, titulo: "Subtarefa de mensagens", atribuidoAUsuarioId: externoDaSubtarefa.usuarioId },
  })).id;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: outroProjeto.id },
  ] });
});

afterAll(async () => {
  await ownerDb.comentario.deleteMany();
  await ownerDb.mensagemItem.deleteMany();
  await limparFixtures();
  await fecharConexoes();
});

describe("mensagens com a Múltiplus pela role restrita", () => {
  it("o externo responsável escreve e lê a própria conversa; a equipe do item também lê", async () => {
    const [enviada] = await enviar(externo, naTarefa(), null, "  Preciso de uma orientação.  ");
    expect(enviada).toMatchObject({ texto: "Preciso de uma orientação.", externoId: externo.usuarioId, autorNome: "externo" });

    for (const [ctx, esperado] of [
      [externo, 1], [admin, 1], [interno, 1], [internoAlheio, 0], [externoAlheio, 0], [externoDaSubtarefa, 0], [cliente, 0],
    ] as const) {
      expect(await ler(ctx, naTarefa()), `leitura de ${ctx.perfil}`).toHaveLength(esperado);
    }
  });

  it("recusa quem não pode escrever: outro externo, interno de outro projeto, cliente e escrita em nome de outro", async () => {
    for (const ctx of [externoAlheio, externoDaSubtarefa]) {
      await expect(enviar(ctx, naTarefa(), null, "Posso?")).rejects.toThrow(/Sem permissão para enviar mensagem/);
    }
    await expect(enviar(externo, naTarefa(), externoAlheio, "Em nome de outro")).rejects.toThrow(/Sem permissão para enviar mensagem/);
    await expect(enviar(internoAlheio, naTarefa(), externo, "Intruso")).rejects.toThrow(/Sem permissão para enviar mensagem/);
    await expect(enviar(cliente, naTarefa(), externo, "Cliente")).rejects.toThrow(/Sem permissão para enviar mensagem/);
  });

  it("a equipe responde ao externo responsável, e só a ele", async () => {
    const [resposta] = await enviar(interno, naTarefa(), externo, "Pode seguir assim.");
    expect(resposta).toMatchObject({ externoId: externo.usuarioId, autorNome: "interno" });
    expect(await ler(externo, naTarefa())).toHaveLength(2);
    await enviar(admin, naTarefa(), externo, "Confirmado.");

    await expect(enviar(admin, naTarefa(), null, "Para quem?")).rejects.toThrow(/Escolha o colaborador externo/);
    await expect(enviar(admin, naTarefa(), externoAlheio, "Errado")).rejects.toThrow(/Escolha o colaborador externo/);
    await expect(enviar(admin, naTarefa(), interno, "Não é externo")).rejects.toThrow(/Escolha o colaborador externo/);
  });

  it("subtarefa tem conversa própria, e quem só tem a subtarefa não escreve na tarefa", async () => {
    await enviar(externoDaSubtarefa, naSubtarefa(), null, "Dúvida na subtarefa.");
    expect(await ler(externoDaSubtarefa, naSubtarefa())).toHaveLength(1);
    expect(await ler(externo, naSubtarefa())).toHaveLength(0);
    expect(await ler(admin, naSubtarefa())).toHaveLength(1);
    await expect(enviar(externoDaSubtarefa, naTarefa(), null, "Na tarefa")).rejects.toThrow(/Sem permissão para enviar mensagem/);
  });

  it("valida o texto: vazio, só espaços e acima de 2.000 caracteres são recusados", async () => {
    for (const texto of ["", "   \n  "]) {
      await expect(enviar(externo, naTarefa(), null, texto)).rejects.toThrow(/Escreva uma mensagem/);
    }
    await expect(enviar(externo, naTarefa(), null, "a".repeat(2001))).rejects.toThrow(/Escreva uma mensagem/);
    const [limite] = await enviar(externo, naTarefa(), null, "a".repeat(2000));
    expect(limite.texto).toHaveLength(2000);
  });

  it("é imutável: nem a role restrita nem o gatilho deixam alterar, apagar ou inserir direto", async () => {
    const [mensagem] = await ler(admin, naTarefa());
    await expect(ownerDb.mensagemItem.update({ where: { id: mensagem.id }, data: { texto: "Alterada" } })).rejects.toThrow(/imutável/);
    await expect(comoUsuario(admin, (tx) => tx.mensagemItem.update({ where: { id: mensagem.id }, data: { texto: "Alterada" } }))).rejects.toThrow();
    await expect(comoUsuario(admin, (tx) => tx.mensagemItem.delete({ where: { id: mensagem.id } }))).rejects.toThrow();
    await expect(comoUsuario(admin, (tx) => tx.mensagemItem.create({
      data: { tarefaId, externoId: externo.usuarioId, externoNome: "externo", autorNome: "admin", texto: "Direto" },
    }))).rejects.toThrow();
  });

  it("com o item fechado o externo lê, mas não escreve; a equipe continua escrevendo", async () => {
    const t = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa a fechar", responsavelUsuarioId: externo.usuarioId } });
    const alvo: Destino = { tipo: "TAREFA", id: t.id };
    await enviar(externo, alvo, null, "Antes de fechar.");
    await ownerDb.tarefa.update({ where: { id: t.id }, data: { status: "CONCLUIDO" } });

    expect(await ler(externo, alvo)).toHaveLength(1);
    await expect(enviar(externo, alvo, null, "Depois de fechar")).rejects.toThrow(/item está fechado/);
    await expect(enviar(admin, alvo, externo, "A equipe responde.")).resolves.toHaveLength(1);
    await expect(enviar(interno, alvo, externo, "O interno também.")).resolves.toHaveLength(1);
    expect(await ler(externo, alvo)).toHaveLength(3);
  });

  it("na troca de responsável, o novo não vê a conversa do anterior e o anterior perde o acesso", async () => {
    const t = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa que troca de dono", responsavelUsuarioId: externo.usuarioId } });
    const alvo: Destino = { tipo: "TAREFA", id: t.id };
    await enviar(externo, alvo, null, "Conversa do primeiro responsável.");
    await ownerDb.tarefa.update({ where: { id: t.id }, data: { responsavelUsuarioId: externoAlheio.usuarioId } });

    expect(await ler(externo, alvo)).toHaveLength(0);
    expect(await ler(externoAlheio, alvo)).toHaveLength(0);
    expect(await ler(admin, alvo)).toHaveLength(1);
    expect(await ler(interno, alvo)).toHaveLength(1);
    await expect(enviar(externo, alvo, null, "Não sou mais o responsável")).rejects.toThrow(/Sem permissão para enviar mensagem/);
    await expect(enviar(admin, alvo, externo, "Para o antigo")).rejects.toThrow(/Escolha o colaborador externo/);

    await enviar(externoAlheio, alvo, null, "Agora sou eu.");
    expect(await ler(externoAlheio, alvo)).toHaveLength(1);
    expect(await ler(externo, alvo)).toHaveLength(0);
  });

  it("quem passou a ser interno não lê nem escreve o histórico que tinha como externo, mesmo com o vínculo direto", async () => {
    const t = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa do ex-externo", responsavelUsuarioId: externo.usuarioId } });
    const alvo: Destino = { tipo: "TAREFA", id: t.id };
    await enviar(externo, alvo, null, "Histórico do externo.");
    expect(await ler(externo, alvo)).toHaveLength(1);

    await ownerDb.usuario.update({ where: { id: externo.usuarioId }, data: { perfil: "ADMIN_INTERNO" } });
    try {
      const comoInterno: ContextoUsuario = { usuarioId: externo.usuarioId, perfil: "ADMIN_INTERNO" };
      expect(await ler(comoInterno, alvo)).toHaveLength(0);
      await expect(enviar(comoInterno, alvo, null, "Agora como interno")).rejects.toThrow(/Sem permissão para enviar mensagem/);
      expect(await ler(admin, alvo)).toHaveLength(1);
    } finally {
      await ownerDb.usuario.update({ where: { id: externo.usuarioId }, data: { perfil: "ADMIN_EXTERNO" } });
    }
  });

  it("item inexistente e item vedado dão o mesmo erro, para quem não tem acesso", async () => {
    const inexistente: Destino = { tipo: "TAREFA", id: "tarefa-que-nao-existe" };
    const subInexistente: Destino = { tipo: "SUBTAREFA", id: "subtarefa-que-nao-existe" };
    for (const ctx of [externoAlheio, internoAlheio, cliente, externoDaSubtarefa]) {
      for (const destino of [inexistente, subInexistente, naTarefa()]) {
        await expect(enviar(ctx, destino, null, "Oi"), `${ctx.perfil} em ${destino.id}`)
          .rejects.toThrow("Sem permissão para enviar mensagem neste item.");
      }
    }
    // Os avisos de estado só aparecem para quem já tem acesso ao item.
    await expect(enviar(admin, inexistente, externo, "Oi")).rejects.toThrow("Sem permissão para enviar mensagem neste item.");
  });

  it("o texto inválido só é apontado a quem tem acesso; para os demais o erro é o mesmo de sempre", async () => {
    const semPermissao = "Sem permissão para enviar mensagem neste item.";
    const textoInvalido = ["", "   ", "x".repeat(2001)];
    for (const texto of textoInvalido) {
      for (const ctx of [externoAlheio, internoAlheio, cliente]) {
        await expect(enviar(ctx, naTarefa(), null, texto), `${ctx.perfil} com texto de ${texto.length} caracteres`)
          .rejects.toThrow(semPermissao);
      }
      // Quem tem acesso (a administração tem a todos os itens) recebe o erro do texto; o texto é conferido antes de existir item.
      await expect(enviar(externo, naTarefa(), null, texto)).rejects.toThrow("Escreva uma mensagem de até 2.000 caracteres.");
      await expect(enviar(admin, naTarefa(), externo, texto)).rejects.toThrow("Escreva uma mensagem de até 2.000 caracteres.");
    }
  });

  it("a equipe descobre o externo responsável; os outros perfis não recebem nada", async () => {
    const lista = (ctx: ContextoUsuario, destino: Destino) => comoUsuario(ctx, (tx) =>
      tx.$queryRaw<{ id: string; nome: string }[]>`SELECT id, nome FROM externos_responsaveis_do_item(${destino.tipo}, ${destino.id})`);
    expect(await lista(admin, naTarefa())).toEqual([{ id: externo.usuarioId, nome: "externo" }]);
    expect(await lista(interno, naTarefa())).toEqual([{ id: externo.usuarioId, nome: "externo" }]);
    expect(await lista(admin, naSubtarefa())).toEqual([{ id: externoDaSubtarefa.usuarioId, nome: "externo-subtarefa" }]);
    for (const ctx of [internoAlheio, externo, externoAlheio, cliente]) expect(await lista(ctx, naTarefa())).toEqual([]);
  });

  it("o externo deixa de ler e de escrever comentários; os outros perfis seguem como antes", async () => {
    await ownerDb.atribuicao.create({ data: { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaId } });
    const interna = await comoUsuario(admin, (tx) => tx.comentario.create({
      data: { tarefaId, texto: "Combinar com o cliente antes de responder.", autorId: admin.usuarioId },
    }));
    const doProjeto = await comoUsuario(admin, (tx) => tx.comentario.create({
      data: { projetoId, texto: "Comentário do projeto.", autorId: admin.usuarioId },
    }));
    const daSubtarefa = await comoUsuario(admin, (tx) => tx.comentario.create({
      data: { subtarefaId, texto: "Comentário da subtarefa.", autorId: admin.usuarioId },
    }));

    for (const [ctx, esperado] of [[admin, 3], [interno, 3], [internoAlheio, 0], [externo, 0], [externoDaSubtarefa, 0], [externoAlheio, 0], [cliente, 0]] as const) {
      const visiveis = await comoUsuario(ctx, (tx) => tx.comentario.findMany({ where: { id: { in: [interna.id, doProjeto.id, daSubtarefa.id] } } }));
      expect(visiveis, `comentários visíveis a ${ctx.perfil}`).toHaveLength(esperado);
    }
    for (const alvo of [{ tarefaId }, { projetoId }, { subtarefaId }]) {
      await expect(comoUsuario(externo, (tx) => tx.comentario.create({
        data: { ...alvo, texto: "O externo não comenta.", autorId: externo.usuarioId },
      })), `comentário do externo em ${Object.keys(alvo)[0]}`).rejects.toThrow();
    }
    // A equipe continua comentando.
    await expect(comoUsuario(interno, (tx) => tx.comentario.create({
      data: { tarefaId, texto: "O interno comenta.", autorId: interno.usuarioId },
    }))).resolves.toBeTruthy();
  });
});

describe("carga e envio pela biblioteca", () => {
  it("o externo recebe só a conversa dele, com a permissão de escrever; a equipe recebe todas por item", async () => {
    const t = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa da biblioteca", responsavelUsuarioId: externo.usuarioId } });
    const s = await ownerDb.subtarefa.create({ data: { tarefaId: t.id, titulo: "Subtarefa da biblioteca", atribuidoAUsuarioId: externoDaSubtarefa.usuarioId } });
    await enviarMensagemItem(externo, { tipo: "TAREFA", id: t.id }, null, "Mensagem do externo.");
    await enviarMensagemItem(admin, { tipo: "TAREFA", id: t.id }, externo.usuarioId, "Resposta da equipe.");

    const doExterno = await carregarMensagens(externo, t.id, [s.id]);
    expect(doExterno.get(t.id)).toEqual([expect.objectContaining({
      externoId: externo.usuarioId, externoNome: "Você", responsavel: true, podeEscrever: true, itemFechado: false,
      mensagens: [
        expect.objectContaining({ autorNome: "externo", texto: "Mensagem do externo.", doExterno: true }),
        expect.objectContaining({ autorNome: "admin", texto: "Resposta da equipe.", doExterno: false }),
      ],
    })]);
    expect(doExterno.get(s.id)).toEqual([]);

    for (const equipe of [admin, interno]) {
      const conversas = (await carregarMensagens(equipe, t.id, [s.id])).get(t.id)!;
      expect(conversas).toHaveLength(1);
      expect(conversas[0]).toMatchObject({ externoId: externo.usuarioId, externoNome: "externo", responsavel: true, podeEscrever: true });
      expect(conversas[0].mensagens).toHaveLength(2);
      // O externo da subtarefa aparece como destinatário possível, mesmo sem mensagens.
      expect((await carregarMensagens(equipe, t.id, [s.id])).get(s.id)).toEqual([
        expect.objectContaining({ externoId: externoDaSubtarefa.usuarioId, responsavel: true, mensagens: [] }),
      ]);
    }
    for (const alheio of [internoAlheio, externoAlheio, cliente]) {
      const carga = await carregarMensagens(alheio, t.id, [s.id]);
      // O cliente nem consulta (mapa vazio); os demais recebem a lista vazia do item.
      expect(carga.get(t.id) ?? [], `carga de ${alheio.perfil}`).toEqual([]);
    }
  });

  it("devolve ao envio os dados do item para o aviso, e recusa texto inválido antes de ir ao banco", async () => {
    const t = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa do aviso", responsavelUsuarioId: externo.usuarioId } });
    const s = await ownerDb.subtarefa.create({ data: { tarefaId: t.id, titulo: "Subtarefa do aviso", atribuidoAUsuarioId: externoDaSubtarefa.usuarioId } });
    const naTarefa = await enviarMensagemItem(externo, { tipo: "TAREFA", id: t.id }, null, "Olá");
    expect(dadosDoItemDaMensagem(naTarefa)).toEqual({ tarefaId: t.id, subtarefaId: null, projetoId, titulo: "Tarefa do aviso" });
    const naSub = await enviarMensagemItem(externoDaSubtarefa, { tipo: "SUBTAREFA", id: s.id }, null, "Olá");
    expect(dadosDoItemDaMensagem(naSub)).toEqual({ tarefaId: t.id, subtarefaId: s.id, projetoId, titulo: "Subtarefa do aviso" });
    await expect(enviarMensagemItem(externo, { tipo: "TAREFA", id: t.id }, null, "   ")).rejects.toThrow(/Escreva uma mensagem/);
  });

  it("com o item fechado o externo recebe a conversa sem poder escrever; depois da troca de dono a equipe vê as duas", async () => {
    const t = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa que fecha e troca", responsavelUsuarioId: externo.usuarioId } });
    await enviarMensagemItem(externo, { tipo: "TAREFA", id: t.id }, null, "Antes.");
    await ownerDb.tarefa.update({ where: { id: t.id }, data: { status: "CONCLUIDO" } });
    expect((await carregarMensagens(externo, t.id, [])).get(t.id)).toEqual([
      expect.objectContaining({ podeEscrever: false, itemFechado: true, mensagens: [expect.objectContaining({ texto: "Antes." })] }),
    ]);
    expect((await carregarMensagens(admin, t.id, [])).get(t.id)).toEqual([expect.objectContaining({ podeEscrever: true })]);

    await ownerDb.tarefa.update({ where: { id: t.id }, data: { status: "EM_ANDAMENTO", responsavelUsuarioId: externoAlheio.usuarioId } });
    const conversas = (await carregarMensagens(admin, t.id, [])).get(t.id)!;
    expect(conversas.map((c) => [c.externoNome, c.responsavel, c.podeEscrever, c.mensagens.length]).sort()).toEqual([
      ["externo", false, false, 1],
      ["externo-alheio", true, true, 0],
    ]);
  });
});
