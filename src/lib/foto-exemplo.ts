import { randomUUID } from "node:crypto";
import { type TipoFotoExemplo } from "@/lib/foto-exemplo-formatos";
export { detectarTipoImagemExemplo, LIMITE_FOTO_EXEMPLO_BYTES, validarFotoExemplo } from "@/lib/foto-exemplo-formatos";

/** A chave é criada no servidor e não depende do nome enviado pelo navegador. */
export function gerarChaveFotoExemplo(tipo: TipoFotoExemplo): string {
  const extensao = tipo === "image/jpeg" ? "jpg" : tipo.split("/")[1];
  return `exemplos/${randomUUID()}.${extensao}`;
}

/** Sem nova foto, a exigência desligada preserva a chave já salva; com exigência ligada, uma remoção explícita zera a chave. */
export function chaveFotoExemploAoSalvar(opcoes: {
  comprovanteExigido: boolean;
  chaveAtual: string | null;
  novaChave?: string | null;
  remover?: boolean;
}): string | null {
  if (!opcoes.comprovanteExigido) return opcoes.chaveAtual;
  if (opcoes.remover) return null;
  return opcoes.novaChave ?? opcoes.chaveAtual;
}
