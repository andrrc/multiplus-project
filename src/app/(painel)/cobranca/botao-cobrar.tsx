"use client";

import { useActionState } from "react";
import type { TipoItemCobravel } from "@/lib/cobranca-regras";
import { botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { cobrarPeloAvisoAction, cobrarResponsavelAction, type EstadoCobranca } from "./actions";

/**
 * "Cobrar responsável": um clique, sem texto livre. Depois de cobrar, o botão fica desabilitado com quem foi cobrado; se o banco
 * recusar (item fechado, em conferência, já cobrado nas últimas 24 horas...), a mensagem aparece logo abaixo.
 */
/** `comoLink`: texto azul, sem moldura, para caber na linha do rótulo da faixa de resumo. */
export function BotaoCobrar({ tarefaId, tipo, itemId, avisoId, rotulo = "Cobrar responsável", pequeno = false, comoLink = false }: {
  tarefaId: string; tipo: TipoItemCobravel; itemId: string; avisoId?: string; rotulo?: string; pequeno?: boolean; comoLink?: boolean;
}) {
  const [estado, formAction, enviando] = useActionState(
    async (): Promise<EstadoCobranca> => avisoId ? cobrarPeloAvisoAction(avisoId) : cobrarResponsavelAction(tarefaId, tipo, itemId),
    {} as EstadoCobranca,
  );
  const enviada = Boolean(estado.cobrados);
  return (
    <form action={formAction} className="inline-flex max-w-full flex-col items-start gap-1">
      <button
        disabled={enviando || enviada}
        className={comoLink
          ? "inline-flex min-h-11 items-center text-[12.5px] font-medium text-azul-esc hover:underline disabled:cursor-default disabled:text-cinza disabled:no-underline md:min-h-0"
          : pequeno ? botaoSecundarioPequeno : botaoSecundario}
      >
        {enviando ? "Cobrando…" : enviada ? "Cobrança enviada" : rotulo}
      </button>
      {enviada ? <span role="status" className="text-xs text-cinza">Cobrado: {estado.cobrados?.join(", ")}.</span> : null}
      {estado.erro ? <p role="alert" className="max-w-xs text-xs text-critico">{estado.erro}</p> : null}
    </form>
  );
}
