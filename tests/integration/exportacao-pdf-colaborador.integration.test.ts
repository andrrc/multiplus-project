import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/exportacao-pdf/[listagem]/route";
import { gerarExportacaoColaboradorPdf } from "@/lib/exportacao-pdf-colaborador";
import { gerarBufferPdf } from "@/lib/exportacao-pdf-tarefas";
import { obterContexto } from "@/server/auth/contexto";
import { ownerDb, limparFixtures, fecharConexoes, type ContextoUsuario } from "./setup/helpers";

vi.mock("@/server/auth/contexto", () => ({ obterContexto: vi.fn() }));
// O desenho do PDF é o de sempre; aqui só se captura o que vai para ele, para conferir o conteúdo sem decodificar o arquivo.
vi.mock("@/lib/exportacao-pdf-tarefas", async (importarOriginal) => {
  const original = await importarOriginal<typeof import("@/lib/exportacao-pdf-tarefas")>();
  return { ...original, gerarBufferPdf: vi.fn(async () => Buffer.from("%PDF-1.7 teste")) };
});

const PROPOSTA = "PROP-777-SIGILOSA";
let projetoA: string;
let projetoB: string;
let admin: ContextoUsuario;
let interno: ContextoUsuario;
let colega: ContextoUsuario;
let internoAlheio: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;

async function usuario(nome: string, perfil: ContextoUsuario["perfil"], clienteId?: string) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, clienteId, email: `${nome}@pdf-colab.teste` } });
  return { usuarioId: id, perfil };
}

/** O que o gerador de PDF recebeu na última chamada: título, contagem, resumo, colunas, larguras e linhas. */
function ultimoPdf() {
  const chamadas = vi.mocked(gerarBufferPdf).mock.calls;
  const [titulo, contagem, resumo, colunas, larguras, linhas] = chamadas[chamadas.length - 1];
  return { titulo, contagem, resumo, colunas, larguras, linhas, textos: linhas.map((linha) => linha.map((c) => c.texto)), tudo: JSON.stringify(chamadas[chamadas.length - 1]) };
}
const gerar = (ctx: ContextoUsuario, listagem: "minhas-tarefas" | "meus-projetos" | "meu-projeto" | "minha-agenda", consulta = "") =>
  gerarExportacaoColaboradorPdf(ctx, new URLSearchParams(consulta), listagem);

beforeAll(async () => {
  await limparFixtures();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa PDF Colaborador", segmento: "Teste", origemContato: "Teste" } });
  projetoA = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto A do PDF", numeroProposta: PROPOSTA, valorContratado: { create: { valorContratado: 98765.43 } } } })).id;
  projetoB = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto B do PDF", numeroProposta: "PROP-OUTRO" } })).id;
  [admin, interno, colega, internoAlheio, externo, cliente] = await Promise.all([
    usuario("admin", "ADMIN"), usuario("interno", "ADMIN_INTERNO"), usuario("colega", "ADMIN_INTERNO"),
    usuario("interno-alheio", "ADMIN_INTERNO"), usuario("externo", "ADMIN_EXTERNO"), usuario("cliente", "CLIENTE", empresa.id),
  ]);
  const tarefa = async (projetoId: string, nome: string, responsavelUsuarioId: string, extra: Record<string, unknown> = {}) =>
    (await ownerDb.tarefa.create({ data: { projetoId, nome, responsavelUsuarioId, prazo: new Date("2030-02-01T00:00:00Z"), ...extra } as never })).id;
  const minha = await tarefa(projetoA, "Tarefa minha do PDF", interno.usuarioId);
  await tarefa(projetoA, "Tarefa do colega do PDF", colega.usuarioId);
  await tarefa(projetoA, "Tarefa do externo do PDF", externo.usuarioId);
  await tarefa(projetoA, "Tarefa concluída do PDF", colega.usuarioId, { status: "CONCLUIDO" });
  await tarefa(projetoB, "Tarefa do outro projeto", colega.usuarioId);
  await ownerDb.subtarefa.create({ data: { tarefaId: minha, titulo: "Subtarefa minha do PDF", atribuidoAUsuarioId: interno.usuarioId } });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: colega.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA },
    { usuarioId: internoAlheio.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoB },
  ] });
});

