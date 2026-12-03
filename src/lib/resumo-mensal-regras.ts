import type { StatusProjeto } from "@prisma/client";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";

const DIA_MS = 86_400_000;
const FERIADOS_FIXOS = new Set([101, 421, 501, 907, 1012, 1102, 1115, 1120, 1225]);

/** Computus gregoriano de Meeus/Jones/Butcher. Devolve a Sexta-Feira Santa como data civil UTC. */
function sextaFeiraSanta(ano: number): number {
  const cicloLunar = ano % 19;
  const seculo = Math.floor(ano / 100);
  const anoDoSeculo = ano % 100;
  const correcaoSolar = Math.floor(seculo / 4);
  const correcaoLunar = Math.floor((seculo - Math.floor((seculo + 8) / 25) + 1) / 3);
  const epacta = (19 * cicloLunar + seculo - correcaoSolar - correcaoLunar + 15) % 30;
  const domingo = (32 + 2 * (seculo % 4) + 2 * Math.floor(anoDoSeculo / 4) - epacta - (anoDoSeculo % 4)) % 7;
  const ajuste = Math.floor((cicloLunar + 11 * epacta + 22 * domingo) / 451);
  const dataDaPascoa = epacta + domingo - 7 * ajuste + 114;
  return Date.UTC(ano, Math.floor(dataDaPascoa / 31) - 1, dataDaPascoa % 31 - 1);
}

/** Primeiro dia útil do mês informado como data civil UTC. */
export function primeiroDiaUtilDoMes(data: Date): Date {
  const ano = data.getUTCFullYear();
  const mes = data.getUTCMonth();
  const sextaSanta = sextaFeiraSanta(ano);
  let dia = new Date(Date.UTC(ano, mes, 1));
  while (
    dia.getUTCDay() === 0 || dia.getUTCDay() === 6 ||
    FERIADOS_FIXOS.has((mes + 1) * 100 + dia.getUTCDate()) || dia.getTime() === sextaSanta
  ) {
    dia = new Date(dia.getTime() + DIA_MS);
  }
  return dia;
}

/** Janela civil do resumo, calculada pelo dia de Brasília. */
export function janelaDoResumoMensal(agora: Date) {
  const diaDoEnvio = new Date(dataDeHojeEmSaoPaulo(agora));
  if (diaDoEnvio.getTime() !== primeiroDiaUtilDoMes(diaDoEnvio).getTime()) return null;
  const ano = diaDoEnvio.getUTCFullYear();
  const mes = diaDoEnvio.getUTCMonth();
  const mesDeReferencia = new Date(Date.UTC(ano, mes - 1, 1));
  return {
    mes: mesDeReferencia,
    inicioDoMesAtual: new Date(Date.UTC(ano, mes, 1)),
    diaDoEnvio,
    fimDaJanelaDePrazos: new Date(diaDoEnvio.getTime() + 30 * DIA_MS),
    // A consulta de eventos usa uma margem UTC e depois confere cada dia no fuso de Brasília.
    limiteInferiorDosEventos: new Date(mesDeReferencia.getTime() - DIA_MS),
  };
}

export type JanelaResumoMensal = NonNullable<ReturnType<typeof janelaDoResumoMensal>>;

export type DadosResumoMensal = {
  empresa: string;
  mes: string;
  projetos: { nome: string; status: StatusProjeto; concluidas: number; total: number }[];
  entregas: { projeto: string; tarefa: string; data: string }[];
  vencimentos: { projeto: string; tarefa: string | null; data: string }[];
};
