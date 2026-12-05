/**
 * Fase 5.3b-1 — Painel completo do cliente. O cliente lê obrigações e consultores só pelas funções do portal, só da
 * própria empresa e unidade, sem projetos "A iniciar", sem desativados e sem colunas além das permitidas (descrição da
 * subtarefa e contato das pessoas da empresa não saem). O relatório leva as mesmas contas, e o aviso de comentário só
 * chega ao cliente quando o comentário foi marcado "Visível ao cliente" (decisão 8a).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { definirAtivo } from "@/lib/desativacao";
import { cadastrarUnidadeCliente } from "@/lib/unidades-cliente";
import { carregarPainelPortal, carregarProjetosPortal } from "@/lib/portal-cliente";
import { montarRelatorioCliente } from "@/lib/relatorio-cliente";
import { gerarRelatorioClientePdf } from "@/lib/relatorio-cliente-pdf";
import { criarComentario, destinatariosDoAvisoDeComentario, listarUsuariosMencionaveis } from "@/lib/comentarios";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { rotuloDaPendencia, textosDaSituacao } from "@/lib/painel-cliente-regras";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const dadosCliente = { segmento: "Teste", origemContato: "Teste" };
// Os prazos partem do dia de hoje em Brasília, como o Painel conta os dias: entre 21h e meia-noite o UTC já está no
// dia seguinte.
const daqui = (dias: number) => new Date(dataDeHojeEmSaoPaulo() + dias * 86_400_000);

let admin: ContextoUsuario;
let interno: ContextoUsuario;
let clienteA: ContextoUsuario;
let clienteB: ContextoUsuario;
let clienteC: ContextoUsuario;
let empresaA: string;
let tatui: string;
let unidadeB: string;
let licenca: string;
let aIniciar: string;
let projetoTatui: string;
let tarefaColeta: string;
let subtarefaFoto: string;
let contatoGeralOriginal: { contatoGeralNome: string | null; contatoGeralEmail: string | null; contatoGeralTelefone: string | null };

async function obrigacoesComo(ctx: ContextoUsuario, unidade: string | null = null) {
  return comoUsuario(ctx, (tx) => tx.$queryRaw<Array<Record<string, unknown>>>`SELECT * FROM obrigacoes_portal(${unidade}::text)`);
}
async function consultoresComo(ctx: ContextoUsuario, unidade: string | null = null) {
  return comoUsuario(ctx, (tx) => tx.$queryRaw<Array<{ geral: boolean; nome: string; cargo: string | null; email: string | null; telefone: string | null; projeto_ids: string[] }>>`SELECT * FROM consultores_portal(${unidade}::text)`);
}

beforeAll(async () => {
  await limparFixtures();
  const configuracao = await ownerDb.configuracaoInstrucao.findUniqueOrThrow({ where: { id: 1 } });
  contatoGeralOriginal = { contatoGeralNome: configuracao.contatoGeralNome, contatoGeralEmail: configuracao.contatoGeralEmail, contatoGeralTelefone: configuracao.contatoGeralTelefone };

  empresaA = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Indústria Alfa", cnpj: "13MULTI5000448" } })).id;
  const empresaB = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa Beta", cnpj: "13MULTI5000529" } })).id;
  const empresaC = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa Gama" } })).id;
  const principalA = `principal-${empresaA}`;
  unidadeB = `principal-${empresaB}`;

  const criar = async (perfil: ContextoUsuario["perfil"], nome: string, extra: Record<string, unknown> = {}) => {
    const usuario = await ownerDb.usuario.create({ data: { nome, email: `${nome.toLowerCase().replace(/\W+/g, "-")}@painel.teste.local`, perfil, ...extra } });
    return { usuarioId: usuario.id, perfil };
  };
  admin = await criar("ADMIN", "Admin Painel");
  interno = await criar("ADMIN_INTERNO", "André Vieira", { cargo: "Engenheiro ambiental", telefone: "(15) 99999-0000" });
  const internoSemTelefone = await criar("ADMIN_INTERNO", "Beatriz Lima");
  const internoAlheio = await criar("ADMIN_INTERNO", "Interno da Beta");
  clienteA = await criar("CLIENTE", "Marcos Lima", { clienteId: empresaA });
  clienteB = await criar("CLIENTE", "Cliente Beta", { clienteId: empresaB });
  clienteC = await criar("CLIENTE", "Cliente Gama", { clienteId: empresaC });
  tatui = (await cadastrarUnidadeCliente(admin, empresaA, { nome: "Tatuí", cnpj: "12.abc.345/01de-35" })).id;

  const carlos = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresaA, nome: "Carlos Souza", cargo: "Manutenção", telefone: "SEGREDO-TELEFONE", email: "segredo@empresa.teste" } });
  const ana = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresaA, nome: "Ana Ribeiro", cargo: "Recursos humanos" } });
  const externoAna = await criar("ADMIN_EXTERNO", "Ana Ribeiro Acesso", { pessoaEnvolvidaId: ana.id });

  licenca = (await ownerDb.projeto.create({ data: { clienteId: empresaA, unidadeId: principalA, nome: "Renovação da licença", status: "EM_ANDAMENTO" } })).id;
  aIniciar = (await ownerDb.projeto.create({ data: { clienteId: empresaA, unidadeId: principalA, nome: "Projeto a iniciar" } })).id;
  projetoTatui = (await ownerDb.projeto.create({ data: { clienteId: empresaA, unidadeId: tatui, nome: "Treinamento de resíduos", status: "EM_ANDAMENTO" } })).id;
  const projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresaB, unidadeId: unidadeB, nome: "Projeto da Beta", status: "EM_ANDAMENTO" } })).id;
  await ownerDb.projeto.create({ data: { clienteId: empresaC, nome: "Projeto da Gama", status: "EM_ANDAMENTO" } });

  const tarefa = (projetoId: string, nome: string, extra: Record<string, unknown> = {}) =>
    ownerDb.tarefa.create({ data: { projetoId, nome, ...extra } }).then((criada) => criada.id);
  await tarefa(licenca, "Laudos de efluentes", { status: "AGUARDANDO_DOCUMENTO_CLIENTE", prazo: daqui(-12) });
  await tarefa(licenca, "Relatório de automonitoramento", { status: "EM_ANDAMENTO", prazo: daqui(-2) });
  await tarefa(licenca, "Análise do órgão", { status: "SOB_ANALISE_ORGAO_AMBIENTAL", prazo: daqui(-5) });
  // Fase 5.3c: o protocolado vencido está no órgão e não conta como atraso para o cliente.
  await tarefa(licenca, "Licença protocolada", { status: "PROTOCOLADO", prazo: daqui(-8) });
  tarefaColeta = await tarefa(licenca, "Coleta de registros", { status: "EM_ANDAMENTO", prazo: daqui(3), responsavelId: carlos.id });
  const enviada = await tarefa(licenca, "Inventário enviado", { status: "EM_ANDAMENTO", prazo: daqui(-10), responsavelId: carlos.id });
  await tarefa(licenca, "Levantamento concluído", { status: "CONCLUIDO", prazo: daqui(-40) });
  await tarefa(licenca, "Tarefa desativada", { prazo: daqui(-1), ativo: false });
  await tarefa(licenca, "Tarefa cancelada", { status: "CANCELADO", prazo: daqui(-1) });
  await tarefa(aIniciar, "Vencida de projeto a iniciar", { prazo: daqui(-30) });
  await tarefa(projetoTatui, "Lista de presença", { prazo: daqui(6), responsavelUsuarioId: externoAna.usuarioId });
  await tarefa(projetoB, "Tarefa da Beta", { prazo: daqui(-1) });
  subtarefaFoto = (await ownerDb.subtarefa.create({ data: {
    tarefaId: tarefaColeta, titulo: "Foto do armazenamento", descricao: "SEGREDO-DESCRICAO", prazo: daqui(-4), atribuidoAId: carlos.id,
  } })).id;
  await ownerDb.subtarefa.create({ data: { tarefaId: tarefaColeta, titulo: "Subtarefa concluída", status: "CONCLUIDO" } });
  // Pedido pendente sem arquivo: aparece nas colunas, mas não pausa o prazo (regra das outras telas).
  await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: enviada, solicitadoPorNome: "Carlos Souza", statusAnterior: "EM_ANDAMENTO" } });

  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: licenca },
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoTatui },
    { usuarioId: internoSemTelefone.usuarioId, entidadeTipo: "PROJETO", entidadeId: aIniciar },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
  ] });
});

afterAll(async () => {
  await ownerDb.configuracaoInstrucao.update({ where: { id: 1 }, data: contatoGeralOriginal });
  await limparFixtures();
  await fecharConexoes();
});

describe("obrigacoes_portal", () => {
  it("todas as unidades: tarefas e subtarefas abertas dos projetos em andamento, sem a iniciar, fechadas, desativadas ou alheias", async () => {
    const linhas = await obrigacoesComo(clienteA);
    expect(linhas.map((l) => l.nome).sort()).toEqual([
      "Análise do órgão", "Coleta de registros", "Foto do armazenamento", "Inventário enviado", "Laudos de efluentes",
      "Licença protocolada", "Lista de presença", "Relatório de automonitoramento",
    ]);
    // Só as colunas permitidas: nada de descrição da subtarefa nem contato da pessoa da empresa.
    expect(Object.keys(linhas[0]).sort()).toEqual([
      "id", "nome", "pedido_pendente_arquivos", "pedido_pendente_em", "prazo", "projeto_id", "projeto_nome",
      "responsavel_cargo", "responsavel_empresa", "responsavel_nome", "status", "tipo", "unidade_nome",
    ]);
    const texto = JSON.stringify(linhas);
    for (const segredo of ["SEGREDO-DESCRICAO", "SEGREDO-TELEFONE", "segredo@empresa.teste", "Beta"]) expect(texto).not.toContain(segredo);
    const foto = linhas.find((l) => l.nome === "Foto do armazenamento");
    expect(foto).toMatchObject({ tipo: "SUBTAREFA", responsavel_empresa: true, responsavel_nome: "Carlos Souza", responsavel_cargo: "Manutenção" });
    // O interno da Múltiplus não é "da empresa": nome e cargo não saem.
    expect(linhas.find((l) => l.nome === "Relatório de automonitoramento")).toMatchObject({ responsavel_empresa: false, responsavel_nome: null });
    expect(linhas.find((l) => l.nome === "Lista de presença")).toMatchObject({ responsavel_empresa: true, responsavel_nome: "Ana Ribeiro", unidade_nome: "Tatuí" });
    expect(linhas.find((l) => l.nome === "Inventário enviado")?.pedido_pendente_em).toBeInstanceOf(Date);
  });

  it("unidade escolhida filtra; unidade de outra empresa ou inventada não devolve nada", async () => {
    expect((await obrigacoesComo(clienteA, tatui)).map((l) => l.nome)).toEqual(["Lista de presença"]);
    expect(await obrigacoesComo(clienteA, unidadeB)).toEqual([]);
    expect(await obrigacoesComo(clienteA, "inventada")).toEqual([]);
    expect((await obrigacoesComo(clienteB)).map((l) => l.nome)).toEqual(["Tarefa da Beta"]);
  });

  it("outros perfis não leem pela função", async () => {
    for (const ctx of [admin, interno]) {
      expect(await obrigacoesComo(ctx), ctx.perfil).toEqual([]);
      expect(await consultoresComo(ctx), ctx.perfil).toEqual([]);
    }
  });

  it("projeto desativado some; cliente desativado não tem nada", async () => {
    await definirAtivo(admin, "projeto", licenca, false);
    try {
      expect((await obrigacoesComo(clienteA)).map((l) => l.nome)).toEqual(["Lista de presença"]);
    } finally {
      await definirAtivo(admin, "projeto", licenca, true);
    }
    await definirAtivo(admin, "cliente", empresaA, false);
    try {
      expect(await obrigacoesComo(clienteA)).toEqual([]);
      expect(await consultoresComo(clienteA)).toEqual([]);
    } finally {
      await definirAtivo(admin, "cliente", empresaA, true);
    }
  });
});

describe("consultores_portal", () => {
  it("internos atribuídos aos projetos da empresa e da unidade, cada um uma vez, com os projetos", async () => {
    const todos = await consultoresComo(clienteA);
    expect(todos.map((c) => [c.nome, c.cargo, c.telefone, c.projeto_ids.length, c.geral])).toEqual([
      ["André Vieira", "Engenheiro ambiental", "(15) 99999-0000", 2, false],
      ["Beatriz Lima", null, null, 1, false],
    ]);
    expect((await consultoresComo(clienteA, tatui)).map((c) => [c.nome, c.projeto_ids])).toEqual([["André Vieira", [projetoTatui]]]);
    expect((await consultoresComo(clienteB)).map((c) => c.nome)).toEqual(["Interno da Beta"]);
  });

  it("sem nenhum interno, o contato geral da Múltiplus; sem contato geral, nada", async () => {
    await ownerDb.configuracaoInstrucao.update({ where: { id: 1 }, data: { contatoGeralNome: null } });
    expect(await consultoresComo(clienteC)).toEqual([]);
    await ownerDb.configuracaoInstrucao.update({ where: { id: 1 }, data: { contatoGeralNome: "Múltiplus Ambiental", contatoGeralEmail: "contato@multiplus.teste", contatoGeralTelefone: "(15) 3333-0000" } });
    expect(await consultoresComo(clienteC)).toEqual([
      { geral: true, nome: "Múltiplus Ambiental", cargo: null, email: "contato@multiplus.teste", telefone: "(15) 3333-0000", projeto_ids: [] },
    ]);
    // Quem tem consultor não recebe o contato geral.
    expect((await consultoresComo(clienteA)).some((c) => c.geral)).toBe(false);
  });
});

describe("Painel e relatório", () => {
  it("o Painel monta situação geral, precisa de vocês, consultores e o responsável de cada projeto", async () => {
    const painel = await carregarPainelPortal(clienteA);
    const blocos = painel.blocos!;
    expect(blocos.situacao).toEqual({ total: 8, emDia: 4, atrasadas: 4, percentual: 50, atrasadasComEmpresa: 3, atrasadasComMultiplus: 1, emAnaliseOrgao: 2 });
    expect(blocos.pendencias.map((p) => [p.nome, p.responsavel, p.cargo, rotuloDaPendencia(p.situacao)])).toEqual([
      ["Laudos de efluentes", "Diretoria", null, "Atrasado 12 dias"],
      ["Inventário enviado", "Carlos Souza", "Manutenção", "Atrasado 10 dias"],
      ["Foto do armazenamento", "Carlos Souza", "Manutenção", "Atrasado 4 dias"],
      ["Coleta de registros", "Carlos Souza", "Manutenção", "Em 3 dias"],
      ["Lista de presença", "Ana Ribeiro", "Recursos humanos", "Em 6 dias"],
    ]);
    expect(blocos.responsaveis.get(licenca)).toEqual(["André Vieira"]);
    expect(blocos.responsaveis.get(aIniciar)).toEqual(["Beatriz Lima"]);
    expect(blocos.proximos.map((l) => l.item)).toEqual(expect.arrayContaining(["Coleta de registros", "Lista de presença"]));
    expect(blocos.proximos.some((l) => l.vencido)).toBe(false);

    const daUnidade = (await carregarPainelPortal(clienteA, tatui)).blocos!;
    expect(daUnidade.situacao).toMatchObject({ total: 1, atrasadas: 0 });
    expect(daUnidade.consultores.map((c) => c.nome)).toEqual(["André Vieira"]);
    expect((await carregarPainelPortal(clienteA, unidadeB)).blocos).toBeNull();
  });

  it("a página Projetos (5.3b-2) traz os projetos da empresa, da unidade escolhida, com o responsável de cada um", async () => {
    const todos = await carregarProjetosPortal(clienteA);
    expect(todos.projetos.map((p) => p.nome).sort()).toEqual(["Projeto a iniciar", "Renovação da licença", "Treinamento de resíduos"]);
    expect(todos.responsaveis.get(licenca)).toEqual(["André Vieira"]);
    expect(todos.responsaveis.get(aIniciar)).toEqual(["Beatriz Lima"]);
    expect(todos.projetos.find((p) => p.id === licenca)?.trilha.modo).toBeDefined();

    const daUnidade = await carregarProjetosPortal(clienteA, tatui);
    expect(daUnidade.projetos.map((p) => p.id)).toEqual([projetoTatui]);
    expect([...daUnidade.responsaveis.keys()]).toEqual([projetoTatui]);

    const alheia = await carregarProjetosPortal(clienteA, unidadeB);
    expect(alheia).toMatchObject({ projetos: [], unidadeIndisponivel: true });
    expect(alheia.responsaveis.size).toBe(0);
    // O cliente de outra empresa só vê os próprios projetos; outros perfis não usam a página.
    expect((await carregarProjetosPortal(clienteB)).projetos.map((p) => p.nome)).toEqual(["Projeto da Beta"]);
    await expect(carregarProjetosPortal(interno)).rejects.toThrow("Visão exclusiva do cliente.");
  });

  it("o relatório com as 5 seções traz as mesmas contas na prévia e no PDF", async () => {
    const montagem = await montarRelatorioCliente(clienteA, { periodo: "mes-atual", secoes: ["situacao", "projetos", "pendencias", "entregas", "vencimentos"] });
    if (montagem.situacao !== "ok") throw new Error(montagem.situacao);
    const { relatorio } = montagem;
    expect(relatorio.situacao).toMatchObject({ total: 8, atrasadas: 4, emAnaliseOrgao: 2 });
    expect(relatorio.pendencias.map((p) => p.nome)).toEqual(["Laudos de efluentes", "Inventário enviado", "Foto do armazenamento", "Coleta de registros", "Lista de presença"]);
    const { textos } = await gerarRelatorioClientePdf(relatorio);
    const titulo = textosDaSituacao(relatorio.situacao!).titulo;
    expect(textos).toEqual(expect.arrayContaining(["1. Situação geral", "3. Pendências da empresa", `${titulo} (50%)`, "Foto do armazenamento", "Atrasado 12 dias"]));
    expect(textos.some((texto) => texto.startsWith("Carlos Souza · Manutenção"))).toBe(true);
    expect(textos.join(" ")).not.toContain("SEGREDO");

    const semAsNovas = await montarRelatorioCliente(clienteA, { periodo: "mes-atual", secoes: ["projetos"] });
    expect(semAsNovas.situacao === "ok" && semAsNovas.relatorio).toMatchObject({ situacao: null, pendencias: [] });
  });
});

describe("aviso de comentário ao cliente (decisão 8a)", () => {
  it("o cliente não é mencionável e só recebe o aviso do comentário marcado, com o link do portal", async () => {
    expect((await listarUsuariosMencionaveis(admin, { projetoId: licenca })).map((u) => u.perfil)).not.toContain("CLIENTE");

    const interno1 = await criarComentario(admin, { projetoId: licenca }, "Nota interna.");
    expect((await destinatariosDoAvisoDeComentario(admin, { projetoId: licenca }, interno1)).usuarioIds).not.toContain(clienteA.usuarioId);

    const publico = await criarComentario(interno, { tarefaId: tarefaColeta }, "Recebemos os registros.", null, null, [], true);
    const aviso = await destinatariosDoAvisoDeComentario(interno, { tarefaId: tarefaColeta }, publico);
    expect(aviso.usuarioIds).toContain(clienteA.usuarioId);
    expect(aviso.usuarioIds).not.toContain(clienteB.usuarioId);
    expect(aviso.urlCliente).toBe(`/portal/${licenca}`);

    const naSubtarefa = await criarComentario(admin, { subtarefaId: subtarefaFoto }, "Foto conferida.");
    expect((await destinatariosDoAvisoDeComentario(admin, { subtarefaId: subtarefaFoto }, naSubtarefa)).usuarioIds).not.toContain(clienteA.usuarioId);
  });
});
