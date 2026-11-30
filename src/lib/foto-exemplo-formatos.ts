export const LIMITE_FOTO_EXEMPLO_BYTES = 10 * 1024 * 1024;
export type TipoFotoExemplo = "image/jpeg" | "image/png" | "image/webp";

/** Reconhece apenas JPEG, PNG e WebP pelo conteúdo, sem confiar no nome nem no Content-Type do navegador. */
export function detectarTipoImagemExemplo(bytes: Uint8Array): TipoFotoExemplo | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.slice(0, 8).every((byte, i) => byte === [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][i])) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export function validarFotoExemplo(tamanho: number, bytes: Uint8Array): TipoFotoExemplo {
  if (!Number.isFinite(tamanho) || tamanho <= 0) throw new Error("A foto está vazia.");
  if (tamanho > LIMITE_FOTO_EXEMPLO_BYTES) throw new Error("A foto deve ter no máximo 10 MB.");
  const tipo = detectarTipoImagemExemplo(bytes);
  if (!tipo) throw new Error("Formato não aceito. Envie uma imagem JPEG, PNG ou WebP.");
  return tipo;
}
