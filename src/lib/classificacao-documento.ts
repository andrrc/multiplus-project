export const rotulosClassificacao = {
  PENDENTE: "Pendente de revisão",
  OPERACIONAL: "Operacional",
  COMERCIAL: "Comercial",
} as const;

export function validarClassificacao(valor: unknown) {
  if (valor === "PENDENTE" || valor === "OPERACIONAL" || valor === "COMERCIAL") return valor;
  throw new Error("Selecione a classificação do documento.");
}
