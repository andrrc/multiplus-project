"use client";
/**
 * Componente de interface `campos recorrencia`. Recebe dados e callbacks de seu chamador, mantém apenas o estado necessário à interação e delega validações e persistência ao servidor.
 */

import { useState } from "react";
import { Campo, inputClass } from "@/ui/campo";
import { formatarDataCadastro } from "@/lib/datas";
import { calcularProximaOcorrencia, type PeriodicidadeLike } from "@/lib/regras-projetos-tarefas";

const dias = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

function diaDaData(valor: string): number | null {
  if (!valor) return null;
  const [ano, mes, dia] = valor.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
}

type Props = {
  prazoInicial?: string;
  periodicidadeInicial?: PeriodicidadeLike | "";
  diaSemanaInicial?: number | null;
  edicao?: { prazoOriginal: string | null; serieEncerrada: boolean; concluindo: boolean };
};

export function CamposRecorrencia({ prazoInicial = "", periodicidadeInicial = "", diaSemanaInicial, edicao }: Props) {
  const [prazo, setPrazo] = useState(prazoInicial);
  const [periodicidade, setPeriodicidade] = useState(periodicidadeInicial);
  const [diaSemana, setDiaSemana] = useState(diaSemanaInicial ?? diaDaData(prazoInicial) ?? 1);
  const [diaEscolhido, setDiaEscolhido] = useState(diaSemanaInicial != null);

  function alterarPrazo(valor: string) {
    setPrazo(valor);
    const dia = diaDaData(valor);
    if (dia != null && !diaEscolhido) setDiaSemana(dia);
  }

  function resumo(): string | null {
    if (edicao?.serieEncerrada) return "Série encerrada.";
    const ancora = edicao?.prazoOriginal ?? prazo;
    switch (periodicidade) {
      case "SEMANAL": return `Repete toda ${dias[diaSemana]}.`;
      case "MENSAL": return ancora ? `Repete todo mês, no dia ${Number(ancora.slice(-2))}.` : "Repete todo mês, no mesmo dia do prazo inicial.";
      case "TRIMESTRAL": return ancora ? `Repete a cada 3 meses, no dia ${Number(ancora.slice(-2))}.` : "Repete a cada 3 meses, no mesmo dia do prazo inicial.";
      case "SEMESTRAL": return ancora ? `Repete a cada 6 meses, no dia ${Number(ancora.slice(-2))}.` : "Repete a cada 6 meses, no mesmo dia do prazo inicial.";
      case "ANUAL": return ancora ? `Repete todo ano, em ${ancora.slice(8, 10)}/${ancora.slice(5, 7)}.` : "Repete todo ano, na mesma data do prazo inicial.";
      default: return null;
    }
  }

  const proxima = edicao?.concluindo && periodicidade && prazo && !edicao.serieEncerrada
    ? calcularProximaOcorrencia(prazo, periodicidade, edicao.prazoOriginal ?? prazo, diaSemana)
    : null;
  const resumoDaSerie = resumo();
  return <>
    <Campo label="Prazo" obrigatorio><input type="date" name="prazo" required value={prazo} onChange={e => alterarPrazo(e.target.value)} className={inputClass} /></Campo>
    <Campo label="Periodicidade"><select name="periodicidade" value={periodicidade} onChange={e => setPeriodicidade(e.target.value as PeriodicidadeLike | "")} className={inputClass}><option value="">Sem recorrência</option><option value="SEMANAL">Semanal</option><option value="MENSAL">Mensal</option><option value="TRIMESTRAL">Trimestral</option><option value="SEMESTRAL">Semestral</option><option value="ANUAL">Anual</option></select></Campo>
    {periodicidade === "SEMANAL" && <Campo label="Repetir em"><select name="diaSemana" value={diaSemana} onChange={e => { setDiaSemana(Number(e.target.value)); setDiaEscolhido(true); }} className={inputClass}>{dias.map((dia, indice) => <option value={indice} key={dia}>{dia[0].toLocaleUpperCase("pt-BR") + dia.slice(1)}</option>)}</select></Campo>}
    {periodicidade !== "SEMANAL" && <input type="hidden" name="diaSemana" value="" />}
    {resumoDaSerie && <p aria-live="polite" className="sm:col-span-2 rounded-cartao border border-verde/40 bg-verde/10 px-4 py-3 text-[14px] font-medium text-tinta">{resumoDaSerie} {periodicidade === "SEMANAL" && !edicao?.serieEncerrada && "O prazo da próxima ocorrência seguirá esse dia da semana."}</p>}
    {edicao?.concluindo && (prazo || !periodicidade || edicao.serieEncerrada) && (
      <p aria-live="polite" className="sm:col-span-2 text-sm text-cinza">
        {proxima ? `Próxima ocorrência ao salvar: ${formatarDataCadastro(proxima)}.` : "Ao salvar, nenhuma próxima ocorrência será criada."}
      </p>
    )}
  </>;
}
