"use client";

import { useState } from "react";
import { formatarHoraVisita, STATUS_VISITA } from "@/lib/horario-visita";
import { Campo, inputClass } from "@/ui/campo";

const rotulosAdmin = {
  A_INICIAR: "A iniciar",
  EM_ANDAMENTO: "Em andamento",
  AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento do cliente",
  VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada",
  PROTOCOLADO: "Protocolado",
  SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão",
  COM_EXIGENCIA_A_CUMPRIR: "Com exigência a cumprir",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
};

export function CampoHoraVisita({ horaMinutos, desativado }: { horaMinutos?: number | null; desativado?: boolean }) {
  return (
    <Campo label="Horário da visita ou reunião (Brasília)">
      <input type="time" name="horaVisita" step={60} defaultValue={formatarHoraVisita(horaMinutos) ?? ""} disabled={desativado} className={inputClass} />
    </Campo>
  );
}

export function CamposStatusTarefa({
  statusInicial = "A_INICIAR",
  horaMinutos,
  opcoes = Object.entries(rotulosAdmin),
  aoAlterarStatus,
}: {
  statusInicial?: string;
  horaMinutos?: number | null;
  opcoes?: ReadonlyArray<readonly [string, string]>;
  aoAlterarStatus?: (status: string) => void;
}) {
  const [status, definirStatus] = useState(statusInicial);
  const agendada = status === STATUS_VISITA;
  return (
    <div className="grid content-start gap-4">
      <Campo label="Status">
        <select name="status" value={status} onChange={(evento) => {
          definirStatus(evento.target.value);
          aoAlterarStatus?.(evento.target.value);
        }} className={inputClass}>
          {opcoes.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
        </select>
      </Campo>
      <div hidden={!agendada}><CampoHoraVisita horaMinutos={horaMinutos} desativado={!agendada} /></div>
    </div>
  );
}
