/**
 * Fase 3b-1: o colaborador interno cria tarefa e subtarefa e duplica tarefa nos projetos atribuídos a ele.
 * Cobre o perfil permitido e os negados, a escolha do responsável, os limites do que o interno pode gravar (tentativas
 * diretas contra a RLS, sem passar pela aplicação) e o histórico imutável.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarTarefaDoInterno, duplicarTarefaDoInterno, listarResponsaveisDoProjeto, listarProjetosParaCriar, listarTarefasParaSubtarefa } from "@/lib/escrita-do-interno";
import { criarSubtarefa } from "@/lib/projetos-tarefas";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

const PRAZO = new Date("2030-03-15T00:00:00.000Z");
let clienteId: string;
let projetoA: string;
let projetoB: string;
let tarefaDoColega: string;
let tarefaConcluida: string;
let tarefaOriginal: string;
let pessoaComAcesso: string;
let pessoaSemAcesso: string;
let pessoaDeOutroCliente: string;
let contaDaPessoa: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let colega: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externoNoProjeto: ContextoUsuario;
let externoFora: ContextoUsuario;
let inativo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@escrita-interno.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

const semResponsavel = { responsavelId: null, responsavelUsuarioId: null };
const dadosTarefa = (extra: Record<string, unknown> = {}) => ({ projetoId: projetoA, nome: "Tarefa do interno", prazo: PRAZO, ...semResponsavel, ...extra });

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Escrita Interno", segmento: "Teste", origemContato: "Teste" } });
  const outra = await ownerDb.cliente.create({ data: { razaoSocial: "Outra Empresa", segmento: "Teste", origemContato: "Teste" } });
  clienteId = empresa.id;
  projetoA = (await ownerDb.projeto.create({ data: { clienteId, nome: "Projeto A" } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId, nome: "Projeto B" } })).id;
  pessoaSemAcesso = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId, nome: "Pessoa do cliente" } })).id;
  pessoaComAcesso = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId, nome: "Pessoa com acesso", temAcesso: true } })).id;
  pessoaDeOutroCliente = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: outra.id, nome: "Pessoa de outro cliente" } })).id;
  [admin, interno, colega, internoAlheio, externoNoProjeto, externoFora, inativo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("colega", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo-no-projeto", "ADMIN_EXTERNO"), usuario("externo-fora", "ADMIN_EXTERNO"),
    usuario("inativo", "ADMIN_INTERNO", { ativo: false }), usuario("cliente", "CLIENTE", { clienteId }),
  ]);
  contaDaPessoa = (await usuario("conta-da-pessoa", "ADMIN_EXTERNO", { pessoaEnvolvidaId: pessoaComAcesso })).usuarioId;

  tarefaDoColega = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Tarefa do colega", prazo: PRAZO, responsavelUsuarioId: colega.usuarioId } })).id;
  tarefaConcluida = (await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Tarefa concluída", prazo: PRAZO, status: "CONCLUIDO" } })).id;
  // O externo do projeto já trabalha nele: tem a atribuição TAREFA de uma tarefa do projeto.
  const tarefaDoExterno = await ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Tarefa do externo", prazo: PRAZO, responsavelUsuarioId: externoNoProjeto.usuarioId } });
  // Tarefa configurada pela administração: recorrente, com comprovante, com liberação de subtarefa e subtarefas variadas.
  tarefaOriginal = (await ownerDb.tarefa.create({
    data: {
      projetoId: projetoA, nome: "Tarefa original", descricao: "Descrição original", prazo: PRAZO, status: "EM_ANDAMENTO",
      periodicidade: "MENSAL", serieId: "serie-original", diasAntecedencia: 5, colaboradorPodeCriarSubtarefas: true,
      comprovanteExigido: true, comprovanteQuantidade: 2, comprovanteInstrucoes: ["Foto frontal", "Foto lateral"], responsavelUsuarioId: colega.usuarioId,
    },
  })).id;
  await ownerDb.subtarefa.createMany({ data: [
    { tarefaId: tarefaOriginal, titulo: "Subtarefa ativa", descricao: "Detalhe", prazo: PRAZO, etiquetas: ["Urgente"], atribuidoAUsuarioId: colega.usuarioId, comprovanteExigido: true, comprovanteQuantidade: 1, status: "EM_ANDAMENTO" },
    { tarefaId: tarefaOriginal, titulo: "Subtarefa cancelada", status: "CANCELADO" },
    { tarefaId: tarefaOriginal, titulo: "Subtarefa desativada", ativo: false },
  ] });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: colega.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
    { usuarioId: inativo.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: externoNoProjeto.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaDoExterno.id },
  ] });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("criar tarefa pelo interno", () => {
  it("cria a tarefa simples no projeto dele, com o autor, o histórico e o acesso do responsável", async () => {
    const tarefa = await criarTarefaDoInterno(interno, dadosTarefa({ nome: "  Protocolar renovação  ", descricao: " Detalhes ", responsavelUsuarioId: colega.usuarioId, status: "EM_ANDAMENTO" }));
    const gravada = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } });
    expect(gravada).toMatchObject({
      nome: "Protocolar renovação", descricao: "Detalhes", status: "EM_ANDAMENTO", criadoPorId: interno.usuarioId, criadoPorNome: "interno",
      periodicidade: null, serieId: null, comprovanteExigido: false, colaboradorPodeCriarSubtarefas: false, responsavelUsuarioId: colega.usuarioId,
    });
    expect(gravada.prazo?.toISOString()).toBe(PRAZO.toISOString());
    expect(gravada.numeroLocal).toBeGreaterThan(0);
    // O colega responsável passa a acessar a tarefa pela atribuição TAREFA.
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: colega.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id } })).toBe(1);
    const historico = await ownerDb.historicoItem.findMany({ where: { tarefaId: tarefa.id } });
    expect(historico).toHaveLength(1);
    expect(historico[0]).toMatchObject({ evento: "CRIADO", autorId: interno.usuarioId, autorNome: "interno", depois: "Protocolar renovação" });
  });

  it("aceita sem responsável, externo que já trabalha no projeto e pessoa envolvida do cliente, e dá acesso à conta da pessoa", async () => {
    expect((await criarTarefaDoInterno(interno, dadosTarefa())).id).toBeTruthy();
    const doExterno = await criarTarefaDoInterno(interno, dadosTarefa({ responsavelUsuarioId: externoNoProjeto.usuarioId }));
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: externoNoProjeto.usuarioId, entidadeTipo: "TAREFA", entidadeId: doExterno.id } })).toBe(1);
    const semAcesso = await criarTarefaDoInterno(interno, dadosTarefa({ responsavelId: pessoaSemAcesso }));
    expect(await ownerDb.atribuicao.count({ where: { entidadeTipo: "TAREFA", entidadeId: semAcesso.id } })).toBe(0);
    const comAcesso = await criarTarefaDoInterno(interno, dadosTarefa({ responsavelId: pessoaComAcesso }));
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: contaDaPessoa, entidadeTipo: "TAREFA", entidadeId: comAcesso.id } })).toBe(1);
  });

  it("recusa projeto sem atribuição, quem não é interno e dados inválidos", async () => {
    await expect(criarTarefaDoInterno(interno, dadosTarefa({ projetoId: projetoB }))).rejects.toThrow("Projeto não encontrado ou sem acesso.");
    await expect(criarTarefaDoInterno(internoAlheio, dadosTarefa())).rejects.toThrow("Projeto não encontrado ou sem acesso.");
    for (const ctx of [admin, externoNoProjeto, cliente]) {
      await expect(criarTarefaDoInterno(ctx, dadosTarefa()), ctx.perfil).rejects.toThrow("Ação exclusiva do colaborador interno.");
    }
    await expect(criarTarefaDoInterno(interno, dadosTarefa({ nome: "   " }))).rejects.toThrow("Informe o nome da tarefa.");
    await expect(criarTarefaDoInterno(interno, dadosTarefa({ nome: "x".repeat(201) }))).rejects.toThrow("até 200 caracteres");
    await expect(criarTarefaDoInterno(interno, dadosTarefa({ prazo: new Date(NaN) }))).rejects.toThrow("Informe um prazo válido.");
    for (const status of ["CONCLUIDO", "CANCELADO", "INEXISTENTE"]) {
      await expect(criarTarefaDoInterno(interno, dadosTarefa({ status })), status).rejects.toThrow("Escolha um status válido para a tarefa.");
    }
  });

  it("só aceita como responsável alguém do projeto", async () => {
    const mensagem = "O responsável precisa ser alguém deste projeto.";
    for (const responsavelUsuarioId of [admin.usuarioId, externoFora.usuarioId, internoAlheio.usuarioId, inativo.usuarioId, cliente.usuarioId, "id-que-nao-existe"]) {
      await expect(criarTarefaDoInterno(interno, dadosTarefa({ responsavelUsuarioId })), responsavelUsuarioId).rejects.toThrow(mensagem);
    }
    await expect(criarTarefaDoInterno(interno, dadosTarefa({ responsavelId: pessoaDeOutroCliente }))).rejects.toThrow(mensagem);
    await expect(criarTarefaDoInterno(interno, dadosTarefa({ responsavelId: pessoaSemAcesso, responsavelUsuarioId: colega.usuarioId }))).rejects.toThrow("Informe apenas um tipo de responsável.");
  });
});

describe("o que o interno não consegue gravar, nem direto no banco", () => {
  const dados = (extra: Record<string, unknown> = {}) => ({
    projetoId: projetoA, nome: "Direto no banco", prazo: PRAZO, criadoPorId: interno.usuarioId, ...extra,
  });
  const criarDireto = (ctx: ContextoUsuario, extra: Record<string, unknown> = {}) => comoUsuario(ctx, (tx) => tx.tarefa.create({ data: dados(extra) as never }));

  it("a criação direta válida passa; cada desvio é barrado pela RLS", async () => {
    await expect(criarDireto(interno)).resolves.toBeTruthy();
    const proibidos: Record<string, Record<string, unknown>> = {
      "outro projeto": { projetoId: projetoB },
      "recorrência": { periodicidade: "SEMANAL" },
      "série": { serieId: "serie-x" },
      "antecedência": { diasAntecedencia: 3 },
      "comprovante exigido": { comprovanteExigido: true, comprovanteQuantidade: 1 },
      "instruções de comprovante": { comprovanteInstrucoes: ["x"] },
      "liberação de subtarefa": { colaboradorPodeCriarSubtarefas: true },
      "já concluída": { status: "CONCLUIDO" },
      "já cancelada": { status: "CANCELADO" },
      "desativada": { ativo: false },
      "sem prazo": { prazo: null },
      "responsável administrador": { responsavelUsuarioId: admin.usuarioId },
      "responsável externo de fora": { responsavelUsuarioId: externoFora.usuarioId },
      "criada em nome de outro": { criadoPorId: colega.usuarioId },
    };
    for (const [nome, extra] of Object.entries(proibidos)) {
      await expect(criarDireto(interno, extra), nome).rejects.toThrow();
    }
  });

  it("interno sem atribuição, externo, cliente e interno desativado não criam tarefa", async () => {
    for (const ctx of [internoAlheio, externoNoProjeto, cliente]) {
      await expect(criarDireto(ctx, { criadoPorId: ctx.usuarioId }), ctx.perfil).rejects.toThrow();
    }
  });

  it("o interno não escreve em atribuições (nem em projeto, para dar acesso a si mesmo)", async () => {
    await expect(comoUsuario(interno, (tx) => tx.atribuicao.create({ data: { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB } }))).rejects.toThrow();
    await expect(comoUsuario(interno, (tx) => tx.$queryRaw`SELECT * FROM sincronizar_atribuicoes_da_tarefa(${tarefaDoColega})`.then(() => "ok"))).resolves.toBe("ok");
    await expect(comoUsuario(internoAlheio, (tx) => tx.$queryRaw`SELECT * FROM sincronizar_atribuicoes_da_tarefa(${tarefaDoColega})`)).rejects.toThrow("Sem permissão para atribuir esta tarefa.");
  });

  it("subtarefa direta: só EM_ANDAMENTO, sem comprovante, com responsável do projeto e em tarefa aberta", async () => {
    const criar = (ctx: ContextoUsuario, extra: Record<string, unknown> = {}, tarefaId = tarefaDoColega) =>
      comoUsuario(ctx, (tx) => tx.subtarefa.create({ data: { tarefaId, titulo: "Sub direta", criadoPorId: ctx.usuarioId, atribuidoAUsuarioId: colega.usuarioId, ...extra } as never }));
    await expect(criar(interno)).resolves.toBeTruthy();
    const proibidos: Record<string, [ContextoUsuario, Record<string, unknown>, string?]> = {
      "sem responsável": [interno, { atribuidoAUsuarioId: null }],
      "responsável de fora": [interno, { atribuidoAUsuarioId: externoFora.usuarioId }],
      "comprovante": [interno, { comprovanteExigido: true, comprovanteQuantidade: 1 }],
      "já concluída": [interno, { status: "CONCLUIDO" }],
      "tarefa concluída": [interno, {}, tarefaConcluida],
      "interno de outro projeto": [internoAlheio, {}],
      "externo sem liberação": [externoNoProjeto, {}],
    };
    for (const [nome, [ctx, extra, tarefaId]] of Object.entries(proibidos)) {
      await expect(criar(ctx, extra, tarefaId), nome).rejects.toThrow();
    }
  });

  it("o histórico não aceita escrita nem apagamento direto e só aparece para quem tem acesso", async () => {
    const tarefa = await criarTarefaDoInterno(interno, dadosTarefa({ nome: "Com histórico" }));
    await expect(comoUsuario(interno, (tx) => tx.historicoItem.create({ data: { tarefaId: tarefa.id, evento: "EDITADO", autorNome: "x" } }))).rejects.toThrow();
    await expect(comoUsuario(interno, (tx) => tx.historicoItem.deleteMany({ where: { tarefaId: tarefa.id } }))).rejects.toThrow();
    await expect(ownerDb.historicoItem.updateMany({ where: { tarefaId: tarefa.id }, data: { evento: "STATUS" } })).rejects.toThrow("Histórico imutável.");
    expect(await comoUsuario(interno, (tx) => tx.historicoItem.count({ where: { tarefaId: tarefa.id } }))).toBe(1);
    expect(await comoUsuario(admin, (tx) => tx.historicoItem.count({ where: { tarefaId: tarefa.id } }))).toBe(1);
    for (const ctx of [internoAlheio, externoNoProjeto, cliente]) {
      expect(await comoUsuario(ctx, (tx) => tx.historicoItem.count({ where: { tarefaId: tarefa.id } })), ctx.perfil).toBe(0);
    }
    await expect(comoUsuario(internoAlheio, (tx) => tx.$executeRaw`SELECT registrar_historico_item('TAREFA', ${tarefa.id}, 'EDITADO', NULL, 'x', NULL)`)).rejects.toThrow("Sem permissão para registrar o histórico deste item.");
    await expect(comoUsuario(interno, (tx) => tx.$executeRaw`SELECT registrar_historico_item('TAREFA', ${tarefa.id}, 'INVENTADO', NULL, 'x', NULL)`)).rejects.toThrow();
  });
});

describe("criar subtarefa pelo interno", () => {
  const subtarefa = (extra: Record<string, unknown> = {}) => ({ tarefaId: tarefaDoColega, titulo: "Subtarefa do interno", atribuidoAUsuarioId: colega.usuarioId, ...extra });

  it("cria em tarefa de outra pessoa, sem a liberação, com o responsável escolhido e o histórico", async () => {
    const criada = await criarSubtarefa(interno, subtarefa({ prazo: PRAZO }));
    const gravada = await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: criada.id } });
    expect(gravada).toMatchObject({ titulo: "Subtarefa do interno", status: "A_INICIAR", atribuidoAUsuarioId: colega.usuarioId, criadoPorId: interno.usuarioId, comprovanteExigido: false });
    const historico = await ownerDb.historicoItem.findMany({ where: { subtarefaId: criada.id } });
    expect(historico.map((linha) => linha.evento)).toEqual(["CRIADO"]);
  });

  it("sem responsável escolhido, ele mesmo é o responsável (formulário antigo)", async () => {
    const criada = await criarSubtarefa(interno, { tarefaId: tarefaDoColega, titulo: "Minha subtarefa" });
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: criada.id } })).atribuidoAUsuarioId).toBe(interno.usuarioId);
  });

  it("aceita pessoa envolvida do cliente e recusa responsável de fora do projeto", async () => {
    await expect(criarSubtarefa(interno, subtarefa({ atribuidoAUsuarioId: null, atribuidoAId: pessoaSemAcesso }))).resolves.toBeTruthy();
    const mensagem = "O responsável precisa ser alguém deste projeto.";
    await expect(criarSubtarefa(interno, subtarefa({ atribuidoAUsuarioId: externoFora.usuarioId }))).rejects.toThrow(mensagem);
    await expect(criarSubtarefa(interno, subtarefa({ atribuidoAUsuarioId: admin.usuarioId }))).rejects.toThrow(mensagem);
    await expect(criarSubtarefa(interno, subtarefa({ atribuidoAUsuarioId: null, atribuidoAId: pessoaDeOutroCliente }))).rejects.toThrow(mensagem);
  });

  it("recusa tarefa fechada, projeto sem atribuição e perfis sem permissão", async () => {
    await expect(criarSubtarefa(interno, subtarefa({ tarefaId: tarefaConcluida }))).rejects.toThrow("Não é possível criar subtarefa em tarefa concluída ou cancelada.");
    await expect(criarSubtarefa(internoAlheio, subtarefa())).rejects.toThrow("Você não tem permissão para criar subtarefas nesta tarefa.");
    await expect(criarSubtarefa(externoNoProjeto, subtarefa())).rejects.toThrow("Você não tem permissão para criar subtarefas nesta tarefa.");
    await expect(criarSubtarefa(cliente, subtarefa())).rejects.toThrow("Ação não disponível para este perfil.");
  });

  it("o interno não define comprovante exigido na subtarefa", async () => {
    const criada = await criarSubtarefa(interno, subtarefa({ comprovanteExigido: true, comprovanteQuantidade: 3 }));
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: criada.id } })).comprovanteExigido).toBe(false);
  });
});

describe("duplicar tarefa pelo interno", () => {
  it("copia o que a administração configurou e as subtarefas não canceladas, sem recorrência, datas, responsáveis nem envios", async () => {
    const copia = await duplicarTarefaDoInterno(interno, tarefaOriginal, { nome: "Cópia da original", prazo: new Date("2030-06-01T00:00:00.000Z"), responsavelUsuarioId: colega.usuarioId });
    const gravada = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: copia.id }, include: { subtarefas: true } });
    expect(gravada).toMatchObject({
      projetoId: projetoA, nome: "Cópia da original", descricao: "Descrição original", status: "A_INICIAR", criadoPorId: interno.usuarioId,
      periodicidade: null, serieId: null, diasAntecedencia: null, colaboradorPodeCriarSubtarefas: true,
      comprovanteExigido: true, comprovanteQuantidade: 2, comprovanteInstrucoes: ["Foto frontal", "Foto lateral"], responsavelUsuarioId: colega.usuarioId,
    });
    expect(gravada.prazo?.toISOString()).toBe("2030-06-01T00:00:00.000Z");
    expect(gravada.numeroLocal).toBeGreaterThan(0);
    expect(gravada.subtarefas).toHaveLength(1);
    expect(gravada.subtarefas[0]).toMatchObject({
      titulo: "Subtarefa ativa", descricao: "Detalhe", etiquetas: ["Urgente"], status: "A_INICIAR", prazo: null,
      atribuidoAUsuarioId: null, atribuidoAId: null, comprovanteExigido: true, comprovanteQuantidade: 1, criadoPorId: interno.usuarioId,
    });
    expect(await ownerDb.solicitacaoConclusao.count({ where: { tarefaId: copia.id } })).toBe(0);
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: colega.usuarioId, entidadeTipo: "TAREFA", entidadeId: copia.id } })).toBe(1);
    const historico = await ownerDb.historicoItem.findMany({ where: { tarefaId: copia.id } });
    expect(historico).toHaveLength(1);
    expect(historico[0]).toMatchObject({ evento: "DUPLICADO", antes: "Tarefa original", depois: "Cópia da original", autorId: interno.usuarioId });
    // A original continua como estava.
    const original = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefaOriginal }, include: { subtarefas: true } });
    expect(original.subtarefas).toHaveLength(3);
  });

  it("recusa projeto sem atribuição, responsável de fora, dados inválidos e perfis sem permissão", async () => {
    const dados = { nome: "Cópia", prazo: PRAZO };
    await expect(duplicarTarefaDoInterno(internoAlheio, tarefaOriginal, dados)).rejects.toThrow("Sem permissão para duplicar esta tarefa.");
    for (const ctx of [admin, externoNoProjeto, cliente]) {
      await expect(duplicarTarefaDoInterno(ctx, tarefaOriginal, dados), ctx.perfil).rejects.toThrow("Ação exclusiva do colaborador interno.");
    }
    await expect(duplicarTarefaDoInterno(interno, "id-que-nao-existe", dados)).rejects.toThrow("Sem permissão para duplicar esta tarefa.");
    await expect(duplicarTarefaDoInterno(interno, tarefaOriginal, { ...dados, responsavelUsuarioId: externoFora.usuarioId })).rejects.toThrow("O responsável precisa ser alguém deste projeto.");
    await expect(duplicarTarefaDoInterno(interno, tarefaOriginal, { ...dados, nome: " " })).rejects.toThrow("Informe o nome da tarefa.");
    await expect(duplicarTarefaDoInterno(interno, tarefaOriginal, { ...dados, prazo: new Date(NaN) })).rejects.toThrow("Informe um prazo válido.");
    // A função do banco também recusa quem a chama por fora da aplicação.
    await expect(comoUsuario(internoAlheio, (tx) => tx.$queryRaw`SELECT duplicar_tarefa_pelo_interno(${tarefaOriginal}, 'x', now()::timestamp, NULL, NULL)`)).rejects.toThrow("Sem permissão para duplicar esta tarefa.");
    await expect(comoUsuario(admin, (tx) => tx.$queryRaw`SELECT duplicar_tarefa_pelo_interno(${tarefaOriginal}, 'x', now()::timestamp, NULL, NULL)`)).rejects.toThrow("Sem permissão para duplicar esta tarefa.");
  });
});

describe("listas que alimentam os formulários", () => {
  it("responsáveis do projeto: colegas internos, externos que já trabalham nele e pessoas do cliente, sem a administração", async () => {
    const opcoes = await listarResponsaveisDoProjeto(interno, projetoA);
    const nomes = opcoes.usuarios.map((u) => u.nome);
    expect(nomes).toEqual(expect.arrayContaining(["interno", "colega", "externo-no-projeto"]));
    for (const fora of ["admin", "externo-fora", "interno-alheio", "inativo", "cliente"]) expect(nomes, fora).not.toContain(fora);
    expect(opcoes.usuarios.find((u) => u.nome === "externo-no-projeto")?.externo).toBe(true);
    expect(opcoes.pessoas.map((p) => p.nome)).toEqual(expect.arrayContaining(["Pessoa do cliente", "Pessoa com acesso"]));
    expect(opcoes.pessoas.map((p) => p.nome)).not.toContain("Pessoa de outro cliente");
    // Sem atribuição ao projeto, a lista vem vazia.
    expect(await listarResponsaveisDoProjeto(internoAlheio, projetoA)).toEqual({ usuarios: [], pessoas: [] });
    await expect(listarResponsaveisDoProjeto(admin, projetoA)).rejects.toThrow("Ação exclusiva do colaborador interno.");
  });

  it("projetos e tarefas para criar: só os atribuídos ao interno e só as tarefas abertas", async () => {
    expect((await listarProjetosParaCriar(interno)).map((p) => p.nome)).toEqual(["Projeto A"]);
    expect((await listarProjetosParaCriar(internoAlheio)).map((p) => p.nome)).toEqual(["Projeto B"]);
    const tarefas = (await listarTarefasParaSubtarefa(interno)).map((t) => t.nome);
    expect(tarefas).toContain("Tarefa do colega");
    expect(tarefas).not.toContain("Tarefa concluída");
    expect(await listarTarefasParaSubtarefa(internoAlheio)).toEqual([]);
  });
});
