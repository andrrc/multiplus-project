import { describe, expect, it } from "vitest";
import {
  ERRO_TEXTO_MENSAGEM, LIMITE_TEXTO_MENSAGEM, rotaDaConversa, textoDoAvisoDeMensagem, validarTextoMensagem,
} from "@/lib/mensagens-item-regras";

describe("texto da mensagem", () => {
  it("tira os espaços das pontas e aceita até 2.000 caracteres", () => {
    expect(validarTextoMensagem("  Preciso de ajuda.\n")).toBe("Preciso de ajuda.");
    expect(validarTextoMensagem("a".repeat(LIMITE_TEXTO_MENSAGEM))).toHaveLength(LIMITE_TEXTO_MENSAGEM);
  });

  it("recusa texto vazio, só espaços e acima do limite", () => {
    for (const texto of ["", "   ", "\n\t "]) expect(() => validarTextoMensagem(texto)).toThrow(ERRO_TEXTO_MENSAGEM);
    expect(() => validarTextoMensagem("a".repeat(LIMITE_TEXTO_MENSAGEM + 1))).toThrow(ERRO_TEXTO_MENSAGEM);
  });

  it("conta caracteres e não bytes, como o banco", () => {
    expect(validarTextoMensagem("ã".repeat(LIMITE_TEXTO_MENSAGEM))).toHaveLength(LIMITE_TEXTO_MENSAGEM);
    expect(validarTextoMensagem("😀".repeat(LIMITE_TEXTO_MENSAGEM))).toHaveLength(LIMITE_TEXTO_MENSAGEM * 2);
  });
});

describe("rota da conversa", () => {
  it("leva a administração à tela de tarefa e os demais à do colaborador, com a âncora do item", () => {
    expect(rotaDaConversa("ADMIN", "t1", null)).toBe("/tarefas/t1#mensagens-t1");
    expect(rotaDaConversa("ADMIN_INTERNO", "t1", "s1")).toBe("/minhas-tarefas/t1?subtarefa=s1#mensagens-s1");
    expect(rotaDaConversa("ADMIN_EXTERNO", "t 1", null)).toBe("/minhas-tarefas/t%201#mensagens-t%201");
  });
});

describe("aviso de mensagem", () => {
  it("não leva o texto da mensagem, só o item e o convite para abrir", () => {
    const aviso = textoDoAvisoDeMensagem("Vistoria mensal", true);
    expect(aviso).toEqual({
      titulo: "Nova mensagem do colaborador",
      mensagem: "Há uma nova mensagem em “Vistoria mensal”. Abra o item para ler e responder.",
    });
    expect(textoDoAvisoDeMensagem("Vistoria mensal", false).titulo).toBe("Nova mensagem da Múltiplus");
    expect(textoDoAvisoDeMensagem("Vistoria mensal", false).mensagem).not.toContain("responder");
  });
});
