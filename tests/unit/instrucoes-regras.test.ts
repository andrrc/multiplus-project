import { describe, expect, it } from "vitest";
import { lerModeloParaCadastro, linkWhatsApp, modeloPodeAbrirNoNavegador, urlDeIncorporacao, urlHttps, validarTituloModelo } from "@/lib/instrucoes-regras";

const idVideo = "AbC_012-xYz";
const incorporacao = `https://www.youtube-nocookie.com/embed/${idVideo}`;

describe("vídeo e privacidade das Instruções", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${idVideo}&t=10`, incorporacao],
    [`https://youtube.com/shorts/${idVideo}`, incorporacao],
    [`https://youtu.be/${idVideo}?share=1`, incorporacao],
    [`https://youtube-nocookie.com/embed/${idVideo}`, incorporacao],
    ["https://drive.google.com/file/d/AbC_longo-12/view?resourcekey=0-abc", "https://drive.google.com/file/d/AbC_longo-12/preview?resourcekey=0-abc"],
    ["https://drive.google.com/open?id=AbC_longo-12", "https://drive.google.com/file/d/AbC_longo-12/preview"],
  ])("converte %s em endereço de incorporação", (url, resultado) => {
    expect(urlDeIncorporacao(url)).toBe(resultado);
  });

  it.each([
    `http://youtu.be/${idVideo}`,
    `https://youtu.be.exemplo.test/${idVideo}`,
    `https://youtube.com@exemplo.test/watch?v=${idVideo}`,
    `https://exemplo.test@youtu.be/${idVideo}`,
    `https://youtu.be:8443/${idVideo}`,
    "https://drive.google.com/open?id=../outro",
    "https://www.youtube.com/playlist?list=123",
    "https://youtu.be/curto",
    "javascript:alert(1)",
  ])("recusa %s", (url) => expect(urlDeIncorporacao(url)).toBeNull());

  it("só aceita HTTPS como link para a política de privacidade", () => {
    expect(urlHttps("https://empresa.example/privacidade")?.href).toBe("https://empresa.example/privacidade");
    expect(urlHttps("http://empresa.example/privacidade")).toBeNull();
    expect(urlHttps("javascript:alert(1)")).toBeNull();
  });
});

describe("WhatsApp", () => {
  it.each([
    ["(11) 91234-5678", "https://wa.me/5511912345678"],
    ["(51) 3333-4444", "https://wa.me/555133334444"],
    ["+55 (21) 99999-8888", "https://wa.me/5521999998888"],
    ["+1 212 555-5555", null],
    ["(11) 123", null],
    ["ramal 5511912345678", null],
    [null, null],
  ])("normaliza %s", (telefone, esperado) => expect(linkWhatsApp(telefone)).toBe(esperado));
});

describe("arquivo de modelo", () => {
  it("valida título, tamanho e conteúdo sem confiar no MIME informado", async () => {
    expect(validarTituloModelo("  Modelo de resíduos ")).toBe("Modelo de resíduos");
    expect(() => validarTituloModelo(" ")).toThrow(/título/);
    expect(() => validarTituloModelo("a".repeat(121))).toThrow(/título/);
    await expect(lerModeloParaCadastro(new File([], "vazio.pdf"))).rejects.toThrow(/vazio/);
    await expect(lerModeloParaCadastro(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "grande.pdf"))).rejects.toThrow(/10 MB/);
    await expect(lerModeloParaCadastro(new File(["MZ"], "disfarce.pdf", { type: "application/pdf" }))).rejects.toThrow(/Formato não aceito/);
    await expect(lerModeloParaCadastro(new File(["%PDF-1.7"], "pasta/Modelo (a).pdf", { type: "text/plain" })))
      .resolves.toMatchObject({ tipo: "application/pdf", extensao: "pdf", nomeOriginal: "Modelo (a).pdf" });
    await expect(lerModeloParaCadastro(new File(["item,quantidade\nAreia,3"], "modelo.csv")))
      .resolves.toMatchObject({ tipo: "text/csv", extensao: "csv" });
  });

  it("só permite abrir imagens e PDF no navegador", () => {
    expect(modeloPodeAbrirNoNavegador("image/webp")).toBe(true);
    expect(modeloPodeAbrirNoNavegador("application/pdf")).toBe(true);
    expect(modeloPodeAbrirNoNavegador("text/csv")).toBe(false);
    expect(modeloPodeAbrirNoNavegador("application/msword")).toBe(false);
  });
});
