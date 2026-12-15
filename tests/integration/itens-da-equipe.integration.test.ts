import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contarItensDaEquipeAbertos, listarItensDaEquipe, selecionarItensDaEquipe } from "@/lib/itens-da-equipe";
import { carregarTrabalhoDoInterno, listarSubtarefasAtribuidas } from "@/lib/projetos-tarefas";
import { selecionarMinhas } from "@/lib/minhas-tarefas-selecao";
import { itensAguardando } from "@/lib/painel-interno";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

let projetoA: string;
let projetoB: string;
let tarefaDoExterno: string;
let tarefaDoColega: string;
let tarefaMinha: string;
let tarefaDaPessoa: string;
let tarefaSemResponsavel: string;
let tarefaAlheia: string;
let tarefaConcluida: string;
let tarefaDesativada: string;
let subtarefaDoExterno: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let colega: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let externoDesativado: ContextoUsuario;
let cliente: ContextoUsuario;
let emailDoExterno = "";

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: { clienteId?: string; pessoaEnvolvidaId?: string; ativo?: boolean } = {}) {
  const email = `${nome}@equipe.teste`;
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email, ...extra } });
  return { usuarioId: id, perfil };
}

const responsaveisDe = async (ctx: ContextoUsuario, tarefaId: string) =>
  (await listarItensDaEquipe(ctx)).find((i) => i.tipo === "tarefa" && i.id === tarefaId)?.responsaveis;

const chamarFuncao = (ctx: ContextoUsuario, ids: string[]) => comoUsuario(ctx, (tx) =>
  tx.$queryRaw<Record<string, unknown>[]>`SELECT * FROM responsaveis_da_equipe(${ids}::text[])`);

const semFiltros = { busca: "", clienteId: "", projetoId: "", tipo: "todos", responsavel: undefined, situacao: "todos", mostrarConcluidas: false, soAguardando: false } as const;

async function selecionarEquipe(ctx: ContextoUsuario, filtros: Parameters<typeof selecionarItensDaEquipe>[1] = semFiltros) {
  const [itens, { esperas }] = await Promise.all([listarItensDaEquipe(ctx), carregarTrabalhoDoInterno(ctx)]);
  return selecionarItensDaEquipe(itens, filtros, 7, esperas);
}

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa Equipe", segmento: "Teste", origemContato: "Teste" } });
  const pessoa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Prestador do Cliente" } });
  const pessoaDoExterno = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Carlos Externo (pessoa)" } });
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto A" } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto B" } })).id;
  [admin, interno, colega, internoAlheio, externo, externoDesativado, cliente] = await Promise.all([
    usuario("admin", "ADMIN"),
    usuario("interno", "ADMIN_INTERNO"),
    usuario("colega", "ADMIN_INTERNO"),
    usuario("interno-alheio", "ADMIN_INTERNO"),
    usuario("externo", "ADMIN_EXTERNO", { pessoaEnvolvidaId: pessoaDoExterno.id }),
    usuario("externo-desativado", "ADMIN_EXTERNO", { ativo: false }),
    usuario("cliente", "CLIENTE", { clienteId: empresa.id }),
  ]);
  emailDoExterno = "externo@equipe.teste";
  const criar = async (data: { projetoId: string; nome: string } & Record<string, unknown>) => (await ownerDb.tarefa.create({ data: data as never })).id;
  tarefaDoExterno = await criar({ projetoId: projetoA, nome: "Tarefa do externo", responsavelUsuarioId: externo.usuarioId, prazo: new Date("2027-01-10T00:00:00Z") });
  tarefaDoColega = await criar({ projetoId: projetoA, nome: "Tarefa do colega", responsavelUsuarioId: colega.usuarioId });
  tarefaMinha = await criar({ projetoId: projetoA, nome: "Tarefa minha", responsavelUsuarioId: interno.usuarioId });
  // A pessoa envolvida do externo é a responsável: ele aparece uma vez só, pela conta, e a pessoa sem conta aparece à parte.
  tarefaDaPessoa = await criar({ projetoId: projetoA, nome: "Tarefa da pessoa", responsavelId: pessoa.id });
  tarefaSemResponsavel = await criar({ projetoId: projetoA, nome: "Tarefa sem responsável" });
  tarefaAlheia = await criar({ projetoId: projetoB, nome: "Tarefa do outro projeto", responsavelUsuarioId: colega.usuarioId });
  tarefaConcluida = await criar({ projetoId: projetoA, nome: "Tarefa concluída", responsavelUsuarioId: colega.usuarioId, status: "CONCLUIDO" });
  tarefaDesativada = await criar({ projetoId: projetoA, nome: "Tarefa desativada", responsavelUsuarioId: colega.usuarioId, ativo: false });
  await criar({ projetoId: projetoA, nome: "Tarefa do externo desativado", responsavelUsuarioId: externoDesativado.usuarioId });
  await criar({ projetoId: projetoA, nome: "Tarefa pela pessoa do externo", responsavelId: pessoaDoExterno.id });
  subtarefaDoExterno = (await ownerDb.subtarefa.create({ data: { tarefaId: tarefaMinha, titulo: "Subtarefa do externo", atribuidoAUsuarioId: externo.usuarioId } })).id;
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: colega.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
    { usuarioId: colega.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
  ] });
  // Comprovante do externo esperando conferência, para o "Conferir".
  const pedido = await ownerDb.solicitacaoConclusao.create({
    data: { tarefaId: tarefaDoExterno, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", statusAnterior: "EM_ANDAMENTO" },
  });
  // A contagem de arquivos do envio é do banco (RN-009): o pedido entra em conferência quando o primeiro arquivo chega.
  await ownerDb.arquivoComprovante.create({
    data: { tarefaId: tarefaDoExterno, solicitacaoId: pedido.id, chave: "comprovantes/equipe-teste.pdf", nomeOriginal: "inventario.pdf", tipo: "application/pdf", tamanhoBytes: 2048, enviadoPorId: externo.usuarioId, enviadoPorNome: "externo" },
  });
});

