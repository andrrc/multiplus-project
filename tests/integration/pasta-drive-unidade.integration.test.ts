/**
 * Fase 5.2b — pasta do Drive por unidade (docs/analises/fase5-2b-pasta-drive-por-unidade.md). A administração grava;
 * o cliente lê só as pastas das unidades ativas da própria empresa; o interno e o externo nunca leem. Testado pela
 * aplicação e por consulta direta com a role restrita.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buscarPastasDriveDoCliente, definirPastaDrive, definirPastaDriveUnidade } from "@/lib/pasta-drive";
import { cadastrarUnidadeCliente, listarUnidadesAdministracao } from "@/lib/unidades-cliente";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const EMPRESA_A = "https://drive.google.com/drive/folders/1PastaEmpresaA_00001";
const LINK_TATUI = "https://drive.google.com/drive/u/0/folders/1PastaUnidadeTatui01?usp=sharing";
const TATUI = "https://drive.google.com/drive/folders/1PastaUnidadeTatui01";
const PRINCIPAL_B = "https://drive.google.com/drive/folders/1PastaPrincipalB0001";
const dadosCliente = { segmento: "Teste", origemContato: "Teste" };

let admin: ContextoUsuario;
let clienteA: ContextoUsuario;
let clienteB: ContextoUsuario;
let interno: ContextoUsuario;
let externo: ContextoUsuario;
let empresaA: string;
let empresaB: string;
let principalA: string;
let tatui: string;
let principalB: string;

beforeAll(async () => {
  await limparFixtures();
  // O cadastro com CNPJ cria a unidade principal.
  empresaA = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Indústria Alfa", cnpj: "13MULTI5000448" } })).id;
  empresaB = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa Beta", cnpj: "13MULTI5000529" } })).id;
  principalA = (await ownerDb.unidadeCliente.findFirstOrThrow({ where: { clienteId: empresaA, principal: true } })).id;
  principalB = (await ownerDb.unidadeCliente.findFirstOrThrow({ where: { clienteId: empresaB, principal: true } })).id;

  const criar = async (perfil: ContextoUsuario["perfil"], email: string, clienteId?: string) => {
    const usuario = await ownerDb.usuario.create({ data: { nome: email, email: `${email}@pasta-unidade.teste.local`, perfil, clienteId } });
    return { usuarioId: usuario.id, perfil };
  };
  admin = await criar("ADMIN", "admin");
  clienteA = await criar("CLIENTE", "cliente-a", empresaA);
  clienteB = await criar("CLIENTE", "cliente-b", empresaB);
  interno = await criar("ADMIN_INTERNO", "interno");
  externo = await criar("ADMIN_EXTERNO", "externo");

  tatui = (await cadastrarUnidadeCliente(admin, empresaA, { nome: "Tatuí", cnpj: "12.abc.345/01de-35" })).id;
  const projetoA = await ownerDb.projeto.create({ data: { clienteId: empresaA, unidadeId: tatui, nome: "Projeto de Tatuí" } });
  const tarefaA = await ownerDb.tarefa.create({ data: { projetoId: projetoA.id, nome: "Tarefa de Tatuí" } });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA.id },
    { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaA.id },
  ] });

  await definirPastaDrive(admin, empresaA, EMPRESA_A);
  await definirPastaDriveUnidade(admin, empresaA, tatui, LINK_TATUI);
  await definirPastaDriveUnidade(admin, empresaB, principalB, PRINCIPAL_B);
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("gravação", () => {
  it("grava a forma canônica, carimba quem e quando pela sessão e aparece na ficha", async () => {
    const gravada = await ownerDb.pastaDriveUnidade.findUniqueOrThrow({ where: { unidadeId: tatui } });
    expect(gravada).toMatchObject({ clienteId: empresaA, url: TATUI, atualizadoPorId: admin.usuarioId });
    const unidades = await listarUnidadesAdministracao(admin, empresaA);
    expect(unidades.find((u) => u.id === tatui)?.pastaDrive).toMatchObject({ url: TATUI, atualizadoPor: { nome: "admin" } });
    expect(unidades.find((u) => u.id === principalA)?.pastaDrive).toBeNull();
  });

  it("recusa link que não é pasta e unidade de outro cliente", async () => {
    await expect(definirPastaDriveUnidade(admin, empresaA, tatui, "https://drive.google.com/file/d/1ArquivoQualquer01/view"))
      .rejects.toThrow("Este link é de um arquivo");
    await expect(definirPastaDriveUnidade(admin, empresaA, principalB, TATUI)).rejects.toThrow("Unidade ativa não encontrada.");
    // Pelo banco, a chave composta impede ligar a unidade a outro cliente.
    await expect(comoUsuario(admin, (tx) => tx.pastaDriveUnidade.create({ data: { unidadeId: principalA, clienteId: empresaB, url: TATUI } })))
      .rejects.toThrow();
    expect(await ownerDb.pastaDriveUnidade.findUnique({ where: { unidadeId: principalA } })).toBeNull();
  });

  it("só a administração grava, pela aplicação e pelo banco", async () => {
    for (const ctx of [clienteA, interno, externo]) {
      await expect(definirPastaDriveUnidade(ctx, empresaA, principalA, TATUI), ctx.perfil).rejects.toThrow("Ação restrita ao Administrador.");
      await expect(comoUsuario(ctx, (tx) => tx.pastaDriveUnidade.create({ data: { unidadeId: principalA, clienteId: empresaA, url: TATUI } })), ctx.perfil)
        .rejects.toThrow();
      expect(await comoUsuario(ctx, (tx) => tx.pastaDriveUnidade.updateMany({ data: { url: null } })), ctx.perfil).toMatchObject({ count: 0 });
    }
    expect((await ownerDb.pastaDriveUnidade.findUniqueOrThrow({ where: { unidadeId: tatui } })).url).toBe(TATUI);
  });

  it("a linha não muda de unidade, e remover só esvazia o link", async () => {
    await expect(ownerDb.pastaDriveUnidade.update({ where: { unidadeId: tatui }, data: { unidadeId: principalA } })).rejects.toThrow();
    await definirPastaDriveUnidade(admin, empresaA, tatui, "  ");
    expect(await ownerDb.pastaDriveUnidade.findUniqueOrThrow({ where: { unidadeId: tatui } })).toMatchObject({ url: null });
    expect((await buscarPastasDriveDoCliente(clienteA)).unidades).toEqual([]);
    await definirPastaDriveUnidade(admin, empresaA, tatui, TATUI);
  });
});

describe("leitura", () => {
  it("o cliente lê a pasta da empresa e as das próprias unidades; nunca as de outra empresa", async () => {
    expect(await buscarPastasDriveDoCliente(clienteA)).toEqual({ empresa: EMPRESA_A, unidades: [{ id: tatui, nome: "Tatuí", url: TATUI }] });
    expect(await buscarPastasDriveDoCliente(clienteB)).toEqual({ empresa: null, unidades: [{ id: principalB, nome: "Unidade principal", url: PRINCIPAL_B }] });
    // Consulta direta com a role restrita: só as linhas da própria empresa.
    expect((await comoUsuario(clienteA, (tx) => tx.pastaDriveUnidade.findMany())).map((p) => p.unidadeId)).toEqual([tatui]);
  });

  it("o interno e o externo não leem, mesmo com projeto ou tarefa na unidade", async () => {
    for (const ctx of [interno, externo]) {
      expect(await comoUsuario(ctx, (tx) => tx.pastaDriveUnidade.count()), ctx.perfil).toBe(0);
      expect(await buscarPastasDriveDoCliente(ctx), ctx.perfil).toEqual({ empresa: null, unidades: [] });
    }
  });

  it("a pasta de unidade desativada some do cliente e volta com a reativação", async () => {
    const filial = (await cadastrarUnidadeCliente(admin, empresaA, { nome: "Sorocaba", cnpj: "13MULTI5000600" })).id;
    await definirPastaDriveUnidade(admin, empresaA, filial, "https://drive.google.com/drive/folders/1PastaSorocaba00001");
    expect((await buscarPastasDriveDoCliente(clienteA)).unidades.map((u) => u.nome)).toEqual(["Sorocaba", "Tatuí"]);

    await ownerDb.unidadeCliente.update({ where: { id: filial }, data: { ativo: false } });
    expect((await buscarPastasDriveDoCliente(clienteA)).unidades.map((u) => u.nome)).toEqual(["Tatuí"]);
    expect(await comoUsuario(clienteA, (tx) => tx.pastaDriveUnidade.count({ where: { unidadeId: filial } }))).toBe(0);
    // Unidade desativada também não recebe link novo.
    await expect(definirPastaDriveUnidade(admin, empresaA, filial, TATUI)).rejects.toThrow("Unidade ativa não encontrada.");

    await ownerDb.unidadeCliente.update({ where: { id: filial }, data: { ativo: true } });
    expect((await buscarPastasDriveDoCliente(clienteA)).unidades.map((u) => u.nome)).toEqual(["Sorocaba", "Tatuí"]);
  });
});
