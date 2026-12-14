/**
 * Fase 5.3 — etapas e atualizações do projeto no portal do cliente, e a marcação "Visível ao cliente".
 * O cliente lê só pelas funções do banco, só do próprio projeto ativo de cliente ativo, e só as fontes
 * permitidas. A marcação é da administração e do interno, em projeto ou tarefa, recusada no servidor e no banco.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { definirAtivo } from "@/lib/desativacao";
import { criarComentario, retirarComentarioDoPortal } from "@/lib/comentarios";
import { buscarProjetoPortal, carregarPainelPortal } from "@/lib/portal-cliente";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const dadosCliente = { segmento: "Teste", origemContato: "Teste" };
const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

let admin: ContextoUsuario;
let interno: ContextoUsuario;
let externo: ContextoUsuario;
let clienteA: ContextoUsuario;
let clienteB: ContextoUsuario;
let empresaA: string;
let projetoA: string;
let projetoB: string;
const t: Record<string, string> = {};
let subtarefa: string;
let comentarioAdmin: string;

async function etapasComo(ctx: ContextoUsuario, projetoId: string) {
  return comoUsuario(ctx, (tx) => tx.$queryRaw<Array<{ nome: string }>>`SELECT nome FROM etapas_portal(${projetoId})`);
}
async function atualizacoesComo(ctx: ContextoUsuario, projetoId: string) {
  return comoUsuario(ctx, (tx) => tx.$queryRaw<Array<{ tipo: string; titulo: string | null; autor: string | null; texto: string | null }>>`SELECT * FROM atualizacoes_portal(${projetoId}, 50)`);
}

beforeAll(async () => {
  await limparFixtures();
  empresaA = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa das etapas A" } })).id;
  const empresaB = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa das etapas B" } })).id;
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresaA, nome: "Licença de operação" } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresaB, nome: "Projeto de B" } })).id;
  const pessoaDaEmpresa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresaA, nome: "Carlos da Empresa" } });

  const criar = async (perfil: ContextoUsuario["perfil"], nome: string, extra: { clienteId?: string; pessoaEnvolvidaId?: string } = {}) => {
    const usuario = await ownerDb.usuario.create({ data: { nome, email: `${nome.toLowerCase().replace(/\W+/g, "-")}@etapas.teste.local`, perfil, ...extra } });
    return { usuarioId: usuario.id, perfil };
  };
  admin = await criar("ADMIN", "Talita");
  interno = await criar("ADMIN_INTERNO", "André Interno");
  clienteA = await criar("CLIENTE", "Cliente A", { clienteId: empresaA });
  clienteB = await criar("CLIENTE", "Cliente B", { clienteId: empresaB });

  const tarefa = (nome: string, prazo: Date | null, extra: object = {}) =>
    ownerDb.tarefa.create({ data: { projetoId: projetoA, nome, prazo, ...extra } }).then((criada) => (t[nome] = criada.id));
  await tarefa("Levantamento", dia("2026-01-10"));
  await tarefa("Relatório", dia("2026-02-10"), { status: "AGUARDANDO_DOCUMENTO_CLIENTE" });
  await tarefa("Protocolo", null);
  await tarefa("Análise do órgão", dia("2026-03-10"), { status: "SOB_ANALISE_ORGAO_AMBIENTAL" });
  await tarefa("Coleta pela empresa", dia("2026-02-20"), { status: "EM_ANDAMENTO", responsavelId: pessoaDaEmpresa.id });
  await tarefa("Cancelada", dia("2026-01-01"), { status: "CANCELADO" });
  await tarefa("Desativada", dia("2026-01-02"), { ativo: false });
  externo = await criar("ADMIN_EXTERNO", "Externo");
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: t["Relatório"] },
  ] });
  subtarefa = (await ownerDb.subtarefa.create({ data: { tarefaId: t["Relatório"], titulo: "Sub" } })).id;

  // Eventos: conclusão pelo histórico automático, status do projeto, prazo (não entra), documento novo.
  await ownerDb.tarefa.update({ where: { id: t["Levantamento"] }, data: { status: "CONCLUIDO" } });
  await ownerDb.projeto.update({ where: { id: projetoA }, data: { status: "EM_ANDAMENTO" } });
  await ownerDb.tarefa.update({ where: { id: t["Relatório"] }, data: { prazo: dia("2026-02-11") } });
  await ownerDb.documento.create({ data: { classificacao: "OPERACIONAL", clienteId: empresaA, projetoId: projetoA, nome: "Licença anterior", link: "https://drive.google.com/file/d/1Doc/view" } });

  comentarioAdmin = (await criarComentario(admin, { projetoId: projetoA }, "Protocolamos o pedido.", "https://exemplo.com/interno", null, [], true)).id;
  await criarComentario(interno, { tarefaId: t["Relatório"] }, "Aguardamos os laudos de efluentes.", null, null, [], true);
  await criarComentario(admin, { projetoId: projetoA }, "Nota interna: cobrar o cliente.");
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("etapas", () => {
  it("o cliente vê as tarefas ativas e não canceladas, por prazo e sem prazo ao final", async () => {
    expect((await etapasComo(clienteA, projetoA)).map((e) => e.nome))
      .toEqual(["Levantamento", "Relatório", "Coleta pela empresa", "Análise do órgão", "Protocolo"]);
  });

  it("a trilha do detalhe tem etapa atual, selo, responsável da empresa e data de conclusão", async () => {
    const projeto = await buscarProjetoPortal(clienteA, projetoA);
    const { trilha } = projeto!;
    expect(trilha).toMatchObject({ modo: "trilha", total: 5, concluidas: 1 });
    expect(trilha.atual).toMatchObject({ nome: "Relatório", selo: "EMPRESA", situacao: "Com a sua empresa" });
    expect(trilha.etapas[0].concluidaEm).toBeInstanceOf(Date);
    expect(trilha.etapas.find((e) => e.nome === "Coleta pela empresa"))
      .toMatchObject({ responsavelExterno: true, responsavelNome: "Carlos da Empresa", selo: "EMPRESA" });
    expect(trilha.etapas.find((e) => e.nome === "Análise do órgão")).toMatchObject({ selo: "ORGAO", situacao: "No órgão" });
    expect(trilha.etapas.find((e) => e.nome === "Protocolo")).toMatchObject({ selo: "MULTIPLUS", situacao: "A seguir" });
  });

  it("cliente de outra empresa, administração e interno não leem pela função do portal", async () => {
    expect(await etapasComo(clienteB, projetoA)).toEqual([]);
    expect(await etapasComo(admin, projetoA)).toEqual([]);
    expect(await etapasComo(interno, projetoA)).toEqual([]);
    expect(await etapasComo(clienteA, projetoB)).toEqual([]);
  });
});

describe("atualizações", () => {
  it("só conclusão de etapa, status do projeto, documento e comentário marcado, do mais novo ao mais antigo", async () => {
    const linhas = await atualizacoesComo(clienteA, projetoA);
    expect(linhas.map((l) => l.tipo).sort()).toEqual(["COMENTARIO", "COMENTARIO", "DOCUMENTO", "ETAPA", "PROJETO"]);
    expect(linhas[0]).toMatchObject({ tipo: "COMENTARIO", texto: "Aguardamos os laudos de efluentes.", autor: "André Interno" });
    const textos = JSON.stringify(linhas);
    expect(textos).not.toContain("Nota interna");
    expect(textos).not.toContain("exemplo.com");
    expect(textos).not.toContain("2026-02-11");
  });

  it("o detalhe e o Painel descrevem as atualizações em texto para o cliente", async () => {
    const projeto = await buscarProjetoPortal(clienteA, projetoA);
    expect(projeto!.atualizacoes.map((a) => a.titulo)).toEqual(expect.arrayContaining([
      "Etapa concluída: Levantamento", "Projeto em andamento", "Novo documento: Licença anterior", "Talita", "André Interno",
    ]));
    const { projetos } = await carregarPainelPortal(clienteA);
    expect(projetos[0].ultimaNoticia).toMatchObject({ tipo: "COMENTARIO", titulo: "André Interno" });
    expect(projetos[0].trilha.atual?.nome).toBe("Relatório");
  });

  it("cliente de outra empresa não lê; o comentário não abre a leitura da tabela ao cliente", async () => {
    expect(await atualizacoesComo(clienteB, projetoA)).toEqual([]);
    expect(await comoUsuario(clienteA, (tx) => tx.comentario.count())).toBe(0);
    expect(await comoUsuario(clienteA, (tx) => tx.historicoItem.count())).toBe(0);
  });

  it("projeto desativado ou cliente desativado: nada é devolvido", async () => {
    await definirAtivo(admin, "projeto", projetoA, false);
    try {
      expect(await etapasComo(clienteA, projetoA)).toEqual([]);
      expect(await atualizacoesComo(clienteA, projetoA)).toEqual([]);
    } finally {
      await definirAtivo(admin, "projeto", projetoA, true);
    }
    await definirAtivo(admin, "cliente", empresaA, false);
    try {
      expect(await etapasComo(clienteA, projetoA)).toEqual([]);
      expect(await atualizacoesComo(clienteA, projetoA)).toEqual([]);
    } finally {
      await definirAtivo(admin, "cliente", empresaA, true);
    }
    expect(await etapasComo(clienteA, projetoA)).toHaveLength(5);
  });
});

describe("funções em lote do portal", () => {
  const semProjeto = (linhas: object[]) =>
    linhas.map((linha) => Object.fromEntries(Object.entries(linha).filter(([chave]) => chave !== "projeto_id")));

  it("devolvem, por projeto e por tarefa, o mesmo que as funções escalares, com o limite por projeto", async () => {
    const projetos = [projetoA, projetoB];
    const tarefas = Object.values(t);
    for (const ctx of [clienteA, clienteB, admin, interno]) {
      await comoUsuario(ctx, async (tx) => {
        const ultimas = await tx.$queryRaw<Array<{ projeto_id: string; em: Date | null }>>`SELECT * FROM ultimas_atualizacoes_portal(${projetos}::text[])`;
        const etapas = await tx.$queryRaw<Array<{ projeto_id: string }>>`SELECT * FROM etapas_portal_lote(${projetos}::text[])`;
        const atualizacoes = await tx.$queryRaw<Array<{ projeto_id: string }>>`SELECT * FROM atualizacoes_portal_lote(${projetos}::text[], 3)`;
        for (const projeto of projetos) {
          const [{ em }] = await tx.$queryRaw<Array<{ em: Date | null }>>`SELECT ultima_atualizacao_portal(${projeto}) AS em`;
          expect(ultimas.find((linha) => linha.projeto_id === projeto)?.em ?? null).toEqual(em);
          expect(semProjeto(etapas.filter((linha) => linha.projeto_id === projeto)))
            .toEqual(await tx.$queryRaw`SELECT * FROM etapas_portal(${projeto})`);
          expect(semProjeto(atualizacoes.filter((linha) => linha.projeto_id === projeto)))
            .toEqual(await tx.$queryRaw`SELECT * FROM atualizacoes_portal(${projeto}, 3)`);
        }
        const contagens = await tx.$queryRaw<Array<{ tarefa_id: string; total: number; concluidas: number }>>`SELECT * FROM contar_subtarefas_portal_lote(${tarefas}::text[])`;
        const nomes = await tx.$queryRaw<Array<{ tarefa_id: string; nome: string | null }>>`SELECT * FROM responsaveis_nome_portal(${tarefas}::text[])`;
        for (const tarefa of tarefas) {
          const [escalar] = await tx.$queryRaw<Array<{ total: number; concluidas: number }>>`SELECT * FROM contar_subtarefas_portal(${tarefa})`;
          const contagem = contagens.find((linha) => linha.tarefa_id === tarefa);
          expect({ total: contagem?.total ?? 0, concluidas: contagem?.concluidas ?? 0 }).toEqual(escalar);
          const [{ nome }] = await tx.$queryRaw<Array<{ nome: string | null }>>`SELECT responsavel_nome_portal(${tarefa}) AS nome`;
          expect(nomes.find((linha) => linha.tarefa_id === tarefa)?.nome ?? null).toEqual(nome);
        }
        if (ctx === clienteA) {
          expect(etapas.length).toBe(5);
          expect(atualizacoes.length).toBe(3);
          expect(contagens.find((linha) => linha.tarefa_id === t["Relatório"])).toMatchObject({ total: 1, concluidas: 0 });
          expect(nomes.find((linha) => linha.tarefa_id === t["Coleta pela empresa"])?.nome).toBe("Carlos da Empresa");
        } else {
          expect([...etapas, ...atualizacoes, ...contagens, ...nomes]).toEqual([]);
        }
      });
    }
  });
});

describe("marcação \"Visível ao cliente\"", () => {
  it("o externo não marca: recusado na aplicação e no banco", async () => {
    await expect(criarComentario(externo, { tarefaId: t["Relatório"] }, "Enviei", null, null, [], true))
      .rejects.toThrow("Só a administração e a equipe interna marcam");
    await expect(comoUsuario(externo, (tx) => tx.comentario.create({
      data: { tarefaId: t["Relatório"], texto: "Enviei", autorId: externo.usuarioId, visivelCliente: true },
    }))).rejects.toThrow(/visível ao cliente/);
  });

  it("comentário de subtarefa não fica visível, nem para a administração", async () => {
    await expect(criarComentario(admin, { subtarefaId: subtarefa }, "Na subtarefa", null, null, [], true))
      .rejects.toThrow("Só a administração e a equipe interna marcam");
    await expect(comoUsuario(admin, (tx) => tx.comentario.create({
      data: { subtarefaId: subtarefa, texto: "Na subtarefa", autorId: admin.usuarioId, visivelCliente: true },
    }))).rejects.toThrow(/subtarefa não pode ficar visível/);
  });

  it("só a administração retira do portal; o comentário continua existindo e não volta a ser marcado", async () => {
    await expect(retirarComentarioDoPortal(interno, comentarioAdmin)).rejects.toThrow("Ação restrita ao Administrador.");
    await expect(comoUsuario(interno, (tx) => tx.$queryRaw`SELECT retirar_comentario_do_portal(${comentarioAdmin})`))
      .rejects.toThrow(/restrita ao Administrador/);
    expect(await retirarComentarioDoPortal(admin, comentarioAdmin)).toBe(true);
    expect(await retirarComentarioDoPortal(admin, comentarioAdmin)).toBe(false);
    expect(await ownerDb.comentario.findUniqueOrThrow({ where: { id: comentarioAdmin } })).toMatchObject({ visivelCliente: false, texto: "Protocolamos o pedido." });
    expect(JSON.stringify(await atualizacoesComo(clienteA, projetoA))).not.toContain("Protocolamos");
    await expect(ownerDb.comentario.update({ where: { id: comentarioAdmin }, data: { visivelCliente: true } }))
      .rejects.toThrow(/só é feita ao publicar/);
  });
});
