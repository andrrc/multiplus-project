const mensagemHoraInvalida = "Informe um horário entre 00:00 e 23:59.";

export const STATUS_VISITA = "VISITA_REUNIAO_AGENDADA";

export function validarHoraVisita(minutos: number | null | undefined): void {
  if (minutos != null && (!Number.isInteger(minutos) || minutos < 0 || minutos > 1439)) {
    throw new Error(mensagemHoraInvalida);
  }
}

export function horaVisitaDoFormulario(valor: FormDataEntryValue | null) {
  if (valor === null) return undefined;
  if (valor === "") return null;
  const partes = typeof valor === "string" && valor.length === 5 && /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(valor);
  if (!partes) throw new Error(mensagemHoraInvalida);
  return Number(partes[1]) * 60 + Number(partes[2]);
}

export function formatarHoraVisita(minutos: number | null | undefined): string | null {
  if (minutos == null) return null;
  const hora = Math.floor(minutos / 60).toString().padStart(2, "0");
  const minuto = (minutos % 60).toString().padStart(2, "0");
  return `${hora}:${minuto}`;
}

export function validarHoraParaStatusDaVisita(minutos: number | null | undefined, status: string) {
  validarHoraVisita(minutos);
  if (minutos != null && status !== STATUS_VISITA) {
    throw new Error("A tarefa precisa estar com visita ou reunião agendada para informar o horário.");
  }
}
