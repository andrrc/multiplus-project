"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { Periodicidade, StatusTarefa } from "@prisma/client";
import { CamposRecorrencia } from "@/app/(painel)/projetos/campos-recorrencia";
import { CamposStatusTarefa } from "@/app/(painel)/projetos/campos-status-tarefa";
import type { EstadoEdicaoTarefa } from "@/app/(painel)/projetos/actions";
import { Campo, inputClass } from "@/ui/campo";

type CamposIniciais = {
  id: string;
  nome: string;
  descricao: string | null;
  responsavelId: string;
  status: StatusTarefa;
  horaVisitaMinutos: number | null;
  diasAntecedencia: number | null;
  prazo: string;
  prazoOriginal: string | null;
  periodicidade: Periodicidade | null;
  diaSemana: number | null;
  serieEncerrada: boolean;
};

export function FormularioEdicaoTarefa({ tarefa, pessoas, temPedidoPendente, salvar, children }: {
  tarefa: CamposIniciais;
  pessoas: { id: string; nome: string }[];
  temPedidoPendente: boolean;
  salvar: (estado: EstadoEdicaoTarefa, formulario: FormData) => Promise<EstadoEdicaoTarefa>;
  children: ReactNode;
}) {
  const [estado, acao, pendente] = useActionState(salvar, {});
  const [status, setStatus] = useState<string>(tarefa.status);
  const concluindo = tarefa.status !== "CONCLUIDO" && status === "CONCLUIDO";

  return (
    <form action={acao} className="mt-8 space-y-5">
      <Campo label="Nome" obrigatorio><input name="nome" required defaultValue={tarefa.nome} className={inputClass} /></Campo>
      <Campo label="Descrição"><textarea name="descricao" rows={4} defaultValue={tarefa.descricao ?? ""} className={inputClass} /></Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Responsável">
          <select name="responsavelId" defaultValue={tarefa.responsavelId} className={inputClass}>
            <option value="">Sem responsável</option>
            {pessoas.map((pessoa) => <option key={pessoa.id} value={pessoa.id}>{pessoa.nome}</option>)}
          </select>
        </Campo>
        <CamposStatusTarefa statusInicial={tarefa.status} horaMinutos={tarefa.horaVisitaMinutos} aoAlterarStatus={setStatus} />
      </div>
      {concluindo && temPedidoPendente && <p role="status" className="text-sm text-cinza">Salvar também confirma o pedido de conclusão pendente.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Antecedência (dias)"><input type="number" min="1" name="diasAntecedencia" defaultValue={tarefa.diasAntecedencia ?? ""} className={inputClass} /></Campo>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <CamposRecorrencia
          prazoInicial={tarefa.prazo}
          periodicidadeInicial={tarefa.periodicidade ?? ""}
          diaSemanaInicial={tarefa.diaSemana}
          edicao={{ prazoOriginal: tarefa.prazoOriginal, serieEncerrada: tarefa.serieEncerrada, concluindo }}
        />
      </div>
      {children}
      {estado.erro && <p role="alert" className="text-sm text-critico">{estado.erro}</p>}
      <div className="flex gap-3">
        <button disabled={pendente} className="min-h-11 rounded-controle bg-tinta px-5 text-[14px] font-semibold text-branco disabled:opacity-60">{pendente ? "Salvando…" : "Salvar alterações"}</button>
        <a href={`/tarefas/${tarefa.id}`} className="flex min-h-11 items-center rounded-controle border border-linha px-4 text-[14px]">Cancelar</a>
      </div>
    </form>
  );
}
