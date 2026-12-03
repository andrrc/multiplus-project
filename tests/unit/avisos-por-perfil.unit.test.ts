/** Fase 6.3: lista única de avisos por perfil (src/lib/avisos-por-perfil.ts). */
import { describe, expect, it } from "vitest";
import { EventoNotificacao } from "@prisma/client";
import {
  AVISOS, avisosDoPerfil, avisoValeParaPerfil, campoDaPreferencia, EVENTOS_NA_ORDEM, perfilTemCaixaDeAvisos,
} from "@/lib/avisos-por-perfil";

describe("lista única de avisos por perfil", () => {
  it("cobre todos os eventos, cada um uma vez, com rótulo e descrição", () => {
    expect([...EVENTOS_NA_ORDEM].sort()).toEqual(Object.values(EventoNotificacao).sort());
    for (const evento of EVENTOS_NA_ORDEM) {
      expect(AVISOS[evento].rotulo).not.toBe("");
      expect(AVISOS[evento].descricao).not.toBe("");
      expect(AVISOS[evento].perfis.length).toBeGreaterThan(0);
    }
  });

  it("o cliente vê comentário, conclusão de tarefa e projeto e resumo mensal", () => {
    expect(avisosDoPerfil("CLIENTE")).toEqual(["NOVO_COMENTARIO", "TAREFA_CONCLUIDA", "PROJETO_CONCLUIDO", "RESUMO_MENSAL"]);
    expect(AVISOS.RESUMO_MENSAL).toMatchObject({ perfis: ["ADMIN", "CLIENTE"], somenteEmail: true });
    for (const evento of ["PRAZO_PROXIMO", "PRAZO_VENCIDO", "COBRANCA", "MENSAGEM_ITEM", "TAREFA_CANCELADA", "PEDIDO_PRAZO_RECEBIDO", "PEDIDO_PRAZO_RESPONDIDO"] as const) {
      expect(avisoValeParaPerfil(evento, "CLIENTE")).toBe(false);
    }
  });

  it("segue quem cada disparo alcança", () => {
    expect(AVISOS.PEDIDO_PRAZO_RECEBIDO.perfis).toEqual(["ADMIN", "ADMIN_INTERNO"]);
    expect(AVISOS.PEDIDO_PRAZO_RESPONDIDO.perfis).toEqual(["ADMIN_EXTERNO"]);
    // O externo não lê comentários desde a 4c, e conclusões de tarefa e projeto vão só à administração e ao cliente.
    expect(avisoValeParaPerfil("NOVO_COMENTARIO", "ADMIN_EXTERNO")).toBe(false);
    expect(avisoValeParaPerfil("TAREFA_CONCLUIDA", "ADMIN_INTERNO")).toBe(false);
    expect(avisoValeParaPerfil("PROJETO_CONCLUIDO", "ADMIN_EXTERNO")).toBe(false);
    expect(avisosDoPerfil("ADMIN")).not.toContain("PEDIDO_PRAZO_RESPONDIDO");
  });

  it("o cliente não tem caixa de avisos; o nome do campo junta canal, perfil e aviso", () => {
    expect(perfilTemCaixaDeAvisos("CLIENTE")).toBe(false);
    expect(perfilTemCaixaDeAvisos("ADMIN_EXTERNO")).toBe(true);
    expect(campoDaPreferencia("inApp", "ADMIN_INTERNO", "COBRANCA")).toBe("inApp:ADMIN_INTERNO:COBRANCA");
  });
});
