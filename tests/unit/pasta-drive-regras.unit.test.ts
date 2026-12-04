/**
 * Fase 5.2 — link da pasta do Drive do cliente: só pasta em drive.google.com, gravada na forma canônica.
 */
import { describe, expect, it } from "vitest";
import { MENSAGEM_LINK_PASTA_INVALIDO, normalizarLinkPastaDrive } from "@/lib/pasta-drive-regras";

const ID = "1AbC-dEf_GhIjKlMnOpQ";
const CANONICA = `https://drive.google.com/drive/folders/${ID}`;

describe("normalizarLinkPastaDrive", () => {
  it("aceita os formatos de pasta e devolve a forma canônica", () => {
    expect(normalizarLinkPastaDrive(CANONICA)).toEqual({ ok: true, url: CANONICA });
    expect(normalizarLinkPastaDrive(`  ${CANONICA}/  `)).toEqual({ ok: true, url: CANONICA });
    expect(normalizarLinkPastaDrive(`https://drive.google.com/drive/u/1/folders/${ID}?usp=sharing`)).toEqual({ ok: true, url: CANONICA });
  });

  it("preserva só a resourcekey entre os parâmetros", () => {
    expect(normalizarLinkPastaDrive(`${CANONICA}?usp=drive_link&resourcekey=0-AbC_12`))
      .toEqual({ ok: true, url: `${CANONICA}?resourcekey=0-AbC_12` });
    expect(normalizarLinkPastaDrive(`${CANONICA}?resourcekey=<script>`)).toEqual({ ok: false, erro: MENSAGEM_LINK_PASTA_INVALIDO });
  });

  it("recusa link de arquivo com mensagem própria", () => {
    expect(normalizarLinkPastaDrive(`https://drive.google.com/file/d/${ID}/view`))
      .toEqual({ ok: false, erro: "Este link é de um arquivo. Copie o link da pasta no Google Drive." });
    expect(normalizarLinkPastaDrive(`https://drive.google.com/open?id=${ID}`).ok).toBe(false);
  });

  it.each([
    "",
    "   ",
    "pasta da empresa",
    `http://drive.google.com/drive/folders/${ID}`,
    `https://docs.google.com/drive/folders/${ID}`,
    `https://drive.google.com.exemplo.com/drive/folders/${ID}`,
    `https://usuario:senha@drive.google.com/drive/folders/${ID}`,
    `https://drive.google.com:8443/drive/folders/${ID}`,
    "https://drive.google.com/drive/folders/curto",
    `https://drive.google.com/drive/folders/${ID}/outra`,
    "https://drive.google.com/drive/my-drive",
    "javascript:alert(1)",
    `${CANONICA}${"a".repeat(500)}`,
  ])("recusa %s", (entrada) => {
    expect(normalizarLinkPastaDrive(entrada)).toEqual({ ok: false, erro: MENSAGEM_LINK_PASTA_INVALIDO });
  });
});
