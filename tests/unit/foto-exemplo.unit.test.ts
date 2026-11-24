import { describe, expect, it } from "vitest";
import { chaveFotoExemploAoSalvar, detectarTipoImagemExemplo, gerarChaveFotoExemplo, LIMITE_FOTO_EXEMPLO_BYTES, validarFotoExemplo } from "@/lib/foto-exemplo";

describe("foto de exemplo do comprovante", () => {
  it("confere JPEG, PNG e WebP pelo conteúdo", () => {
    expect(detectarTipoImagemExemplo(new Uint8Array([0xff, 0xd8, 0xff, 0x00]))).toBe("image/jpeg");
    expect(detectarTipoImagemExemplo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectarTipoImagemExemplo(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(detectarTipoImagemExemplo(new Uint8Array([0x4d, 0x5a, 0, 0]))).toBeNull();
  });

  it("aceita até 10 MB e recusa arquivo vazio, acima do limite ou com conteúdo inválido", () => {
    expect(validarFotoExemplo(LIMITE_FOTO_EXEMPLO_BYTES, new Uint8Array([0xff, 0xd8, 0xff]))).toBe("image/jpeg");
    expect(() => validarFotoExemplo(0, new Uint8Array())).toThrow("A foto está vazia.");
    expect(() => validarFotoExemplo(LIMITE_FOTO_EXEMPLO_BYTES + 1, new Uint8Array([0xff, 0xd8, 0xff]))).toThrow("no máximo 10 MB");
    expect(() => validarFotoExemplo(4, new Uint8Array([0x4d, 0x5a, 0, 0]))).toThrow("JPEG, PNG ou WebP");
  });

  it("gera uma chave do servidor com UUID e extensão derivada dos bytes", () => {
    expect(gerarChaveFotoExemplo("image/jpeg")).toMatch(/^exemplos\/[0-9a-f-]{36}\.jpg$/);
    expect(gerarChaveFotoExemplo("image/png")).toMatch(/^exemplos\/[0-9a-f-]{36}\.png$/);
    expect(gerarChaveFotoExemplo("image/webp")).toMatch(/^exemplos\/[0-9a-f-]{36}\.webp$/);
  });

  it("mantém a foto ao desmarcar o comprovante e só remove com exigência ligada", () => {
    expect(chaveFotoExemploAoSalvar({ comprovanteExigido: false, chaveAtual: "exemplos/atual.jpg", novaChave: "exemplos/nova.jpg", remover: true })).toBe("exemplos/atual.jpg");
    expect(chaveFotoExemploAoSalvar({ comprovanteExigido: true, chaveAtual: "exemplos/atual.jpg", novaChave: "exemplos/nova.jpg" })).toBe("exemplos/nova.jpg");
    expect(chaveFotoExemploAoSalvar({ comprovanteExigido: true, chaveAtual: "exemplos/atual.jpg", remover: true })).toBeNull();
  });
});
