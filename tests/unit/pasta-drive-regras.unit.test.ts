/**
 * Fase 5.2 — link da pasta do Drive do cliente: só pasta em drive.google.com, gravada na forma canônica.
 */
import { describe, expect, it } from "vitest";
import {
  linkDoMenuDocumentos, MENSAGEM_LINK_PASTA_INVALIDO, normalizarLinkPastaDrive, pastasDaUnidade, pastasVisiveis, type PastasDoCliente,
} from "@/lib/pasta-drive-regras";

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

describe("pastas por unidade (Fase 5.2b)", () => {
  const EMPRESA = "https://drive.google.com/drive/folders/empresa-0001";
  const TATUI = "https://drive.google.com/drive/folders/tatui-00001";
  const SOROCABA = "https://drive.google.com/drive/folders/sorocaba-01";
  const pastas = (empresa: string | null, ...unidades: Array<[string, string | null]>): PastasDoCliente => ({
    empresa,
    unidades: unidades.map(([nome, url]) => ({ id: `u-${nome}`, nome, url })),
  });

  it("lista a pasta da empresa primeiro e depois a de cada unidade que tem pasta própria", () => {
    expect(pastasVisiveis(pastas(EMPRESA, ["Tatuí", TATUI], ["Itu", null], ["Sorocaba", SOROCABA]))).toEqual([
      { unidadeId: null, rotulo: "Pasta da empresa", url: EMPRESA },
      { unidadeId: "u-Tatuí", rotulo: "Pasta da unidade Tatuí", url: TATUI },
      { unidadeId: "u-Sorocaba", rotulo: "Pasta da unidade Sorocaba", url: SOROCABA },
    ]);
    expect(pastasVisiveis(pastas(null, ["Itu", null]))).toEqual([]);
  });

  it("com uma unidade escolhida, abre a pasta dela ou, sem ela, a da empresa", () => {
    const todas = pastas(EMPRESA, ["Tatuí", TATUI], ["Itu", null]);
    expect(pastasDaUnidade(todas, "u-Tatuí")).toEqual([{ unidadeId: "u-Tatuí", rotulo: "Pasta da unidade Tatuí", url: TATUI }]);
    expect(pastasDaUnidade(todas, "u-Itu")).toEqual([{ unidadeId: null, rotulo: "Pasta da empresa", url: EMPRESA }]);
    expect(pastasDaUnidade(pastas(null, ["Itu", null]), "u-Itu")).toEqual([]);
    // Sem unidade escolhida, todas as pastas.
    expect(pastasDaUnidade(todas, null)).toHaveLength(2);
  });

  it("o menu abre o Drive com uma pasta só e leva ao cartão do Painel com mais de uma", () => {
    expect(linkDoMenuDocumentos(pastas(EMPRESA))).toEqual({ tipo: "drive", url: EMPRESA });
    expect(linkDoMenuDocumentos(pastas(null, ["Tatuí", TATUI], ["Itu", null]))).toEqual({ tipo: "drive", url: TATUI });
    expect(linkDoMenuDocumentos(pastas(EMPRESA, ["Tatuí", TATUI]))).toEqual({ tipo: "painel", href: "/portal#documentos" });
    expect(linkDoMenuDocumentos(pastas(null, ["Itu", null]))).toBeNull();
  });
});
