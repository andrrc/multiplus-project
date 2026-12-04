/**
 * Fase 5.2 — pasta do Drive do cliente. A administração grava; o cliente lê a da própria empresa; o interno
 * lê a do cliente que já enxerga; o externo nunca lê, mesmo enxergando a linha do cliente. Testado pela
 * aplicação e por consulta direta com a role restrita.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { definirAtivo } from "@/lib/desativacao";
import { buscarPastaDrive, buscarPastaDriveDoCliente, definirPastaDrive } from "@/lib/pasta-drive";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const LINK_A = "https://drive.google.com/drive/u/0/folders/1PastaDaEmpresaA_0001?usp=sharing";
const CANONICO_A = "https://drive.google.com/drive/folders/1PastaDaEmpresaA_0001";
const CANONICO_B = "https://drive.google.com/drive/folders/1PastaDaEmpresaB_0002";
const dadosCliente = { segmento: "Teste", origemContato: "Teste" };

let admin: ContextoUsuario;
let clienteA: ContextoUsuario;
let clienteB: ContextoUsuario;
let internoAtribuido: ContextoUsuario;
let internoSemAcesso: ContextoUsuario;
let externo: ContextoUsuario;
let empresaA: string;
let empresaB: string;

beforeAll(async () => {
  await limparFixtures();
  empresaA = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa da pasta A" } })).id;
  empresaB = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa da pasta B" } })).id;
  const projetoA = await ownerDb.projeto.create({ data: { clienteId: empresaA, nome: "Projeto A" } });
  const tarefaA = await ownerDb.tarefa.create({ data: { projetoId: projetoA.id, nome: "Tarefa A" } });

  const criar = async (perfil: ContextoUsuario["perfil"], email: string, clienteId?: string) => {
    const usuario = await ownerDb.usuario.create({ data: { nome: email, email: `${email}@pasta.teste.local`, perfil, clienteId } });
    return { usuarioId: usuario.id, perfil };
  };
  admin = await criar("ADMIN", "admin");
  clienteA = await criar("CLIENTE", "cliente-a", empresaA);
  clienteB = await criar("CLIENTE", "cliente-b", empresaB);
  internoAtribuido = await criar("ADMIN_INTERNO", "interno-atribuido");
  internoSemAcesso = await criar("ADMIN_INTERNO", "interno-sem-acesso");
  externo = await criar("ADMIN_EXTERNO", "externo");
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: internoAtribuido.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoA.id },
    { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaA.id },
  ] });

  await definirPastaDrive(admin, empresaA, LINK_A);
  await definirPastaDrive(admin, empresaB, CANONICO_B);
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("gravação", () => {
  it("grava a forma canônica e carimba quem e quando pela sessão", async () => {
    const gravada = await ownerDb.pastaDriveCliente.findUniqueOrThrow({ where: { clienteId: empresaA } });
    expect(gravada).toMatchObject({ url: CANONICO_A, atualizadoPorId: admin.usuarioId });
    expect(await buscarPastaDrive(admin, empresaA)).toMatchObject({ url: CANONICO_A, atualizadoPor: "admin" });
  });

  it("recusa link inválido sem gravar nada", async () => {
    await expect(definirPastaDrive(admin, empresaA, "https://drive.google.com/file/d/1ArquivoQualquer01/view"))
      .rejects.toThrow("Este link é de um arquivo.");
    await expect(definirPastaDrive(admin, empresaA, "https://exemplo.com/pasta")).rejects.toThrow(/pasta do Google Drive/);
    expect((await ownerDb.pastaDriveCliente.findUniqueOrThrow({ where: { clienteId: empresaA } })).url).toBe(CANONICO_A);
  });

  it("o banco recusa link fora da forma canônica e a troca de cliente, mesmo para a administração", async () => {
    await expect(comoUsuario(admin, (tx) => tx.pastaDriveCliente.update({ where: { clienteId: empresaA }, data: { url: "https://exemplo.com" } })))
      .rejects.toThrow(/check constraint/i);
    await expect(comoUsuario(admin, (tx) => tx.pastaDriveCliente.update({ where: { clienteId: empresaA }, data: { clienteId: empresaB } })))
      .rejects.toThrow();
  });

  it.each([
    ["cliente", () => clienteA],
    ["interno", () => internoAtribuido],
    ["externo", () => externo],
  ])("recusa a gravação do %s na aplicação e no RLS", async (_nome, ctx) => {
    await expect(definirPastaDrive(ctx(), empresaA, CANONICO_B)).rejects.toThrow("Ação restrita ao Administrador.");
    expect(await comoUsuario(ctx(), (tx) => tx.pastaDriveCliente.updateMany({ where: { clienteId: empresaA }, data: { url: CANONICO_B } })))
      .toEqual({ count: 0 });
    await expect(comoUsuario(ctx(), (tx) => tx.pastaDriveCliente.create({ data: { clienteId: empresaA, url: CANONICO_B } })))
      .rejects.toThrow();
    expect((await ownerDb.pastaDriveCliente.findUniqueOrThrow({ where: { clienteId: empresaA } })).url).toBe(CANONICO_A);
  });

  it("remover esvazia o link sem apagar a linha, e cadastrar de novo volta a mostrá-lo", async () => {
    await definirPastaDrive(admin, empresaB, "   ");
    expect(await ownerDb.pastaDriveCliente.findUniqueOrThrow({ where: { clienteId: empresaB } })).toMatchObject({ url: null });
    expect(await buscarPastaDriveDoCliente(clienteB)).toBeNull();
    await definirPastaDrive(admin, empresaB, CANONICO_B);
    expect(await buscarPastaDriveDoCliente(clienteB)).toBe(CANONICO_B);
  });
});

describe("leitura", () => {
  it("o cliente lê só a pasta da própria empresa", async () => {
    expect(await buscarPastaDriveDoCliente(clienteA)).toBe(CANONICO_A);
    expect(await buscarPastaDriveDoCliente(clienteB)).toBe(CANONICO_B);
    const visiveis = await comoUsuario(clienteA, (tx) => tx.pastaDriveCliente.findMany({ select: { clienteId: true } }));
    expect(visiveis).toEqual([{ clienteId: empresaA }]);
  });

  it("o interno lê a pasta só do cliente que enxerga", async () => {
    expect(await buscarPastaDrive(internoAtribuido, empresaA)).toEqual({ url: CANONICO_A, atualizadoEm: expect.any(Date), atualizadoPor: null });
    expect(await buscarPastaDrive(internoAtribuido, empresaB)).toBeNull();
    expect(await comoUsuario(internoSemAcesso, (tx) => tx.pastaDriveCliente.count())).toBe(0);
  });

  it("o externo não lê a pasta, mesmo enxergando a linha do cliente", async () => {
    expect(await comoUsuario(externo, (tx) => tx.cliente.count({ where: { id: empresaA } }))).toBe(1);
    expect(await comoUsuario(externo, (tx) => tx.pastaDriveCliente.count())).toBe(0);
    expect(await buscarPastaDrive(externo, empresaA)).toBeNull();
    expect(await buscarPastaDriveDoCliente(externo)).toBeNull();
  });

  it("cliente desativado: a pasta some para quem não é administração e não pode ser trocada", async () => {
    await definirAtivo(admin, "cliente", empresaA, false);
    try {
      expect(await buscarPastaDriveDoCliente(clienteA)).toBeNull();
      expect(await buscarPastaDrive(internoAtribuido, empresaA)).toBeNull();
      expect(await buscarPastaDrive(admin, empresaA)).toMatchObject({ url: CANONICO_A });
      await expect(definirPastaDrive(admin, empresaA, CANONICO_B)).rejects.toThrow("Cliente ativo não encontrado.");
      await expect(comoUsuario(admin, (tx) => tx.pastaDriveCliente.update({ where: { clienteId: empresaA }, data: { url: CANONICO_B } })))
        .rejects.toThrow(/row-level security/i);
    } finally {
      await definirAtivo(admin, "cliente", empresaA, true);
    }
    expect(await buscarPastaDriveDoCliente(clienteA)).toBe(CANONICO_A);
  });
});
