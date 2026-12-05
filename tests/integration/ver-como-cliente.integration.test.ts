/**
 * Fase 5.5 — "Ver como o cliente" (docs/analises/fase5-5-ver-como-cliente.md).
 * - A transação de leitura nasce somente leitura no banco.
 * - Só ADMIN abre a visão, que lê como um usuário CLIENTE ativo da própria empresa e mostra o mesmo que o cliente vê.
 * - Cada abertura grava um registro, que só ADMIN lê, com administradora e data vindas da sessão.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comContextoDeUsuario } from "@/lib/prisma-app";
import { carregarPainelPortal, carregarProjetosPortal } from "@/lib/portal-cliente";
import { montarRelatorioCliente } from "@/lib/relatorio-cliente";
import { abrirVisaoDoCliente, ultimaVisualizacao, visaoDisponivel } from "@/lib/ver-como-cliente";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const dadosCliente = { segmento: "Teste", origemContato: "Teste" };

let admin: ContextoUsuario;
let interno: ContextoUsuario;
let clienteA: ContextoUsuario;
let empresaA: string;
let empresaSemAcesso: string;
let empresaBloqueada: string;
let empresaB: string;
let usuarioClienteB: string;

beforeAll(async () => {
  await limparFixtures();
  const criar = async (perfil: ContextoUsuario["perfil"], nome: string, extra: Record<string, unknown> = {}) => {
    const usuario = await ownerDb.usuario.create({ data: { nome, email: `${nome.toLowerCase().replace(/\W+/g, "-")}@visao.teste.local`, perfil, ...extra } });
    return { usuarioId: usuario.id, perfil };
  };
  empresaA = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Indústria Alfa" } })).id;
  empresaB = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa Beta" } })).id;
  empresaSemAcesso = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa sem acesso" } })).id;
  empresaBloqueada = (await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa bloqueada" } })).id;

  admin = await criar("ADMIN", "Talita Admin");
  interno = await criar("ADMIN_INTERNO", "Interno Visão");
  clienteA = await criar("CLIENTE", "Marcos Lima", { clienteId: empresaA, criadoEm: new Date("2026-01-01T00:00:00Z") });
  // Um segundo usuário da mesma empresa, mais novo: a visão usa o mais antigo, e os dois veem o mesmo portal.
  await criar("CLIENTE", "Joana Lima", { clienteId: empresaA, criadoEm: new Date("2026-06-01T00:00:00Z") });
  usuarioClienteB = (await criar("CLIENTE", "Cliente Beta", { clienteId: empresaB })).usuarioId;
  await criar("CLIENTE", "Cliente Bloqueado", { clienteId: empresaBloqueada, ativo: false });

  const projeto = await ownerDb.projeto.create({ data: { clienteId: empresaA, nome: "Renovação da licença", status: "EM_ANDAMENTO" } });
  await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Laudos de efluentes", status: "AGUARDANDO_DOCUMENTO_CLIENTE", prazo: new Date(Date.now() - 5 * 86_400_000) } });
  await ownerDb.projeto.create({ data: { clienteId: empresaB, nome: "Projeto da Beta", status: "EM_ANDAMENTO" } });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("transação somente leitura", () => {
  it("recusa qualquer escrita no banco, mesmo de quem poderia gravar", async () => {
    await expect(comContextoDeUsuario({ ...admin, somenteLeitura: true }, (tx) =>
      tx.cliente.update({ where: { id: empresaA }, data: { segmento: "Alterado" } }),
    )).rejects.toThrow(/read-only transaction/);
    expect((await ownerDb.cliente.findUniqueOrThrow({ where: { id: empresaA } })).segmento).toBe("Teste");
    // A leitura continua funcionando.
    await expect(comContextoDeUsuario({ ...admin, somenteLeitura: true }, (tx) => tx.cliente.count())).resolves.toBeGreaterThan(0);
  });
});

describe("abrir a visão", () => {
  it("ADMIN lê como o usuário cliente mais antigo da empresa, em modo somente leitura, e o registro é gravado", async () => {
    const visao = await abrirVisaoDoCliente(admin, empresaA, "PAINEL");
    expect(visao).toMatchObject({
      situacao: "ok",
      empresa: { id: empresaA, nome: "Indústria Alfa" },
      leitura: { usuarioId: clienteA.usuarioId, perfil: "CLIENTE", somenteLeitura: true },
      geradoPor: "Talita Admin (Múltiplus)",
    });
    const registros = await ownerDb.visualizacaoComoCliente.findMany({ where: { clienteId: empresaA } });
    expect(registros).toEqual([expect.objectContaining({ administradorId: admin.usuarioId, usuarioClienteId: clienteA.usuarioId, pagina: "PAINEL" })]);
  });

  it("a visão mostra o mesmo Painel, os mesmos Projetos e o mesmo relatório que o cliente vê", async () => {
    const visao = await abrirVisaoDoCliente(admin, empresaA, "PAINEL");
    if (visao.situacao !== "ok") throw new Error("Visão indisponível.");
    const [pelaVisao, peloCliente] = await Promise.all([carregarPainelPortal(visao.leitura), carregarPainelPortal(clienteA)]);
    expect(pelaVisao.projetos.map((p) => p.nome)).toEqual(["Renovação da licença"]);
    expect(pelaVisao.projetos.map((p) => p.id)).toEqual(peloCliente.projetos.map((p) => p.id));
    expect(pelaVisao.blocos?.situacao).toEqual(peloCliente.blocos?.situacao);
    expect(pelaVisao.blocos?.pendencias.map((p) => p.nome)).toEqual(["Laudos de efluentes"]);
    expect((await carregarProjetosPortal(visao.leitura)).projetos.map((p) => p.nome)).toEqual(["Renovação da licença"]);

    const relatorio = await montarRelatorioCliente(visao.leitura, { periodo: "mes-atual", secoes: ["situacao", "projetos"], geradoPor: visao.geradoPor });
    expect(relatorio).toMatchObject({ situacao: "ok", relatorio: { empresa: "Indústria Alfa", geradoPor: "Talita Admin (Múltiplus)" } });
  });

  it("empresa sem usuário cliente, com o acesso bloqueado ou desativada não abre e não grava registro", async () => {
    expect(await abrirVisaoDoCliente(admin, empresaSemAcesso, "PAINEL")).toEqual({ situacao: "sem-acesso", empresa: { id: empresaSemAcesso, nome: "Empresa sem acesso" } });
    expect((await abrirVisaoDoCliente(admin, empresaBloqueada, "PAINEL")).situacao).toBe("sem-acesso");
    expect(await abrirVisaoDoCliente(admin, "cliente-inventado", "PAINEL")).toEqual({ situacao: "inexistente" });
    expect(await visaoDisponivel(admin, empresaSemAcesso)).toBe(false);
    expect(await visaoDisponivel(admin, empresaBloqueada)).toBe(false);
    expect(await visaoDisponivel(admin, empresaA)).toBe(true);

    await ownerDb.cliente.update({ where: { id: empresaB }, data: { ativo: false } });
    try {
      expect((await abrirVisaoDoCliente(admin, empresaB, "PAINEL")).situacao).toBe("sem-acesso");
    } finally {
      await ownerDb.cliente.update({ where: { id: empresaB }, data: { ativo: true } });
    }
    expect(await ownerDb.visualizacaoComoCliente.count({ where: { clienteId: { in: [empresaSemAcesso, empresaBloqueada, empresaB] } } })).toBe(0);
  });

  it("outros perfis não abrem a visão nem consultam a última visualização", async () => {
    await expect(abrirVisaoDoCliente(interno, empresaA, "PAINEL")).rejects.toThrow("Visão do cliente restrita à administração.");
    await expect(abrirVisaoDoCliente(clienteA, empresaA, "PAINEL")).rejects.toThrow("Visão do cliente restrita à administração.");
    await expect(visaoDisponivel(interno, empresaA)).rejects.toThrow();
    await expect(ultimaVisualizacao(clienteA, empresaA)).rejects.toThrow();
  });

  it("a visão não muda o último acesso do usuário cliente", async () => {
    const antes = (await ownerDb.usuario.findUniqueOrThrow({ where: { id: clienteA.usuarioId } })).ultimoAcessoEm;
    const visao = await abrirVisaoDoCliente(admin, empresaA, "PROJETOS");
    if (visao.situacao !== "ok") throw new Error("Visão indisponível.");
    await carregarPainelPortal(visao.leitura);
    expect((await ownerDb.usuario.findUniqueOrThrow({ where: { id: clienteA.usuarioId } })).ultimoAcessoEm).toEqual(antes);
  });
});

describe("registro das visualizações", () => {
  it("a ficha mostra a última visualização, com o nome de quem viu", async () => {
    await abrirVisaoDoCliente(admin, empresaA, "RELATORIOS");
    expect(await ultimaVisualizacao(admin, empresaA)).toMatchObject({ administrador: { nome: "Talita Admin" } });
    expect(await ultimaVisualizacao(admin, empresaSemAcesso)).toBeNull();
  });

  it("administradora e data vêm da sessão, e o usuário usado precisa ser cliente da mesma empresa", async () => {
    const criado = await comoUsuario(admin, (tx) => tx.visualizacaoComoCliente.create({
      data: { administradorId: interno.usuarioId, clienteId: empresaA, usuarioClienteId: clienteA.usuarioId, pagina: "PAINEL", criadoEm: new Date("2000-01-01T00:00:00Z") },
    }));
    expect(criado.administradorId).toBe(admin.usuarioId);
    expect(criado.criadoEm.getUTCFullYear()).toBeGreaterThan(2000);
    await expect(comoUsuario(admin, (tx) => tx.visualizacaoComoCliente.create({
      data: { administradorId: admin.usuarioId, clienteId: empresaA, usuarioClienteId: usuarioClienteB, pagina: "PAINEL" },
    }))).rejects.toThrow(/cliente da mesma empresa/);
    await expect(comoUsuario(admin, (tx) => tx.visualizacaoComoCliente.create({
      data: { administradorId: admin.usuarioId, clienteId: empresaA, usuarioClienteId: clienteA.usuarioId, pagina: "OUTRA" },
    }))).rejects.toThrow();
  });

  it("só ADMIN lê e grava; ninguém altera nem apaga", async () => {
    expect(await comoUsuario(admin, (tx) => tx.visualizacaoComoCliente.count())).toBeGreaterThan(0);
    for (const outro of [interno, clienteA]) {
      expect(await comoUsuario(outro, (tx) => tx.visualizacaoComoCliente.count())).toBe(0);
      await expect(comoUsuario(outro, (tx) => tx.visualizacaoComoCliente.create({
        data: { administradorId: outro.usuarioId, clienteId: empresaA, usuarioClienteId: clienteA.usuarioId, pagina: "PAINEL" },
      }))).rejects.toThrow();
    }
    await expect(comoUsuario(admin, (tx) => tx.visualizacaoComoCliente.updateMany({ data: { pagina: "PROJETOS" } }))).rejects.toThrow(/permission denied/);
    await expect(comoUsuario(admin, (tx) => tx.visualizacaoComoCliente.deleteMany())).rejects.toThrow(/permission denied/);
  });
});
