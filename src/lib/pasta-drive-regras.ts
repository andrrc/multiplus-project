/**
 * Fase 5.2 — regra do link da pasta do Drive do cliente, sem banco, para os testes unitários.
 * Só aceita pasta em `drive.google.com` e devolve a forma canônica que o CHECK da tabela exige.
 */

export const MENSAGEM_LINK_PASTA_INVALIDO =
  "Informe o link de uma pasta do Google Drive, como https://drive.google.com/drive/folders/….";

const CAMINHO_PASTA = /^\/drive\/(?:u\/\d{1,2}\/)?folders\/([A-Za-z0-9_-]{10,200})\/?$/;
const RESOURCE_KEY = /^[A-Za-z0-9_-]{1,200}$/;

export type ResultadoLinkPasta = { ok: true; url: string } | { ok: false; erro: string };

export function normalizarLinkPastaDrive(entrada: string): ResultadoLinkPasta {
  const texto = entrada.trim();
  if (!texto || texto.length > 500) return { ok: false, erro: MENSAGEM_LINK_PASTA_INVALIDO };

  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return { ok: false, erro: MENSAGEM_LINK_PASTA_INVALIDO };
  }
  if (url.protocol !== "https:" || url.hostname !== "drive.google.com" || url.username || url.password || url.port) {
    return { ok: false, erro: MENSAGEM_LINK_PASTA_INVALIDO };
  }
  if (url.pathname.startsWith("/file/") || url.pathname === "/open") {
    return { ok: false, erro: "Este link é de um arquivo. Copie o link da pasta no Google Drive." };
  }

  const pasta = CAMINHO_PASTA.exec(url.pathname);
  if (!pasta) return { ok: false, erro: MENSAGEM_LINK_PASTA_INVALIDO };

  // A resourcekey é necessária para abrir algumas pastas compartilhadas antigas; os demais parâmetros
  // (usp=sharing, por exemplo) não mudam o destino e ficam de fora.
  const chave = url.searchParams.get("resourcekey");
  if (chave !== null && !RESOURCE_KEY.test(chave)) return { ok: false, erro: MENSAGEM_LINK_PASTA_INVALIDO };

  const canonica = `https://drive.google.com/drive/folders/${pasta[1]}`;
  return { ok: true, url: chave ? `${canonica}?resourcekey=${chave}` : canonica };
}
