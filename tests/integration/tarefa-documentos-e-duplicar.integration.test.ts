/**
 * Detalhe da tarefa como no protótipo 05-tarefa (análise tarefa-documentos-e-duplicar, aprovada em 10/12/2026):
 *  - documentos de apoio vinculados à tarefa: só a administração grava; quem já lia os documentos do cliente continua
 *    lendo; o cliente não lê documento de tarefa; a próxima ocorrência da série leva os documentos, a duplicação não;
 *  - "Duplicar tarefa" pela administração em qualquer tarefa ativa; o interno continua só no projeto atribuído.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buscarTarefa, buscarTarefaParaColaborador, concluirTarefa, criarDocumentoProjeto, duplicarTarefa } from "@/lib/projetos-tarefas";
import { classificarDocumentos } from "@/lib/clientes";
import { adicionarDocumentoOperacional } from "@/lib/projetos-tarefas";
import { duplicarTarefaDoInterno } from "@/lib/escrita-do-interno";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

const PRAZO = new Date("2030-03-15T00:00:00.000Z");
let clienteId: string;
let outroClienteId: string;
let projetoA: string;
let projetoB: string;
let projetoDeOutro: string;
let tarefaA: string;
let tarefaB: string;
let tarefaRecorrente: string;
let pessoaDoCliente: string;
let pessoaDeOutroCliente: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome}@tarefa-documentos.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

const documento = (extra: Record<string, unknown> = {}) => ({ classificacao: "OPERACIONAL" as const, clienteId, projetoId: projetoA, tarefaId: tarefaA, nome: "Modelo de planilha", link: "https://drive.google.com/file/d/abc", ...extra });

beforeAll(async () => {
  await limparFixtures();
  clienteId = (await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Documentos", segmento: "Teste", origemContato: "Teste" } })).id;
  outroClienteId = (await ownerDb.cliente.create({ data: { razaoSocial: "Outra Empresa", segmento: "Teste", origemContato: "Teste" } })).id;
  projetoA = (await ownerDb.projeto.create({ data: { clienteId, nome: "Projeto A" } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId, nome: "Projeto B" } })).id;
  projetoDeOutro = (await ownerDb.projeto.create({ data: { clienteId: outroClienteId, nome: "Projeto de outro cliente" } })).id;
  pessoaDoCliente = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId, nome: "Pessoa do cliente" } })).id;
  pessoaDeOutroCliente = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: outroClienteId, nome: "Pessoa de outro cliente" } })).id;
  [admin, interno, internoAlheio, externo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", { clienteId }),
  ]);

  tarefaA = (await ownerDb.tarefa.create({
    data: {
      projetoId: projetoA, nome: "Tarefa A", descricao: "Descrição", prazo: PRAZO, status: "EM_ANDAMENTO",
      comprovanteExigido: true, comprovanteQuantidade: 2, responsavelUsuarioId: externo.usuarioId,
    },
  })).id;
  tarefaB = (await ownerDb.tarefa.create({ data: { projetoId: projetoB, nome: "Tarefa B", prazo: PRAZO } })).id;
  tarefaRecorrente = (await ownerDb.tarefa.create({
    data: { projetoId: projetoA, nome: "Registros mensais", prazo: PRAZO, prazoOriginal: PRAZO, periodicidade: "MENSAL", serieId: "serie-docs" },
  })).id;
  await ownerDb.subtarefa.createMany({ data: [
    { tarefaId: tarefaA, titulo: "Subtarefa ativa", prazo: PRAZO, atribuidoAUsuarioId: externo.usuarioId, status: "EM_ANDAMENTO" },
    { tarefaId: tarefaA, titulo: "Subtarefa cancelada", status: "CANCELADO" },
  ] });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoDeOutro },
    { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaA },
  ] });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("documentos de apoio da tarefa", () => {
  it("a administração vincula o documento à tarefa e ele aparece no detalhe da tarefa, não no bloco do projeto", async () => {
    const criado = await criarDocumentoProjeto(admin, documento());
    expect(criado).toMatchObject({ clienteId, projetoId: projetoA, tarefaId: tarefaA, nome: "Modelo de planilha" });
    expect((await buscarTarefa(admin, tarefaA))?.documentos.map((d) => d.nome)).toEqual(["Modelo de planilha"]);
    expect((await buscarTarefa(admin, tarefaB))?.documentos).toEqual([]);
  });

  it("recusa tarefa de outro projeto, tarefa sem projeto, link que não é http(s) e perfis que não são a administração", async () => {
    await expect(criarDocumentoProjeto(admin, documento({ tarefaId: tarefaB }))).rejects.toThrow("Tarefa não encontrada neste projeto.");
    await expect(criarDocumentoProjeto(admin, documento({ projetoId: null }))).rejects.toThrow("Tarefa não encontrada neste projeto.");
    await expect(criarDocumentoProjeto(admin, documento({ link: "javascript:alert(1)" }))).rejects.toThrow();
    for (const ctx of [interno, externo, cliente]) {
      await expect(criarDocumentoProjeto(ctx, documento()), ctx.perfil).rejects.toThrow();
    }
    // Direto na tabela, a RLS continua recusando a escrita de quem não é ADMIN.
    await expect(comoUsuario(interno, (tx) => tx.documento.create({ data: documento({ nome: "Pelo interno" }) }))).rejects.toThrow();
  });

  it("o interno do projeto e o externo da tarefa leem; o cliente e o interno de outro projeto não", async () => {
    const lidos = async (ctx: ContextoUsuario) => (await comoUsuario(ctx, (tx) => tx.documento.findMany({ where: { tarefaId: tarefaA } }))).map((d) => d.nome);
    expect(await lidos(admin)).toEqual(["Modelo de planilha"]);
    expect(await lidos(interno)).toEqual(["Modelo de planilha"]);
    expect(await lidos(externo)).toEqual(["Modelo de planilha"]);
    expect(await lidos(cliente)).toEqual([]);
    expect(await lidos(internoAlheio)).toEqual([]);
    // O cliente continua lendo os documentos do projeto que não são de tarefa.
    await criarDocumentoProjeto(admin, documento({ tarefaId: null, nome: "Pasta do projeto" }));
    const doCliente = await comoUsuario(cliente, (tx) => tx.documento.findMany({ where: { projetoId: projetoA } }));
    expect(doCliente.map((d) => d.nome)).toEqual(["Pasta do projeto"]);
    // Tela do colaborador: os documentos da tarefa vêm junto.
    expect((await buscarTarefaParaColaborador(externo, tarefaA))?.documentos.map((d) => d.nome)).toEqual(["Modelo de planilha"]);
  });

  it("a próxima ocorrência da série recorrente leva os documentos ativos", async () => {
    await criarDocumentoProjeto(admin, documento({ tarefaId: tarefaRecorrente, nome: "Modelo mensal" }));
    const desativado = await criarDocumentoProjeto(admin, documento({ tarefaId: tarefaRecorrente, nome: "Modelo antigo" }));
    await ownerDb.documento.update({ where: { id: desativado.id }, data: { ativo: false } });
    await concluirTarefa(admin, tarefaRecorrente);
    const proxima = await ownerDb.tarefa.findFirstOrThrow({ where: { serieId: "serie-docs", id: { not: tarefaRecorrente } } });
    const copiados = await ownerDb.documento.findMany({ where: { tarefaId: proxima.id } });
    expect(copiados.map((d) => [d.nome, d.clienteId, d.projetoId, d.ativo, d.classificacao])).toEqual([["Modelo mensal", clienteId, projetoA, true, "OPERACIONAL"]]);
    // O original continua na ocorrência concluída.
    expect(await ownerDb.documento.count({ where: { tarefaId: tarefaRecorrente, ativo: true } })).toBe(1);
  });
});

describe("duplicar tarefa pela administração", () => {
  it("copia a configuração e as subtarefas não canceladas, sem documentos, e registra DUPLICADO", async () => {
    const nova = await duplicarTarefa(admin, tarefaA, { nome: "Cópia da A", prazo: PRAZO, responsavelId: pessoaDoCliente, responsavelUsuarioId: null });
    const copia = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: nova.id }, include: { subtarefas: true, documentos: true } });
    expect(copia).toMatchObject({
      projetoId: projetoA, nome: "Cópia da A", descricao: "Descrição", status: "A_INICIAR", periodicidade: null,
      comprovanteExigido: true, comprovanteQuantidade: 2, responsavelId: pessoaDoCliente, responsavelUsuarioId: null,
    });
    expect(copia.subtarefas.map((s) => [s.titulo, s.status, s.prazo, s.atribuidoAUsuarioId])).toEqual([["Subtarefa ativa", "A_INICIAR", null, null]]);
    expect(copia.documentos).toEqual([]);
    const historico = await ownerDb.historicoItem.findFirstOrThrow({ where: { tarefaId: nova.id, evento: "DUPLICADO" } });
    expect(historico).toMatchObject({ autorId: admin.usuarioId, antes: "Tarefa A", depois: "Cópia da A" });
  });

  it("vale para tarefa de qualquer projeto e aceita alguém da equipe como responsável", async () => {
    const nova = await duplicarTarefa(admin, tarefaB, { nome: "Cópia da B", prazo: PRAZO, responsavelId: null, responsavelUsuarioId: interno.usuarioId });
    expect(await ownerDb.atribuicao.count({ where: { usuarioId: interno.usuarioId, entidadeTipo: "TAREFA", entidadeId: nova.id } })).toBe(1);
  });

  it("recusa responsável de outro cliente, os dois responsáveis juntos, dados inválidos e tarefa inexistente", async () => {
    const dados = { nome: "Cópia", prazo: PRAZO, responsavelId: null, responsavelUsuarioId: null };
    await expect(duplicarTarefa(admin, tarefaA, { ...dados, responsavelId: pessoaDeOutroCliente })).rejects.toThrow("A pessoa envolvida não pertence ao cliente deste projeto.");
    await expect(duplicarTarefa(admin, tarefaA, { ...dados, responsavelId: pessoaDoCliente, responsavelUsuarioId: interno.usuarioId })).rejects.toThrow("Informe apenas um tipo de responsável.");
    await expect(duplicarTarefa(admin, tarefaA, { ...dados, responsavelUsuarioId: cliente.usuarioId })).rejects.toThrow();
    await expect(duplicarTarefa(admin, tarefaA, { ...dados, nome: " " })).rejects.toThrow("Informe o nome da tarefa.");
    await expect(duplicarTarefa(admin, tarefaA, { ...dados, prazo: new Date(NaN) })).rejects.toThrow("Informe um prazo válido.");
    await expect(duplicarTarefa(admin, "id-que-nao-existe", dados)).rejects.toThrow("Sem permissão para duplicar esta tarefa.");
    // A função do banco também confere o responsável quando chamada por fora da aplicação.
    await expect(comoUsuario(admin, (tx) => tx.$queryRaw`SELECT duplicar_tarefa(${tarefaA}, 'x', now()::timestamp, NULL, ${pessoaDeOutroCliente})`)).rejects.toThrow("A pessoa envolvida não pertence ao cliente deste projeto.");
  });

  it("os demais perfis não duplicam pela administração; o interno continua só no projeto atribuído", async () => {
    const dados = { nome: "Cópia", prazo: PRAZO, responsavelId: null, responsavelUsuarioId: null };
    for (const ctx of [interno, externo, cliente]) {
      await expect(duplicarTarefa(ctx, tarefaA, dados), ctx.perfil).rejects.toThrow();
    }
    for (const ctx of [internoAlheio, externo, cliente]) {
      await expect(comoUsuario(ctx, (tx) => tx.$queryRaw`SELECT duplicar_tarefa(${tarefaA}, 'x', now()::timestamp, NULL, NULL)`), ctx.perfil).rejects.toThrow("Sem permissão para duplicar esta tarefa.");
    }
    // O caminho do interno segue funcionando no projeto atribuído e recusando o restante.
    expect((await duplicarTarefaDoInterno(interno, tarefaA, { nome: "Cópia do interno", prazo: PRAZO })).nome).toBe("Cópia do interno");
    await expect(duplicarTarefaDoInterno(internoAlheio, tarefaA, { nome: "x", prazo: PRAZO })).rejects.toThrow("Sem permissão para duplicar esta tarefa.");
  });
});

describe("documentos operacionais e revisão da classificação", () => {
  const link = "https://docs.google.com/document/d/teste/edit";

  it("inclui no projeto inteiro, deriva o cliente e publica o operacional no portal", async () => {
    const id = await adicionarDocumentoOperacional(interno, projetoA, "Vistoria entregue", link);
    const documento = await comoUsuario(cliente, tx => tx.documento.findUniqueOrThrow({ where: { id } }));
    expect(documento).toMatchObject({ clienteId, projetoId: projetoA, tarefaId: null, ativo: true, classificacao: "OPERACIONAL", link });
    expect(await comoUsuario(interno, tx => tx.documento.updateMany({ where: { id }, data: { ativo: false } }))).toEqual({ count: 0 });
  });

  it("revalida o perfil, a atribuição inteira, a conta, o projeto, o cliente e o link no banco", async () => {
    const peloBanco = (ctx: ContextoUsuario, id = projetoA, url = link) => comoUsuario(ctx, tx =>
      tx.$queryRaw`SELECT adicionar_documento_operacional(${id}, 'Licença', ${url})`);
    for (const ctx of [internoAlheio, externo, cliente, admin]) await expect(peloBanco(ctx)).rejects.toThrow("Sem permissão");
    await expect(adicionarDocumentoOperacional(interno, projetoA, "Documento", "http://drive.google.com/doc")).rejects.toThrow("link HTTPS");
    await expect(peloBanco(interno, projetoA, "https://example.org/doc")).rejects.toThrow("link HTTPS");

    const conta = await usuario("restricoes", "ADMIN_INTERNO");
    const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa de teste", segmento: "Teste", origemContato: "Teste" } });
    const projeto = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto dos limites" } });
    const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Única tarefa do interno" } });
    await ownerDb.atribuicao.create({ data: { usuarioId: conta.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id } });
    await expect(peloBanco(conta, projeto.id)).rejects.toThrow("Sem permissão");
    const atribuicao = await ownerDb.atribuicao.create({ data: { usuarioId: conta.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id } });
    await ownerDb.usuario.update({ where: { id: conta.usuarioId }, data: { ativo: false } });
    await expect(peloBanco(conta, projeto.id)).rejects.toThrow("Sem permissão");
    await ownerDb.usuario.update({ where: { id: conta.usuarioId }, data: { ativo: true } });
    await ownerDb.cliente.update({ where: { id: empresa.id }, data: { ativo: false } });
    await expect(peloBanco(conta, projeto.id)).rejects.toThrow("Sem permissão");
    await ownerDb.cliente.update({ where: { id: empresa.id }, data: { ativo: true } });
    await ownerDb.projeto.update({ where: { id: projeto.id }, data: { ativo: false } });
    await expect(peloBanco(conta, projeto.id)).rejects.toThrow("Sem permissão");
    await ownerDb.projeto.update({ where: { id: projeto.id }, data: { ativo: true } });
    await ownerDb.atribuicao.delete({ where: { id: atribuicao.id } });
    await expect(peloBanco(conta, projeto.id)).rejects.toThrow("Sem permissão");
  });

  it("protege pendentes e comerciais, inclusive nas funções do portal, e limita a revisão ao cliente", async () => {
    const comercial = await criarDocumentoProjeto(admin, { clienteId, projetoId: projetoA, nome: "Arquivo um", link, classificacao: "COMERCIAL" });
    const legado = await criarDocumentoProjeto(admin, { clienteId, projetoId: projetoA, nome: "Arquivo dois", link });
    await adicionarDocumentoOperacional(interno, projetoA, "Roteiro de campo", link);
    const ids = [comercial.id, legado.id];
    for (const ctx of [interno, externo, cliente, internoAlheio]) {
      expect(await comoUsuario(ctx, tx => tx.documento.count({ where: { id: { in: ids } } }))).toBe(0);
      await expect(classificarDocumentos(ctx, clienteId, ids, "OPERACIONAL")).rejects.toThrow("administração");
    }
    const listarPortal = () => comoUsuario(cliente, async tx => ({
      individual: await tx.$queryRaw<{ titulo: string }[]>`SELECT titulo FROM atualizacoes_portal(${projetoA}, 200) WHERE tipo = 'DOCUMENTO'`,
      lote: await tx.$queryRaw<{ titulo: string }[]>`SELECT titulo FROM atualizacoes_portal_lote(ARRAY[${projetoA}]::text[], 200) WHERE tipo = 'DOCUMENTO'`,
    }));
    for (const eventos of Object.values(await listarPortal())) {
      expect(eventos.map(e => e.titulo)).toContain("Roteiro de campo");
      expect(eventos.map(e => e.titulo)).not.toContain("Arquivo um");
      expect(eventos.map(e => e.titulo)).not.toContain("Arquivo dois");
    }
    const alheio = await criarDocumentoProjeto(admin, { clienteId: outroClienteId, nome: "Outro", link });
    await expect(classificarDocumentos(admin, clienteId, [legado.id, alheio.id], "OPERACIONAL")).rejects.toThrow("deste cliente");
    expect((await ownerDb.documento.findUniqueOrThrow({ where: { id: legado.id } })).classificacao).toBe("PENDENTE");
    expect(await classificarDocumentos(admin, clienteId, ids, "OPERACIONAL")).toBe(2);
    for (const eventos of Object.values(await listarPortal())) expect(eventos.map(e => e.titulo)).toEqual(expect.arrayContaining(["Arquivo um", "Arquivo dois"]));
  });
});
