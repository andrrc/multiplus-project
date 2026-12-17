/**
 * Caixa de avisos alinhada ao protótipo `colaborador-interno/08-avisos`: resultado do pedido de conclusão, motivo fora da
 * mensagem, hora curta por grupo, destino seguro ao abrir e tipos do filtro conforme o perfil.
 */
import { describe, expect, it } from "vitest";
import { destinoDoAviso, mensagemSemMotivo, resultadoDaConclusao } from "@/lib/avisos-contexto";
import { quandoDoAviso } from "@/lib/avisos-agrupamento";
import { filtrarAvisos, opcoesTipoAviso } from "@/lib/avisos-filtro";

describe("resultado do pedido de conclusão", () => {
  it("a chave da decisão diz se foi confirmada ou não", () => {
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", "solicitacao-conclusao:abc:aprovada")).toBe("confirmada");
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", "solicitacao-conclusao:abc:rejeitada")).toBe("rejeitada");
  });

  it("o pedido ainda pendente, outro evento ou chave estranha não têm resultado", () => {
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", null)).toBeNull();
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", "solicitacao-conclusao:abc")).toBeNull();
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", "outra:abc:aprovada")).toBeNull();
    expect(resultadoDaConclusao("NOVO_COMENTARIO", "solicitacao-conclusao:abc:aprovada")).toBeNull();
  });

  it("reconhece as decisões gravadas com o destinatário na chave", () => {
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", "solicitacao-conclusao:pedido:aprovada:pessoa")).toBe("confirmada");
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", "solicitacao-conclusao:pedido:rejeitada:pessoa")).toBe("rejeitada");
    expect(resultadoDaConclusao("CONCLUSAO_SOLICITADA", "solicitacao-conclusao:pedido:pendente:pessoa")).toBeNull();
  });

  it("o motivo sai do fim da mensagem só quando está lá", () => {
    const mensagem = "Talita não confirmou a conclusão de tarefa Laudo. Comentário: Falta a assinatura.";
    expect(mensagemSemMotivo(mensagem, "Falta a assinatura.")).toBe("Talita não confirmou a conclusão de tarefa Laudo.");
    expect(mensagemSemMotivo(mensagem, "Outro motivo")).toBe(mensagem);
    expect(mensagemSemMotivo(mensagem, null)).toBe(mensagem);
  });
});

describe("hora curta do aviso", () => {
  // 12/12/2026, 15:00 em Brasília (sábado).
  const agora = new Date("2026-12-12T18:00:00.000Z");

  it("hoje e ontem mostram a hora de Brasília", () => {
    expect(quandoDoAviso(new Date("2026-12-12T17:20:00.000Z"), agora)).toBe("14:20");
    expect(quandoDoAviso(new Date("2026-12-12T02:30:00.000Z"), agora)).toBe("23:30"); // 23h30 de ontem em Brasília
  });

  it("nesta semana mostra o dia da semana e a data; antes, só a data", () => {
    expect(quandoDoAviso(new Date("2026-12-09T13:00:00.000Z"), agora)).toBe("qua, 09/12");
    expect(quandoDoAviso(new Date("2026-11-29T13:00:00.000Z"), agora)).toBe("29/11");
  });

  it("de outro ano, a data leva o ano", () => {
    expect(quandoDoAviso(new Date("2025-12-01T13:00:00.000Z"), agora)).toBe("01/12/2025");
  });
});

describe("destino ao abrir o aviso", () => {
  it("caminho do sistema é seguido", () => {
    expect(destinoDoAviso("/subtarefas?conclusao=1#solicitacao-1", "/minhas-notificacoes")).toBe("/subtarefas?conclusao=1#solicitacao-1");
  });

  it("outro domínio, endereço vazio ou ausente volta para a caixa", () => {
    for (const url of ["//exemplo.com", "/\\exemplo.com", "https://exemplo.com", "javascript:alert(1)", "", null, undefined]) {
      expect(destinoDoAviso(url, "/minhas-notificacoes")).toBe("/minhas-notificacoes");
    }
  });
});

describe("tipos do filtro por perfil", () => {
  const valores = (perfil: Parameters<typeof opcoesTipoAviso>[0]) => opcoesTipoAviso(perfil).map((opcao) => opcao.valor);

  it("o interno não vê tipos só da administração nem os que vão só por e-mail", () => {
    const interno = valores("ADMIN_INTERNO");
    expect(interno).toEqual(["ATRIBUICAO_RECEBIDA", "PRAZO_PROXIMO", "PRAZO_VENCIDO", "ATRASO_NA_EQUIPE", "COBRANCA", "CONCLUSAO_SOLICITADA",
      "PEDIDO_PRAZO_RECEBIDO", "MENSAGEM_ITEM", "NOVO_COMENTARIO", "TAREFA_CANCELADA"]);
    expect(valores("ADMIN")).toContain("TAREFA_CONCLUIDA");
    expect(valores("ADMIN")).not.toContain("RESUMO_MENSAL");
  });

  it("tipo fora das opções do perfil é ignorado, sem esvaziar a lista", () => {
    const item = { id: "1", evento: "NOVO_COMENTARIO" as const, lida: false };
    const opcoes = opcoesTipoAviso("ADMIN_INTERNO");
    const { visiveis, tipo } = filtrarAvisos([item], { tipo: "TAREFA_CONCLUIDA" }, opcoes);
    expect(tipo).toBe("");
    expect(visiveis).toHaveLength(1);
    expect(filtrarAvisos([item], { tipo: "NOVO_COMENTARIO" }, opcoes).tipo).toBe("NOVO_COMENTARIO");
  });

  it("separa devoluções e confirmações do externo, inclusive ao filtrar por não lidos", () => {
    const confirmada = { evento: "CONCLUSAO_SOLICITADA", resultado: "confirmada", lida: false } as const;
    const rejeitada = { evento: "CONCLUSAO_SOLICITADA", resultado: "rejeitada", lida: true } as const;
    const outro = { evento: "COBRANCA", lida: false } as const;
    const itens = [confirmada, rejeitada, outro];
    const opcoes = opcoesTipoAviso("ADMIN_EXTERNO");
    expect(filtrarAvisos(itens, { tipo: "CONCLUSAO_CONFIRMADA" }, opcoes).visiveis).toEqual([confirmada]);
    expect(filtrarAvisos(itens, { tipo: "CONCLUSAO_DEVOLVIDA" }, opcoes).visiveis).toEqual([rejeitada]);
    expect(filtrarAvisos(itens, { tipo: "CONCLUSAO_DEVOLVIDA", lidos: "nao" }, opcoes).visiveis).toEqual([]);
    expect(filtrarAvisos(itens, { tipo: "CONCLUSAO_SOLICITADA" }, opcoes).visiveis).toEqual([confirmada, rejeitada]);
    expect(filtrarAvisos(itens, { tipo: "CONCLUSAO_CONFIRMADA" }, opcoesTipoAviso("ADMIN_INTERNO")).visiveis).toEqual(itens);
  });
});
