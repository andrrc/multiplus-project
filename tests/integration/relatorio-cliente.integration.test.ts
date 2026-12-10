/**
 * Fase 5.4 — relatório do cliente e resumos mensais. Só o cliente monta, só da própria empresa, da unidade
 * escolhida, sem projeto ou cliente desativado; o PDF traz o mesmo conteúdo da prévia; o resumo de outra
 * empresa ou ainda não enviado não é devolvido.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { definirAtivo } from "@/lib/desativacao";
import { cadastrarUnidadeCliente } from "@/lib/unidades-cliente";
import { buscarResumoMensalDoCliente, listarResumosMensaisDoCliente, montarRelatorioCliente, type RelatorioCliente } from "@/lib/relatorio-cliente";
import { gerarRelatorioClientePdf, gerarResumoMensalPdf } from "@/lib/relatorio-cliente-pdf";
import { comQuemNaTabela, textoDaEntrega, textoDoVencimento } from "@/lib/relatorio-cliente-regras";
import { fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const dadosCliente = { segmento: "Teste", origemContato: "Teste" };
const TODAS = { periodo: "mes-atual" as const, secoes: ["projetos", "entregas", "vencimentos"] as Array<"projetos" | "entregas" | "vencimentos"> };
const daqui = (dias: number) => {
  const data = new Date();
  return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate() + dias));
};

let admin: ContextoUsuario;
let clienteA: ContextoUsuario;
let clienteB: ContextoUsuario;
let empresaA: string;
let principalA: string;
let tatui: string;
let unidadeB: string;
let projetoTatui: string;
let resumoA: string;
let resumoNaoEnviado: string;
let resumoB: string;

beforeAll(async () => {
  await limparFixtures();
  empresaA = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Indústria Alfa" } })).id;
  await ownerDb.cliente.update({ where: { id: empresaA }, data: { cnpj: "13MULTI5000448" } });
  const empresaB = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa Beta", cnpj: "13MULTI5000529" } })).id;
  principalA = `principal-${empresaA}`;
  unidadeB = `principal-${empresaB}`;

  const criar = async (perfil: ContextoUsuario["perfil"], nome: string, clienteId?: string) => {
    const usuario = await ownerDb.usuario.create({ data: { nome, email: `${nome.toLowerCase().replace(/\W+/g, "-")}@relatorio.teste.local`, perfil, clienteId } });
    return { usuarioId: usuario.id, perfil };
  };
  admin = await criar("ADMIN", "Admin Relatório");
  clienteA = await criar("CLIENTE", "Marcos Lima", empresaA);
  clienteB = await criar("CLIENTE", "Cliente Beta", empresaB);
  tatui = (await cadastrarUnidadeCliente(admin, empresaA, { nome: "Tatuí", cnpj: "12.abc.345/01de-35" })).id;

  const licenca = await ownerDb.projeto.create({ data: { clienteId: empresaA, unidadeId: principalA, nome: "Renovação da licença", status: "EM_ANDAMENTO", dataPrevistaConclusao: daqui(40) } });
  projetoTatui = (await ownerDb.projeto.create({ data: { clienteId: empresaA, unidadeId: tatui, nome: "CADRI de borra oleosa", status: "EM_ANDAMENTO" } })).id;
  await ownerDb.projeto.create({ data: { clienteId: empresaB, unidadeId: unidadeB, nome: "Projeto da Beta", status: "EM_ANDAMENTO" } });

  const levantamento = await ownerDb.tarefa.create({ data: { projetoId: licenca.id, nome: "Levantamento documental", prazo: daqui(-20) } });
  await ownerDb.tarefa.update({ where: { id: levantamento.id }, data: { status: "CONCLUIDO" } });
  await ownerDb.tarefa.create({ data: { projetoId: licenca.id, nome: "Laudos de efluentes", status: "AGUARDANDO_DOCUMENTO_CLIENTE", prazo: daqui(-3) } });
  await ownerDb.tarefa.create({ data: { projetoId: licenca.id, nome: "Protocolo do pedido", prazo: daqui(30) } });
  await ownerDb.tarefa.create({ data: { projetoId: projetoTatui, nome: "Análise do órgão", status: "SOB_ANALISE_ORGAO_AMBIENTAL", prazo: daqui(10) } });

  const mes = new Date(Date.UTC(2026, 9, 1));
  const dados = (empresa: string) => ({ empresa, mes: "2026-10-01", projetos: [{ nome: "Renovação da licença", status: "EM_ANDAMENTO", concluidas: 1, total: 3 }], entregas: [{ projeto: "Renovação da licença", tarefa: "Visita técnica", data: "2026-10-30" }], vencimentos: [] });
  resumoA = (await ownerDb.resumoMensal.create({ data: { clienteId: empresaA, mes, dados: dados("Indústria Alfa"), enviadoEm: new Date("2026-11-03T12:00:00Z") } })).id;
  resumoNaoEnviado = (await ownerDb.resumoMensal.create({ data: { clienteId: empresaA, mes: new Date(Date.UTC(2026, 10, 1)), dados: dados("Indústria Alfa") } })).id;
  resumoB = (await ownerDb.resumoMensal.create({ data: { clienteId: empresaB, mes, dados: dados("Empresa Beta"), enviadoEm: new Date("2026-11-03T12:00:00Z") } })).id;
});

afterAll(async () => {
  await ownerDb.resumoMensal.deleteMany({ where: { id: { in: [resumoA, resumoNaoEnviado, resumoB].filter(Boolean) } } });
  await limparFixtures();
  await fecharConexoes();
});

async function relatorio(ctx: ContextoUsuario, extra: Partial<Parameters<typeof montarRelatorioCliente>[1]> = {}): Promise<RelatorioCliente> {
  const montagem = await montarRelatorioCliente(ctx, { ...TODAS, ...extra });
  if (montagem.situacao !== "ok") throw new Error(`montagem: ${montagem.situacao}`);
  return montagem.relatorio;
}

describe("relatório", () => {
  it("todas as unidades: projetos da empresa com etapa atual e unidade, entregas do mês e vencimentos de 90 dias", async () => {
    const r = await relatorio(clienteA);
    expect(r).toMatchObject({ empresa: "Indústria Alfa", unidade: "Todas as unidades", geradoPor: "Marcos Lima", mostrarUnidade: true });
    expect(r.projetos.map((p) => [p.nome, p.etapa, p.comQuem])).toEqual([
      ["CADRI de borra oleosa", "Análise do órgão", "ORGAO"],
      ["Renovação da licença", "Laudos de efluentes", "EMPRESA"],
    ]);
    expect(r.entregas.map((e) => e.etapa)).toEqual(["Levantamento documental"]);
    expect(r.vencimentos.map((v) => [v.item, v.vencido])).toEqual([
      ["Laudos de efluentes", true],
      ["Análise do órgão", false],
      ["Protocolo do pedido", false],
      ["Conclusão prevista do projeto", false],
    ]);
    expect(JSON.stringify(r)).not.toContain("Beta");
  });

  it("a entrega de agora não entra no mês anterior, e seção desmarcada fica vazia", async () => {
    const r = await relatorio(clienteA, { periodo: "mes-anterior", secoes: ["entregas"] });
    expect(r.entregas).toEqual([]);
    expect(r).toMatchObject({ secoes: ["entregas"], projetos: [], vencimentos: [] });
  });

  it("unidade escolhida filtra tudo; unidade de outra empresa ou inventada fica indisponível", async () => {
    const r = await relatorio(clienteA, { unidade: tatui });
    expect(r).toMatchObject({ unidade: "Tatuí", mostrarUnidade: false });
    expect(r.projetos.map((p) => p.nome)).toEqual(["CADRI de borra oleosa"]);
    expect(r.entregas).toEqual([]);
    expect((await montarRelatorioCliente(clienteA, { ...TODAS, unidade: unidadeB })).situacao).toBe("unidade-indisponivel");
    expect((await montarRelatorioCliente(clienteA, { ...TODAS, unidade: "inventada" })).situacao).toBe("unidade-indisponivel");
  });

  it("outros perfis não montam o relatório", async () => {
    await expect(montarRelatorioCliente(admin, TODAS)).rejects.toThrow("Visão exclusiva do cliente.");
  });

  it("projeto desativado some; cliente desativado não tem relatório", async () => {
    await definirAtivo(admin, "projeto", projetoTatui, false);
    try {
      expect((await relatorio(clienteA)).projetos.map((p) => p.nome)).toEqual(["Renovação da licença"]);
    } finally {
      await definirAtivo(admin, "projeto", projetoTatui, true);
    }
    await definirAtivo(admin, "cliente", empresaA, false);
    try {
      expect((await montarRelatorioCliente(clienteA, TODAS)).situacao).toBe("sem-empresa");
    } finally {
      await definirAtivo(admin, "cliente", empresaA, true);
    }
  });

  it("o PDF traz o mesmo conteúdo da prévia", async () => {
    const r = await relatorio(clienteA);
    const { pdf, textos } = await gerarRelatorioClientePdf(r);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    // Uma folha só: o número da página no rodapé não pode abrir página em branco.
    expect(pdf.toString("latin1").match(/\/Type \/Page(?!s)/g)).toHaveLength(1);
    const esperado = [
      "Relatório de gestão ambiental",
      `Indústria Alfa · Todas as unidades · ${r.periodo} (${r.faixa})`,
      ...r.projetos.flatMap((p) => [p.nome, p.etapa, comQuemNaTabela(p.comQuem)]),
      ...r.entregas.map((e) => textoDaEntrega(e, r.mostrarUnidade)),
      ...r.vencimentos.map((v) => `${v.vencido ? "Vencido: " : ""}${textoDoVencimento(v)}`),
    ];
    for (const texto of esperado) expect(textos).toContain(texto);
    expect(textos.some((texto) => texto.startsWith("Gerado em ") && texto.includes("por Marcos Lima"))).toBe(true);
  });
});

describe("resumos mensais", () => {
  it("o cliente lista só os resumos enviados da própria empresa e baixa o PDF", async () => {
    expect((await listarResumosMensaisDoCliente(clienteA)).map((r) => r.id)).toEqual([resumoA]);
    expect((await listarResumosMensaisDoCliente(clienteB)).map((r) => r.id)).toEqual([resumoB]);
    const resumo = await buscarResumoMensalDoCliente(clienteA, resumoA);
    const { pdf, textos } = await gerarResumoMensalPdf(resumo!.dados, resumo!.enviadoEm);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(textos).toEqual(expect.arrayContaining(["Resumo mensal · Outubro de 2026", "Indústria Alfa", "Visita técnica"]));
  });

  it("resumo de outra empresa ou ainda não enviado não é devolvido", async () => {
    expect(await buscarResumoMensalDoCliente(clienteA, resumoB)).toBeNull();
    expect(await buscarResumoMensalDoCliente(clienteA, resumoNaoEnviado)).toBeNull();
    await expect(listarResumosMensaisDoCliente(admin)).rejects.toThrow("Visão exclusiva do cliente.");
  });
});