afterAll(async () => {
  await ownerDb.solicitacaoConclusao.deleteMany();
  await limparFixtures();
  await fecharConexoes();
});

describe("aba Da equipe: o que o interno lê dos projetos dele", () => {
  it("traz as tarefas e subtarefas ativas dos projetos atribuídos, de todos os responsáveis, e nada de outro projeto", async () => {
    const itens = await listarItensDaEquipe(interno);
    const ids = itens.map((i) => i.id);
    for (const esperado of [tarefaDoExterno, tarefaDoColega, tarefaMinha, tarefaDaPessoa, tarefaSemResponsavel, subtarefaDoExterno]) expect(ids).toContain(esperado);
    for (const ausente of [tarefaAlheia, tarefaDesativada]) expect(ids).not.toContain(ausente);
    expect(itens.every((i) => i.projeto.id === projetoA)).toBe(true);
    // O interno de outro projeto vê o projeto B (onde o colega também trabalha) e não o A.
    const doAlheio = await listarItensDaEquipe(internoAlheio);
    expect(doAlheio.map((i) => i.id)).toEqual([tarefaAlheia]);
  });

  it("mostra quem é o responsável: 'você', o colega, o externo e a pessoa do cliente sem conta", async () => {
    expect(await responsaveisDe(interno, tarefaMinha)).toEqual([{ valor: `usuario:${interno.usuarioId}`, nome: "interno", externo: false, voce: true }]);
    expect(await responsaveisDe(interno, tarefaDoColega)).toEqual([{ valor: `usuario:${colega.usuarioId}`, nome: "colega", externo: false, voce: false }]);
    expect(await responsaveisDe(interno, tarefaDoExterno)).toEqual([{ valor: `usuario:${externo.usuarioId}`, nome: "externo", externo: true, voce: false }]);
    expect(await responsaveisDe(interno, tarefaDaPessoa)).toEqual([expect.objectContaining({ nome: "Prestador do Cliente", externo: false, voce: false, valor: expect.stringMatching(/^pessoa:/) })]);
    expect(await responsaveisDe(interno, tarefaSemResponsavel)).toEqual([]);
    const sub = (await listarItensDaEquipe(interno)).find((i) => i.id === subtarefaDoExterno);
    expect(sub).toMatchObject({ tipo: "subtarefa", tarefaId: tarefaMinha, tarefaNome: "Tarefa minha" });
    expect(sub?.responsaveis).toEqual([expect.objectContaining({ nome: "externo", externo: true })]);
  });

  it("a conta do externo vinculada a uma pessoa envolvida aparece uma vez só, e responsável desativado não aparece", async () => {
    const itens = await listarItensDaEquipe(interno);
    const daPessoaDoExterno = itens.find((i) => i.titulo === "Tarefa pela pessoa do externo");
    expect(daPessoaDoExterno?.responsaveis).toEqual([expect.objectContaining({ valor: `usuario:${externo.usuarioId}`, externo: true })]);
    expect(itens.find((i) => i.titulo === "Tarefa do externo desativado")?.responsaveis).toEqual([]);
  });

  it("oferece 'Conferir' só no item com comprovante em conferência de um responsável externo", async () => {
    const { visiveis } = await selecionarEquipe(interno);
    const conferiveis = visiveis.filter(({ motivo }) => motivo === "conferir").map(({ item }) => item.id);
    expect(conferiveis).toEqual([tarefaDoExterno]);
    expect(visiveis.find(({ item }) => item.id === tarefaDoExterno)?.item.emConferenciaDesde).toBeInstanceOf(Date);
  });

  it("mantém o pedido de um externo sem arquivo na espera, fora de Para conferir", async () => {
    const pedido = await ownerDb.solicitacaoConclusao.create({ data: {
      subtarefaId: subtarefaDoExterno, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "externo", statusAnterior: "EM_ANDAMENTO",
    } });
    try {
      const trabalho = await carregarTrabalhoDoInterno(interno);
      expect(trabalho.conferencias.map(({ id }) => id)).not.toContain(pedido.id);
      const { visiveis } = await selecionarEquipe(interno, { ...semFiltros, soAguardando: true });
      expect(visiveis.find(({ item }) => item.id === subtarefaDoExterno)).toMatchObject({ motivo: "confirmacao", item: { emConferenciaDesde: null } });
    } finally {
      await ownerDb.solicitacaoConclusao.delete({ where: { id: pedido.id } });
    }
  });

  it("alinha as esperas de cada aba ao escopo da sessão e mantém o prazo do pedido sem arquivo", async () => {
    const [parcial, colegaEmEspera, minhaEmEspera] = await Promise.all([
      usuario("parcial", "ADMIN_INTERNO"),
      ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Análise do órgão", status: "SOB_ANALISE_ORGAO_AMBIENTAL", responsavelUsuarioId: colega.usuarioId } }),
      ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Documento do cliente", status: "AGUARDANDO_DOCUMENTO_CLIENTE", responsavelUsuarioId: interno.usuarioId, prazo: new Date("2000-01-01T00:00:00Z") } }),
    ]);
    const sub = await ownerDb.subtarefa.create({ data: { tarefaId: minhaEmEspera.id, titulo: "Só o interno parcial", atribuidoAUsuarioId: parcial.usuarioId, prazo: new Date("2000-01-01T00:00:00Z") } });
    const pedido = await ownerDb.solicitacaoConclusao.create({ data: { subtarefaId: sub.id, solicitadoPorId: parcial.usuarioId, solicitadoPorNome: "parcial", statusAnterior: "EM_ANDAMENTO" } });
    try {
      const filtros = { ...semFiltros, soAguardando: true };
      const equipe = await selecionarEquipe(interno, filtros);
      expect(equipe.visiveis.map(({ item }) => item.id)).toEqual(expect.arrayContaining([colegaEmEspera.id, minhaEmEspera.id, sub.id, subtarefaDoExterno]));
      expect(equipe.visiveis.find(({ item }) => item.id === sub.id)).toMatchObject({ motivo: "confirmacao", situacao: "atrasado" });
      expect(equipe.visiveis.some(({ item }) => item.id === tarefaDoExterno)).toBe(false);
      expect(equipe.totalAguardando).toBe(equipe.visiveis.length);

      const trabalho = await carregarTrabalhoDoInterno(interno);
      expect(itensAguardando(trabalho.tarefas, new Map(), trabalho.esperas).map((linha) => linha.chave)).toEqual(expect.arrayContaining([`tarefa:${minhaEmEspera.id}`, `subtarefa:${sub.id}`]));
      expect(trabalho.esperas.porItem.has(`tarefa:${colegaEmEspera.id}`)).toBe(false);
      const trabalhoParcial = await carregarTrabalhoDoInterno(parcial);
      const suas = selecionarMinhas(trabalhoParcial.tarefas, await listarSubtarefasAtribuidas(parcial), { ...filtros, tipo: "subtarefas" }, 7, trabalhoParcial.esperas);
      expect(suas.visiveis).toMatchObject([{ item: { tipo: "subtarefa", subtarefa: { id: sub.id } }, motivo: "confirmacao", situacao: "atrasado" }]);
      expect((await selecionarEquipe(internoAlheio, filtros)).visiveis).toEqual([]);
    } finally {
      await ownerDb.solicitacaoConclusao.delete({ where: { id: pedido.id } });
      await ownerDb.subtarefa.delete({ where: { id: sub.id } });
      await ownerDb.tarefa.deleteMany({ where: { id: { in: [colegaEmEspera.id, minhaEmEspera.id] } } });
      await ownerDb.usuario.delete({ where: { id: parcial.usuarioId } });
    }
  });

  it("não entrega campo financeiro, e-mail, telefone nem documento de ninguém", async () => {
    const texto = JSON.stringify(await listarItensDaEquipe(interno));
    for (const proibido of [emailDoExterno, "@equipe.teste", "valorcontratado", "valorprojeto", "parcela", "proposta", "laudo", "telefone", "cpf", "cnpj", "email"]) {
      expect(texto.toLowerCase(), `a resposta não deve conter "${proibido}"`).not.toContain(proibido.toLowerCase());
    }
  });

  it("recusa quem não é colaborador interno", async () => {
    for (const ctx of [admin, externo, cliente]) await expect(listarItensDaEquipe(ctx), ctx.perfil).rejects.toThrow("Visão exclusiva do colaborador interno.");
    for (const ctx of [admin, externo, cliente]) await expect(contarItensDaEquipeAbertos(ctx), ctx.perfil).rejects.toThrow("Visão exclusiva do colaborador interno.");
  });

  it("a contagem da aba é a mesma da seleção sem filtros, sem carregar a lista", async () => {
    for (const ctx of [interno, internoAlheio, colega]) {
      const esperado = (await selecionarEquipe(ctx)).visiveis.length;
      expect(await contarItensDaEquipeAbertos(ctx)).toBe(esperado);
    }
    // A tarefa concluída fica fora da contagem, como na lista sem "Mostrar concluídas".
    expect((await listarItensDaEquipe(interno)).map((i) => i.id)).toContain(tarefaConcluida);
  });

  it("filtra por projeto na consulta, com o mesmo resultado de filtrar a lista inteira", async () => {
    for (const projetoId of [projetoA, projetoB]) {
      const todos = (await listarItensDaEquipe(colega)).filter((i) => i.projeto.id === projetoId);
      expect(await listarItensDaEquipe(colega, { projetoId })).toEqual(todos);
    }
    expect(await listarItensDaEquipe(interno, { projetoId: projetoB })).toEqual([]);
  });

  it("deixa de mostrar o projeto quando o cliente é desativado (RF-039)", async () => {
    const cadastro = await ownerDb.projeto.findUniqueOrThrow({ where: { id: projetoA }, select: { clienteId: true } });
    await ownerDb.cliente.update({ where: { id: cadastro.clienteId }, data: { ativo: false } });
    try {
      expect(await listarItensDaEquipe(interno)).toEqual([]);
    } finally {
      await ownerDb.cliente.update({ where: { id: cadastro.clienteId }, data: { ativo: true } });
    }
  });
});