afterEach(() => vi.mocked(gerarBufferPdf).mockClear());

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("PDF do colaborador interno: o que a tela mostra, e nada além", () => {
  it("Minhas tarefas traz só o que é dele, tarefas e subtarefas, sem proposta nem valor", async () => {
    await gerar(interno, "minhas-tarefas");
    const pdf = ultimoPdf();
    expect(pdf.titulo).toBe("Minhas tarefas");
    expect(pdf.textos.map((t) => t[0]).sort()).toEqual(["Subtarefa minha do PDF", "Tarefa minha do PDF"]);
    expect(pdf.colunas).toEqual(["Item", "ID", "Projeto", "Cliente", "Prazo", "Status"]);
    for (const proibido of [PROPOSTA, "98765", "98.765", "@pdf-colab.teste", "Tarefa do colega"]) expect(pdf.tudo, proibido).not.toContain(proibido);
  });

  it("Da equipe traz os itens abertos dos projetos dele, com o nome do responsável e sem os de outro projeto", async () => {
    await gerar(interno, "minhas-tarefas", "aba=equipe");
    const pdf = ultimoPdf();
    expect(pdf.titulo).toBe("Minhas tarefas · Da equipe");
    expect(pdf.colunas).toContain("Responsável");
    const itens = pdf.textos.map((t) => t[0]);
    expect(itens).toEqual(expect.arrayContaining(["Tarefa minha do PDF", "Tarefa do colega do PDF", "Tarefa do externo do PDF", "Subtarefa minha do PDF"]));
    expect(itens).not.toContain("Tarefa do outro projeto");
    // Concluída só entra com "todos=1", como na tela.
    expect(itens).not.toContain("Tarefa concluída do PDF");
    expect(pdf.textos.find((t) => t[0] === "Tarefa do externo do PDF")?.[4]).toBe("externo (externo)");
    expect(pdf.textos.find((t) => t[0] === "Tarefa do colega do PDF")?.[4]).toBe("colega");
    expect(pdf.resumo).toContain("Aba: Da equipe");
    for (const proibido of [PROPOSTA, "98765", "@pdf-colab.teste"]) expect(pdf.tudo, proibido).not.toContain(proibido);

    await gerar(interno, "minhas-tarefas", "aba=equipe&todos=1");
    expect(ultimoPdf().textos.map((t) => t[0])).toContain("Tarefa concluída do PDF");
    // Os filtros da tela valem para o documento.
    await gerar(interno, "minhas-tarefas", `aba=equipe&responsavel=${encodeURIComponent(`usuario:${colega.usuarioId}`)}`);
    expect(ultimoPdf().textos.map((t) => t[0])).toEqual(["Tarefa do colega do PDF"]);
    await gerar(interno, "minhas-tarefas", "aba=equipe&tipo=subtarefas");
    expect(ultimoPdf().textos.map((t) => t[0])).toEqual(["Subtarefa minha do PDF"]);
    await gerar(interno, "minhas-tarefas", "aba=equipe&busca=externo");
    expect(ultimoPdf().textos.map((t) => t[0])).toEqual(["Tarefa do externo do PDF"]);
  });

  it("Meus projetos traz só os projetos dele, sem a coluna de proposta", async () => {
    await gerar(interno, "meus-projetos");
    const pdf = ultimoPdf();
    expect(pdf.textos.map((t) => t[0])).toEqual(["Projeto A do PDF"]);
    expect(pdf.colunas).not.toContain("Proposta");
    expect(pdf.colunas).toEqual(expect.arrayContaining(["Minhas pendências", "Abertas na equipe"]));
    for (const proibido of [PROPOSTA, "98765", "PROP-OUTRO", "Projeto B"]) expect(pdf.tudo, proibido).not.toContain(proibido);
    await gerar(internoAlheio, "meus-projetos");
    expect(ultimoPdf().textos.map((t) => t[0])).toEqual(["Projeto B do PDF"]);
  });

  it("aplica a espera e a ordem por prazo no PDF de cada aba", async () => {
    const [orgao, cliente] = await Promise.all([
      ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "No órgão", status: "SOB_ANALISE_ORGAO_AMBIENTAL", responsavelUsuarioId: colega.usuarioId } }),
      ownerDb.tarefa.create({ data: { projetoId: projetoA, nome: "Documento em espera", status: "AGUARDANDO_DOCUMENTO_CLIENTE", responsavelUsuarioId: interno.usuarioId, prazo: new Date("2000-01-01T00:00:00Z") } }),
    ]);
    try {
      await gerar(interno, "minhas-tarefas", "aguardando=1&situacao=atrasado");
      expect(ultimoPdf().textos.map(([nome]) => nome)).toEqual([cliente.nome]);
      await gerar(interno, "minhas-tarefas", "aba=equipe&aguardando=1");
      expect(ultimoPdf().resumo).toContain("Só aguardando outras pessoas");
      expect(ultimoPdf().textos.map(([nome]) => nome)).toEqual([cliente.nome, orgao.nome]);
      await gerar(internoAlheio, "minhas-tarefas", "aba=equipe&aguardando=1");
      expect(ultimoPdf().textos).toEqual([]);
    } finally {
      await ownerDb.tarefa.deleteMany({ where: { id: { in: [orgao.id, cliente.id] } } });
    }
  });

  it("exporta primeiro o projeto com subtarefa própria vencida e depois o vencido sem pendências próprias", async () => {
    const responsavel = await usuario("interno-atraso", "ADMIN_INTERNO");
    const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa de prazos", segmento: "Teste", origemContato: "Teste" } });
    const ontem = new Date("2000-01-01T00:00:00Z");
    const nomes = ["A - prazo do projeto", "B - subtarefa minha", "C - atraso do colega"];
    for (const nome of nomes) {
      const p = await ownerDb.projeto.create({ data: {
        nome, clienteId: empresa.id, dataPrevistaConclusao: nome === nomes[0] ? ontem : null,
      } });
      await ownerDb.atribuicao.create({ data: { usuarioId: responsavel.usuarioId, entidadeTipo: "PROJETO", entidadeId: p.id } });
      const tarefa = await ownerDb.tarefa.create({ data: {
        projetoId: p.id, nome: "Tarefa do colega", responsavelUsuarioId: colega.usuarioId, prazo: ontem,
      } });
      if (nome === nomes[1]) await ownerDb.subtarefa.create({ data: {
        tarefaId: tarefa.id, titulo: "Meu item", atribuidoAUsuarioId: responsavel.usuarioId, prazo: ontem,
      } });
    }
    await gerar(responsavel, "meus-projetos", `situacao=atraso&ordem=minhas&cliente=${empresa.id}`);
    expect(ultimoPdf().textos.map(linha => linha[0])).toEqual([nomes[1], nomes[0]]);
    await gerar(internoAlheio, "meus-projetos", `situacao=atraso&ordem=minhas&cliente=${empresa.id}`);
    expect(ultimoPdf().textos).toEqual([]);
  });

  it("o projeto dele sai com as tarefas e sem proposta; o de outro projeto dá o mesmo erro de um projeto que não existe", async () => {
    await gerar(interno, "meu-projeto", `id=${projetoA}`);
    const pdf = ultimoPdf();
    expect(pdf.titulo).toBe("Projeto A do PDF");
    expect(pdf.textos.map((t) => t[0])).toEqual(expect.arrayContaining(["Tarefa minha do PDF", "Tarefa do colega do PDF", "Tarefa do externo do PDF"]));
    expect(pdf.resumo).not.toContain("Proposta");
    for (const proibido of [PROPOSTA, "98765", "Tarefa do outro projeto"]) expect(pdf.tudo, proibido).not.toContain(proibido);

    for (const id of [projetoB, "id-que-nao-existe"]) {
      await expect(gerar(interno, "meu-projeto", `id=${id}`), id).rejects.toThrow("O filtro id não corresponde a um projeto ativo.");
    }
    await expect(gerar(interno, "meu-projeto")).rejects.toThrow("O filtro id é obrigatório.");
  });

  it("a agenda sai com o mês e os filtros da tela, com o nome real de cada responsável e sem o projeto de outra equipe", async () => {
    await gerar(interno, "minha-agenda", "mes=2030-02");
    const pdf = ultimoPdf();
    expect(pdf.titulo).toBe("Agenda");
    const nomes = pdf.textos.map((linha) => linha[1]);
    expect(nomes).toEqual(expect.arrayContaining(["Tarefa minha do PDF", "Tarefa do colega do PDF", "Tarefa do externo do PDF"]));
    expect(nomes).not.toContain("Tarefa do outro projeto");
    const responsaveis = pdf.textos.map((linha) => linha[4]);
    expect(responsaveis).toEqual(expect.arrayContaining(["interno", "colega"]));
    expect(responsaveis).not.toContain("Você");
    expect(pdf.tudo).not.toContain(PROPOSTA);
    expect(pdf.tudo).not.toContain("98765");

    await gerar(interno, "minha-agenda", "mes=2030-02&tipo=meus");
    expect(ultimoPdf().textos.map((linha) => linha[1])).toEqual(["Tarefa minha do PDF"]);
    expect(ultimoPdf().resumo).toContain("Tipo: Só os meus");
  });

  it("exporta as visitas encerradas com suas horas, os prazos por tipo e os códigos dos homônimos", async () => {
    const prazo = new Date("2030-06-04T00:00:00Z");
    const base = { projetoId: projetoA, prazo, responsavelUsuarioId: interno.usuarioId };
    const visita = await ownerDb.tarefa.create({ data: { ...base, nome: "Z visita do PDF", status: "VISITA_REUNIAO_AGENDADA", horaVisitaMinutos: 0 } });
    await ownerDb.tarefa.update({ where: { id: visita.id }, data: { status: "CONCLUIDO" } });
    await ownerDb.tarefa.create({ data: { ...base, nome: "A reunião do PDF", status: "VISITA_REUNIAO_AGENDADA", horaVisitaMinutos: 840 } });
    const homonima = await ownerDb.tarefa.create({ data: { ...base, nome: "Tarefas gêmeas do PDF" } });
    await ownerDb.tarefa.create({ data: { ...base, nome: homonima.nome } });
    await ownerDb.subtarefa.create({ data: { tarefaId: homonima.id, titulo: "Subtarefa datada do PDF", prazo, atribuidoAUsuarioId: interno.usuarioId } });
    await ownerDb.projeto.update({ where: { id: projetoA }, data: { dataPrevistaConclusao: prazo } });

    await gerar(interno, "minha-agenda", "mes=2030-06");
    const { linhas } = ultimoPdf();
    expect(linhas.slice(0, 2).map((linha) => linha[1].detalhe)).toEqual(["00:00 · Visita ou reunião", "14:00 · Visita ou reunião"]);
    expect(linhas[0][5].texto).toBe("Concluído");
    expect(linhas.find((linha) => linha[1].texto === "Projeto A do PDF")?.[1].detalhe).toBe("Prazo do projeto");
    expect(linhas.find((linha) => linha[1].texto === "Subtarefa datada do PDF")?.[1].detalhe).toBe(`Subtarefa · em ${homonima.nome}`);
    const codigos = linhas.filter((linha) => linha[1].texto === homonima.nome).map((linha) => linha[1].detalhe);
    expect(codigos).toHaveLength(2);
    expect(codigos.every((detalhe) => detalhe?.startsWith("Tarefa · "))).toBe(true);
    expect(new Set(codigos).size).toBe(2);

    await gerar(interno, "minha-agenda", "mes=2030-06&tipo=meus");
    expect(ultimoPdf().textos.map((linha) => linha[1])).not.toContain("Projeto A do PDF");
    await gerar(internoAlheio, "minha-agenda", "mes=2030-06");
    expect(ultimoPdf().linhas).toEqual([]);
  });

  it("recusa quem não é colaborador interno", async () => {
    for (const ctx of [admin, externo, cliente]) {
      await expect(gerar(ctx, "minhas-tarefas"), ctx.perfil).rejects.toThrow("Exportação disponível somente para o colaborador interno.");
    }
  });
});

