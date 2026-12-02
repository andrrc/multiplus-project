"use client";

import { useActionState } from "react";
import type { TipoItemCobravel } from "@/lib/cobranca-regras";
import { botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { cobrarResponsavelAction, type EstadoCobranca } from "./actions";

/**
 * "Cobrar responsável": um clique, sem texto livre. Depois de cobrar, o botão fica desabilitado com quem foi cobrado; se o banco
 * recusar (item fechado, em conferência, já cobrado nas últimas 24 horas...), a mensagem aparece logo abaixo.
 */
export function BotaoCobrar({ tarefaId, tipo, itemId, rotulo = "Cobrar responsável", pequeno = false }: {
  tarefaId: string; tipo: TipoItemCobravel; itemId: string; rotulo?: string; pequeno?: boolean;
}) {
  const [estado, formAction, enviando] = useActionState(
    async (): Promise<EstadoCobranca> => cobrarResponsavelAction(tarefaId, tipo, itemId),
    {} as EstadoCobranca,
  );
  const enviada = Boolean(estado.cobrados);
  return (
    <form action={formAction} className="inline-flex max-w-full flex-col items-start gap-1">
      <button disabled={enviando || enviada} className={pequeno ? botaoSecundarioPequeno : botaoSecundario}>
        {enviando ? "Cobrando…" : enviada ? "Cobrança enviada" : rotulo}
      </button>
      {enviada ? <span role="status" className="text-xs text-cinza">Cobrado: {estado.cobrados?.join(", ")}.</span> : null}
      {estado.erro ? <p role="alert" className="max-w-xs text-xs text-critico">{estado.erro}</p> : null}
    </form>
  );
}