describe("função responsaveis_da_equipe pela role restrita", () => {
  const todas = () => [tarefaDoExterno, tarefaDoColega, tarefaMinha, tarefaDaPessoa, tarefaAlheia, tarefaConcluida];

  it("devolve só nome, tipo e vínculo, e só dos projetos em que o interno está atribuído", async () => {
    const linhas = await chamarFuncao(interno, todas());
    expect(linhas.length).toBeGreaterThan(0);
    for (const linha of linhas) expect(Object.keys(linha).sort()).toEqual(["externo", "item_id", "nome", "pessoa_envolvida_id", "tipo", "usuario_id"]);
    expect(linhas.map((l) => l.item_id)).not.toContain(tarefaAlheia);
    // A tarefa do projeto B, onde o interno não está, não revela o colega nem a si mesma.
    expect(await chamarFuncao(interno, [tarefaAlheia])).toEqual([]);
  });

  it("não devolve nada ao interno de outro projeto, ao externo, ao cliente e a quem pede ids de outro escopo", async () => {
    expect((await chamarFuncao(internoAlheio, [tarefaDoExterno, tarefaDoColega, tarefaMinha])).length).toBe(0);
    for (const ctx of [externo, cliente]) expect(await chamarFuncao(ctx, todas()), ctx.perfil).toEqual([]);
    expect(await chamarFuncao(interno, ["id-que-nao-existe"])).toEqual([]);
    expect(await chamarFuncao(interno, [])).toEqual([]);
  });

  it("a administração enxerga qualquer projeto", async () => {
    const linhas = await chamarFuncao(admin, [tarefaAlheia]);
    expect(linhas.map((l) => l.nome)).toEqual(["colega"]);
  });
});
