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

/** Fase 5.2b — pastas que o cliente pode abrir: a da empresa e a de cada unidade ativa com pasta própria. */
export type PastasDoCliente = { empresa: string | null; unidades: Array<{ id: string; nome: string; url: string | null }> };
export type PastaDoPortal = { unidadeId: string | null; rotulo: string; url: string };

/** A da empresa primeiro e depois a de cada unidade, na ordem recebida (principal e nome). */
export function pastasVisiveis(pastas: PastasDoCliente): PastaDoPortal[] {
  const lista: PastaDoPortal[] = pastas.empresa ? [{ unidadeId: null, rotulo: "Pasta da empresa", url: pastas.empresa }] : [];
  for (const unidade of pastas.unidades) {
    if (unidade.url) lista.push({ unidadeId: unidade.id, rotulo: `Pasta da unidade ${unidade.nome}`, url: unidade.url });
  }
  return lista;
}

/** Com uma unidade escolhida, a pasta dela ou, sem ela, a da empresa (decisão 2a). Sem unidade, todas. */
export function pastasDaUnidade(pastas: PastasDoCliente, unidadeId: string | null | undefined): PastaDoPortal[] {
  const lista = pastasVisiveis(pastas);
  if (!unidadeId) return lista;
  const daUnidade = lista.find((pasta) => pasta.unidadeId === unidadeId);
  const daEmpresa = lista.find((pasta) => pasta.unidadeId === null);
  return daUnidade ? [daUnidade] : daEmpresa ? [daEmpresa] : [];
}

export type LinkDocumentos = { tipo: "drive"; url: string } | { tipo: "painel"; href: string } | null;

/** Menu "Documentos" (decisão 3a): com uma pasta, abre o Drive; com mais de uma, leva ao cartão do Painel. */
export function linkDoMenuDocumentos(pastas: PastasDoCliente): LinkDocumentos {
  const lista = pastasVisiveis(pastas);
  if (lista.length === 0) return null;
  return lista.length === 1 ? { tipo: "drive", url: lista[0].url } : { tipo: "painel", href: "/portal#documentos" };
}
