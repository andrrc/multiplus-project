import {
  detectarTipoComprovante,
  ehImagemComprovante,
  EXTENSAO_POR_TIPO,
  nomeSeguroDoArquivo,
  validarTamanhoComprovante,
} from "@/lib/comprovantes-arquivos";

export const LIMITE_MODELOS_ATIVOS = 10;
export const LIMITE_TITULO_MODELO = 120;
export const LIMITE_NOME_CONTATO_GERAL = 120;
export const ERRO_LIMITE_MODELOS = "As Instruções aceitam no máximo 10 modelos ativos.";
export const ACEITAR_MODELO = ".jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv,.doc,.docx";

export class ErroValidacaoInstrucoes extends Error {}

export function urlHttps(valor: string): URL | null {
  try {
    const url = new URL(valor);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Reconstrói o endereço do iframe a partir do identificador do vídeo. */
export function urlDeIncorporacao(valor: string): string | null {
  const url = urlHttps(valor);
  if (!url || url.port) return null;

  if (url.hostname === "drive.google.com") {
    const id = url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/(?:view|preview))?\/?$/)?.[1]
      ?? (url.pathname === "/open" ? url.searchParams.get("id") : null);
    if (!id || !/^[\w-]+$/.test(id)) return null;
    const destino = new URL(`https://drive.google.com/file/d/${id}/preview`);
    const chave = url.searchParams.get("resourcekey");
    if (chave && /^[\w-]+$/.test(chave)) destino.searchParams.set("resourcekey", chave);
    return destino.href;
  }

  let id: string | null | undefined;
  switch (url.hostname) {
    case "youtube.com":
    case "www.youtube.com":
      id = url.pathname === "/watch"
        ? url.searchParams.get("v")
        : url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)\/?$/)?.[1];
      break;
    case "youtube-nocookie.com":
    case "www.youtube-nocookie.com":
      id = url.pathname.match(/^\/embed\/([\w-]+)\/?$/)?.[1];
      break;
    case "youtu.be":
      id = url.pathname.match(/^\/([\w-]+)\/?$/)?.[1];
      break;
    default:
      return null;
  }
  return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

export function linkWhatsApp(telefone: string | null): string | null {
  const numero = telefone?.trim();
  if (!numero || !/^\+?[\d\s().-]+$/.test(numero)) return null;
  const digitos = numero.replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(digitos)) return `https://wa.me/${digitos}`;
  if (!numero.startsWith("+") && /^\d{10,11}$/.test(digitos)) return `https://wa.me/55${digitos}`;
  return null;
}

export function validarTituloModelo(valor: string): string {
  const titulo = valor.trim();
  if (!titulo || titulo.length > LIMITE_TITULO_MODELO) {
    throw new ErroValidacaoInstrucoes(`Informe um título de até ${LIMITE_TITULO_MODELO} caracteres.`);
  }
  return titulo;
}

export async function lerModeloParaCadastro(arquivo: File) {
  try {
    validarTamanhoComprovante(arquivo.size);
  } catch (erro) {
    if (erro instanceof Error) throw new ErroValidacaoInstrucoes(erro.message);
    throw erro;
  }
  const dados = Buffer.from(await arquivo.arrayBuffer());
  const tipo = detectarTipoComprovante(dados, arquivo.name);
  if (!tipo) throw new ErroValidacaoInstrucoes("Formato não aceito. Envie foto, PDF, planilha ou documento.");
  const nomeOriginal = nomeSeguroDoArquivo(arquivo.name).toWellFormed();
  return { dados, tipo, nomeOriginal, extensao: EXTENSAO_POR_TIPO[tipo] };
}

export function modeloPodeAbrirNoNavegador(tipo: string): boolean {
  return ehImagemComprovante(tipo) || tipo === "application/pdf";
}
