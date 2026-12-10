/**
 * Bloquear o portal e os acessos da empresa ao desativar o cliente (docs/analises/desativar-cliente-bloquear-acessos.md).
 * Roda contra o Postgres de verdade, pela role restrita pelo RLS: a desativação e o bloqueio acontecem na mesma
 * transação, só os acessos da empresa são tocados e a reativação devolve só os que foram bloqueados junto.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { contarAcessosDaEmpresa, definirAtivo } from "@/lib/desativacao";
import { definirAcessoClienteAtivo } from "@/lib/clientes";
import { ownerDb, limparFixtures, fecharConexoes } from "./setup/helpers";

type Ctx = { usuarioId: string; perfil: "ADMIN" | "ADMIN_INTERNO" };

let admin: Ctx;
let interno: Ctx;
let clienteA: string;
let clienteB: string;
const ids = {} as Record<"portalA" | "externoA" | "externoABloqueadoAntes" | "externoB" | "prestador" | "portalB", string>;

async function situacao(id: string) {
  return ownerDb.usuario.findUniqueOrThrow({ where: { id }, select: { ativo: true, bloqueadoComCliente: true } });
}

beforeEach(async () => {
  await limparFixtures();
  const a = await ownerDb.usuario.create({ data: { nome: "Talita bloqueio", email: "talita.bloqueio@teste.local", perfil: "ADMIN" } });
  const i = await ownerDb.usuario.create({ data: { nome: "Interno bloqueio", email: "interno.bloqueio@teste.local", perfil: "ADMIN_INTERNO" } });
  admin = { usuarioId: a.id, perfil: "ADMIN" };
  interno = { usuarioId: i.id, perfil: "ADMIN_INTERNO" };

  clienteA = (await ownerDb.cliente.create({ data: { razaoSocial: "Empresa A Bloqueio", cnpj: "20000000000101", segmento: "Indústria", origemContato: "Indicação" } })).id;
  clienteB = (await ownerDb.cliente.create({ data: { razaoSocial: "Empresa B Bloqueio", cnpj: "20000000000102", segmento: "Indústria", origemContato: "Indicação" } })).id;
  const pessoaA1 = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: clienteA, nome: "Pessoa A1" } });
  const pessoaA2 = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: clienteA, nome: "Pessoa A2" } });
  const pessoaB = await ownerDb.pessoaEnvolvida.create({ data: { clienteId: clienteB, nome: "Pessoa B" } });
  const laboratorio = await ownerDb.prestador.create({ data: { nome: "Laboratório do bloqueio" } });

  const criar = async (email: string, dados: Record<string, unknown>) =>
    (await ownerDb.usuario.create({ data: { nome: email, email: `${email}@teste.local`, senhaHash: "x", perfil: "ADMIN_EXTERNO", ...dados } })).id;
  ids.portalA = await criar("portal.a", { perfil: "CLIENTE", clienteId: clienteA });
  ids.externoA = await criar("externo.a", { pessoaEnvolvidaId: pessoaA1.id });
  ids.externoABloqueadoAntes = await criar("externo.a.antes", { pessoaEnvolvidaId: pessoaA2.id, ativo: false });
  ids.externoB = await criar("externo.b", { pessoaEnvolvidaId: pessoaB.id });
  ids.prestador = await criar("prestador", { prestadorId: laboratorio.id });
  ids.portalB = await criar("portal.b", { perfil: "CLIENTE", clienteId: clienteB });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("desativar o cliente bloqueando os acessos da empresa", () => {
  it("bloqueia e marca só o portal e os externos ativos da empresa, na mesma operação", async () => {
    expect(await contarAcessosDaEmpresa(admin, clienteA)).toEqual({ ativos: 2, bloqueadosComCliente: 0 });

    expect(await definirAtivo(admin, "cliente", clienteA, false, { acessosDaEmpresa: true })).toEqual({ sucesso: true });

    expect(await situacao(ids.portalA)).toEqual({ ativo: false, bloqueadoComCliente: true });
    expect(await situacao(ids.externoA)).toEqual({ ativo: false, bloqueadoComCliente: true });
    // Já estava bloqueado: não ganha a marca e não volta na reativação.
    expect(await situacao(ids.externoABloqueadoAntes)).toEqual({ ativo: false, bloqueadoComCliente: false });
    for (const intocado of [ids.externoB, ids.prestador, ids.portalB, interno.usuarioId, admin.usuarioId]) {
      expect(await situacao(intocado)).toEqual({ ativo: true, bloqueadoComCliente: false });
    }
    const bloqueado = await ownerDb.usuario.findUniqueOrThrow({ where: { id: ids.portalA } });
    expect(bloqueado.desativadoPor).toBe(admin.usuarioId);
    expect(bloqueado.desativadoEm).not.toBeNull();
    // A sessão aberta não volta a valer na reativação.
    expect(bloqueado.versaoSessao).toBe(1);
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { id: ids.externoB } })).versaoSessao).toBe(0);
    expect(await contarAcessosDaEmpresa(admin, clienteA)).toEqual({ ativos: 0, bloqueadosComCliente: 2 });
  });

  it("sem a opção, desativar o cliente não muda nenhum acesso (comportamento anterior)", async () => {
    await definirAtivo(admin, "cliente", clienteA, false);
    expect(await situacao(ids.portalA)).toEqual({ ativo: true, bloqueadoComCliente: false });
    expect(await situacao(ids.externoA)).toEqual({ ativo: true, bloqueadoComCliente: false });
  });

  it("reativar com a opção devolve só os acessos bloqueados junto", async () => {
    await definirAtivo(admin, "cliente", clienteA, false, { acessosDaEmpresa: true });
    expect(await definirAtivo(admin, "cliente", clienteA, true, { acessosDaEmpresa: true })).toEqual({ sucesso: true });

    expect(await situacao(ids.portalA)).toEqual({ ativo: true, bloqueadoComCliente: false });
    expect(await situacao(ids.externoA)).toEqual({ ativo: true, bloqueadoComCliente: false });
    expect(await situacao(ids.externoABloqueadoAntes)).toEqual({ ativo: false, bloqueadoComCliente: false });
    const devolvido = await ownerDb.usuario.findUniqueOrThrow({ where: { id: ids.portalA } });
    expect(devolvido.desativadoEm).toBeNull();
  });

  it("reativar sem a opção mantém os acessos bloqueados e tira a marca", async () => {
    await definirAtivo(admin, "cliente", clienteA, false, { acessosDaEmpresa: true });
    await definirAtivo(admin, "cliente", clienteA, true);

    expect(await situacao(ids.portalA)).toEqual({ ativo: false, bloqueadoComCliente: false });
    expect(await situacao(ids.externoA)).toEqual({ ativo: false, bloqueadoComCliente: false });
  });
});

describe("acessos com o cliente desativado", () => {
  it("desbloquear é recusado na ficha e em Usuários; bloquear é permitido", async () => {
    await definirAtivo(admin, "cliente", clienteA, false, { acessosDaEmpresa: true });

    expect(await definirAcessoClienteAtivo(clienteA, ids.portalA, true)).toEqual({ sucesso: false, motivo: "cliente_desativado" });
    expect(await definirAtivo(admin, "usuario", ids.portalA, true)).toEqual({ sucesso: false, motivo: "cliente_desativado" });
    expect(await definirAtivo(admin, "usuario", ids.externoA, true)).toEqual({ sucesso: false, motivo: "cliente_desativado" });
    expect(await situacao(ids.portalA)).toEqual({ ativo: false, bloqueadoComCliente: true });

    // Bloquear à mão (mesmo já inativo) tira o usuário da reativação automática.
    expect(await definirAtivo(admin, "usuario", ids.externoA, false)).toEqual({ sucesso: true });
    await definirAtivo(admin, "cliente", clienteA, true, { acessosDaEmpresa: true });
    expect(await situacao(ids.externoA)).toEqual({ ativo: false, bloqueadoComCliente: false });
    expect(await situacao(ids.portalA)).toEqual({ ativo: true, bloqueadoComCliente: false });
  });

  it("com o cliente ativo, bloquear e desbloquear na ficha funcionam e não deixam marca", async () => {
    expect(await definirAcessoClienteAtivo(clienteA, ids.portalA, false)).toEqual({ sucesso: true });
    expect(await situacao(ids.portalA)).toEqual({ ativo: false, bloqueadoComCliente: false });
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { id: ids.portalA } })).versaoSessao).toBe(1);
    expect(await definirAcessoClienteAtivo(clienteA, ids.portalA, true)).toEqual({ sucesso: true });
    expect(await situacao(ids.portalA)).toEqual({ ativo: true, bloqueadoComCliente: false });
  });

  it("a ficha não mexe em acesso de outro cliente", async () => {
    expect(await definirAcessoClienteAtivo(clienteA, ids.portalB, false)).toEqual({ sucesso: false, motivo: "acesso_nao_encontrado" });
    expect(await situacao(ids.portalB)).toEqual({ ativo: true, bloqueadoComCliente: false });
  });
});

describe("permissão", () => {
  it("só a administração desativa bloqueando os acessos e vê as contagens", async () => {
    expect(await definirAtivo(interno, "cliente", clienteA, false, { acessosDaEmpresa: true })).toEqual({ sucesso: false, motivo: "sem_permissao" });
    expect(await contarAcessosDaEmpresa(interno, clienteA)).toEqual({ ativos: 0, bloqueadosComCliente: 0 });
    expect(await situacao(ids.portalA)).toEqual({ ativo: true, bloqueadoComCliente: false });
    expect((await ownerDb.cliente.findUniqueOrThrow({ where: { id: clienteA } })).ativo).toBe(true);
  });
});
