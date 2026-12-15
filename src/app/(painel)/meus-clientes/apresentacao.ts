import { documentoCliente } from "@/lib/formatacao";

export function documentoComTipo(cliente: Parameters<typeof documentoCliente>[0]): string | null {
  const documento = documentoCliente(cliente);
  if (documento === "—") return null;
  return `${cliente.tipo === "PESSOA_JURIDICA" ? "CNPJ" : "CPF"} ${documento}`;
}

export function cidadeComUf({ municipio, estado }: { municipio: string | null; estado: string | null }): string | null {
  if (!municipio) return null;
  return estado ? `${municipio}/${estado}` : municipio;
}