describe("rota de exportação por perfil", () => {
  const pedir = async (ctx: ContextoUsuario | null, listagem: string, consulta = "") => {
    if (ctx) vi.mocked(obterContexto).mockResolvedValue(ctx as never);
    else vi.mocked(obterContexto).mockRejectedValue(new Error("Sessão não encontrada."));
    return GET(new NextRequest(`http://localhost/api/exportacao-pdf/${listagem}${consulta}`), { params: Promise.resolve({ listagem }) });
  };

  it("o interno baixa as listas dele, e só elas", async () => {
    for (const listagem of ["minhas-tarefas", "meus-projetos", "minha-agenda"]) {
      const resposta = await pedir(interno, listagem);
      expect(resposta.status, listagem).toBe(200);
      expect(resposta.headers.get("content-type")).toBe("application/pdf");
      expect(resposta.headers.get("cache-control")).toContain("no-store");
    }
    expect((await pedir(interno, "meu-projeto", `?id=${projetoA}`)).status).toBe(200);
    // Projeto de outro escopo não revela que existe: o erro é o de filtro inválido, igual ao de id inexistente.
    expect((await pedir(interno, "meu-projeto", `?id=${projetoB}`)).status).toBe(400);
    for (const listagem of ["tarefas", "subtarefas", "projetos", "agenda", "projeto"]) {
      expect((await pedir(interno, listagem, `?id=${projetoA}`)).status, `lista da administração: ${listagem}`).toBe(403);
    }
  });

  it("a administração, o externo e o cliente não baixam as listas do colaborador", async () => {
    for (const ctx of [admin, externo, cliente]) {
      for (const listagem of ["minhas-tarefas", "meus-projetos", "meu-projeto", "minha-agenda"]) {
        expect((await pedir(ctx, listagem, `?id=${projetoA}`)).status, `${ctx.perfil} em ${listagem}`).toBe(403);
      }
    }
  });

  it("sem sessão a resposta é 401 e listagem desconhecida é 404", async () => {
    expect((await pedir(null, "minhas-tarefas")).status).toBe(401);
    expect((await pedir(interno, "inexistente")).status).toBe(404);
    // Filtro malformado na agenda é recusado, como nas outras listas.
    expect((await pedir(interno, "minha-agenda", "?responsavel=qualquer")).status).toBe(400);
    expect((await pedir(interno, "minha-agenda", "?mes=2030-1")).status).toBe(400);
  });
});
