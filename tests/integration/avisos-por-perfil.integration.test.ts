/**
 * Fase 6.3 (docs/analises/fase6-avisos-e-preferencias.md): cada perfil lê só as preferências do próprio perfil ("Avisos que você
 * recebe"), só a administração altera, a tabela única grava tudo de uma vez sem tocar no que não se aplica, e o envio respeita a
 * lista única (perfil fora dela não recebe, nem com a preferência ligada).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EventoNotificacao, type PreferenciaNotificacao } from "@prisma/client";

vi.mock("@/lib/email", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/email")>();
  return { ...mod, enviarEmail: vi.fn(async () => {}) };
});

import { enviarEmail } from "@/lib/email";
import { avisosDoPerfil, campoDaPreferencia, PERFIS_DE_AVISO } from "@/lib/avisos-por-perfil";
import { atualizarPreferenciasNotificacao, dispararEventoNotificacao, listarAvisosQueVoceRecebe } from "@/lib/notificacoes";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

let originais: PreferenciaNotificacao[] = [];
const ctx: Partial<Record<ContextoUsuario["perfil"], ContextoUsuario>> = {};
const de = (perfil: ContextoUsuario["perfil"]) => ctx[perfil] as ContextoUsuario;

beforeAll(async () => {
  await limparFixtures();
  originais = await ownerDb.preferenciaNotificacao.findMany();
  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa dos avisos", segmento: "Teste", origemContato: "Teste" } });
  for (const perfil of PERFIS_DE_AVISO) {
    const { id } = await ownerDb.usuario.create({ data: {
      nome: `Pessoa ${perfil}`, perfil, email: `${perfil.toLowerCase()}@avisos-por-perfil.teste`,
      ...(perfil === "CLIENTE" ? { clienteId: empresa.id } : {}),
    } });
    ctx[perfil] = { usuarioId: id, perfil };
  }
});

beforeEach(async () => {
  await ownerDb.notificacao.deleteMany();
  vi.clearAllMocks();
  // Tudo ligado, inclusive onde o aviso não se aplica, para o teste ver que a lista única decide.
  await ownerDb.preferenciaNotificacao.updateMany({ where: { evento: { not: "RESUMO_MENSAL" } }, data: { email: true, inApp: true } });
  await ownerDb.preferenciaNotificacao.updateMany({ where: { evento: "RESUMO_MENSAL", perfil: { in: ["ADMIN", "CLIENTE"] } }, data: { email: true } });
});

afterAll(async () => {
  for (const p of originais) {
    await ownerDb.preferenciaNotificacao.update({ where: { id: p.id }, data: { email: p.email, inApp: p.inApp } });
  }
  await ownerDb.notificacao.deleteMany();
  await limparFixtures();
  await fecharConexoes();
});

describe("leitura das preferências pelo RLS", () => {
  it("cada perfil lê só as do próprio perfil; a administração lê todas", async () => {
    const total = await ownerDb.preferenciaNotificacao.count();
    expect(await comoUsuario(de("ADMIN"), (tx) => tx.preferenciaNotificacao.count())).toBe(total);
    for (const perfil of ["ADMIN_INTERNO", "ADMIN_EXTERNO", "CLIENTE"] as const) {
      const lidas = await comoUsuario(de(perfil), (tx) => tx.preferenciaNotificacao.findMany({ select: { perfil: true } }));
      expect(lidas.length).toBeGreaterThan(0);
      expect(new Set(lidas.map((l) => l.perfil))).toEqual(new Set([perfil]));
    }
  });

  it("só a administração altera, nem direto na tabela", async () => {
    for (const perfil of ["ADMIN_INTERNO", "ADMIN_EXTERNO", "CLIENTE"] as const) {
      expect(await comoUsuario(de(perfil), (tx) => tx.preferenciaNotificacao.updateMany({ where: { perfil }, data: { email: false } }))).toEqual({ count: 0 });
      await expect(atualizarPreferenciasNotificacao(de(perfil), new Set())).rejects.toThrow("Ação restrita ao Administrador.");
    }
    expect(await ownerDb.preferenciaNotificacao.count({ where: { evento: { not: "RESUMO_MENSAL" }, email: false } })).toBe(0);
    expect(await ownerDb.preferenciaNotificacao.count({ where: { evento: "RESUMO_MENSAL", email: true } })).toBe(2);
  });
});

describe("Avisos que você recebe", () => {
  it("mostra só os avisos do perfil, com os canais configurados", async () => {
    await ownerDb.preferenciaNotificacao.update({ where: { perfil_evento: { perfil: "ADMIN_EXTERNO", evento: "PRAZO_VENCIDO" } }, data: { email: false, inApp: true } });
    const { avisos, mostraSistema } = await listarAvisosQueVoceRecebe(de("ADMIN_EXTERNO"));
    expect(mostraSistema).toBe(true);
    expect(avisos.map((a) => a.evento)).toEqual(avisosDoPerfil("ADMIN_EXTERNO"));
    expect(avisos.find((a) => a.evento === "PRAZO_VENCIDO")).toMatchObject({ rotulo: "Prazo vencido", email: false, inApp: true });
  });

  it("o cliente vê só o e-mail, porque ainda não tem caixa de avisos", async () => {
    const { avisos, mostraSistema } = await listarAvisosQueVoceRecebe(de("CLIENTE"));
    expect(mostraSistema).toBe(false);
    expect(avisos.map((a) => a.evento)).toEqual(["NOVO_COMENTARIO", "TAREFA_CONCLUIDA", "PROJETO_CONCLUIDO", "RESUMO_MENSAL"]);
    expect(avisos.every((a) => a.email && !a.inApp)).toBe(true);
  });
});

describe("tabela única de Configurações", () => {
  it("grava todos os pares que se aplicam de uma vez e não toca nos que não se aplicam", async () => {
    const marcados = new Set([
      campoDaPreferencia("email", "ADMIN_EXTERNO", "PRAZO_VENCIDO"),
      campoDaPreferencia("inApp", "ADMIN", "COBRANCA"),
      campoDaPreferencia("email", "ADMIN", "RESUMO_MENSAL"),
      campoDaPreferencia("inApp", "ADMIN", "RESUMO_MENSAL"),
      // Par que não se aplica, enviado à mão: ignorado.
      campoDaPreferencia("email", "CLIENTE", "PRAZO_PROXIMO"),
    ]);
    await ownerDb.preferenciaNotificacao.update({ where: { perfil_evento: { perfil: "CLIENTE", evento: "PRAZO_PROXIMO" } }, data: { email: false, inApp: false } });

    const gravados = await atualizarPreferenciasNotificacao(de("ADMIN"), marcados);

    expect(gravados).toBe(PERFIS_DE_AVISO.reduce((soma, perfil) => soma + avisosDoPerfil(perfil).length, 0));
    const pref = (perfil: ContextoUsuario["perfil"], evento: EventoNotificacao) =>
      ownerDb.preferenciaNotificacao.findUniqueOrThrow({ where: { perfil_evento: { perfil, evento } }, select: { email: true, inApp: true } });
    expect(await pref("ADMIN_EXTERNO", "PRAZO_VENCIDO")).toEqual({ email: true, inApp: false });
    expect(await pref("ADMIN", "COBRANCA")).toEqual({ email: false, inApp: true });
    expect(await pref("ADMIN", "RESUMO_MENSAL")).toEqual({ email: true, inApp: false });
    expect(await pref("ADMIN_INTERNO", "ATRIBUICAO_RECEBIDA")).toEqual({ email: false, inApp: false });
    // Fora da lista: nem o par enviado à mão nem os demais mudam.
    expect(await pref("CLIENTE", "PRAZO_PROXIMO")).toEqual({ email: false, inApp: false });
    expect(await pref("ADMIN_EXTERNO", "NOVO_COMENTARIO")).toEqual({ email: true, inApp: true });
  });
});

describe("o envio segue a lista única", () => {
  it("perfil para o qual o aviso não se aplica não recebe, nem com a preferência ligada", async () => {
    const casos: Array<[EventoNotificacao, ContextoUsuario["perfil"]]> = [
      ["NOVO_COMENTARIO", "ADMIN_EXTERNO"],
      ["TAREFA_CONCLUIDA", "ADMIN_INTERNO"],
      ["PROJETO_CONCLUIDO", "ADMIN_EXTERNO"],
      ["PRAZO_PROXIMO", "CLIENTE"],
      ["ATRIBUICAO_RECEBIDA", "CLIENTE"],
      ["PEDIDO_PRAZO_RESPONDIDO", "ADMIN"],
    ];
    for (const [evento, perfil] of casos) {
      await dispararEventoNotificacao(evento, { titulo: "Teste", mensagem: "Teste", usuarioIds: [de(perfil).usuarioId] });
    }
    expect(await ownerDb.notificacao.count()).toBe(0);
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  it("perfil para o qual o aviso se aplica recebe pelos canais ligados", async () => {
    await dispararEventoNotificacao("NOVO_COMENTARIO", { titulo: "Teste", mensagem: "Teste", usuarioIds: [de("ADMIN_INTERNO").usuarioId, de("CLIENTE").usuarioId] });
    await dispararEventoNotificacao("PEDIDO_PRAZO_RESPONDIDO", { titulo: "Teste", mensagem: "Teste", usuarioIds: [de("ADMIN_EXTERNO").usuarioId] });
    expect(await ownerDb.notificacao.count()).toBe(3);
    expect(enviarEmail).toHaveBeenCalledTimes(3);
  });
});
