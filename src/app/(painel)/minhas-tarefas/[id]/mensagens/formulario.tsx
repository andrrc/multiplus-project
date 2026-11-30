"use client";

import { useActionState, useId, useState } from "react";
import { botaoPrimarioPequeno } from "@/ui/botoes";
import { inputClass } from "@/ui/campo";
import { LIMITE_TEXTO_MENSAGEM } from "@/lib/mensagens-item-regras";
import type { AlvoMensagem } from "@/lib/mensagens-item";
import { enviarMensagemFormAction, type EstadoMensagem } from "./actions";

/** Caixa de mensagem de uma conversa. `externoId` só vale para a equipe: diz a qual externo ela escreve. */
export function FormularioMensagem({ tarefaId, alvo, externoId, rotulo }: {
  tarefaId: string; alvo: AlvoMensagem; externoId?: string; rotulo: string;
}) {
  const campo = useId();
  const [conteudo, setConteudo] = useState("");
  // O texto fica na caixa quando o envio falha, e só some quando a mensagem foi enviada.
  const [estado, formAction, enviando] = useActionState(async (anterior: EstadoMensagem, form: FormData) => {
    const resultado = await enviarMensagemFormAction(tarefaId, alvo, anterior, form);
    if (resultado.enviada) setConteudo("");
    return resultado;
  }, {} as EstadoMensagem);

  return (
    <form action={formAction} className="space-y-2">
      {externoId ? <input type="hidden" name="externoId" value={externoId} /> : null}
      <label htmlFor={campo} className="block text-sm font-medium">{rotulo}</label>
      <textarea id={campo} name="texto" required rows={3} maxLength={LIMITE_TEXTO_MENSAGEM} value={conteudo}
        onChange={(evento) => setConteudo(evento.target.value)} className={`block w-full ${inputClass}`} />
      {estado.erro ? <p role="alert" className="text-sm text-critico">{estado.erro}</p> : null}
      <button disabled={enviando || !conteudo.trim()} className={botaoPrimarioPequeno}>
        {enviando ? "Enviando…" : "Enviar mensagem"}
      </button>
    </form>
  );
}
