"use client";
/**
 * Componente de interface `excluir etiqueta`. Recebe dados e callbacks de seu chamador, mantém apenas o estado necessário à interação e delega validações e persistência ao servidor.
 */

import { useState } from "react";
import { excluirEtiquetaAction } from "./actions";

export function ExcluirEtiqueta({ id, nome, quantidadeSubtarefas }: { id: string; nome: string; quantidadeSubtarefas: number }) {
  const [confirmar, setConfirmar] = useState(false);
  if (!confirmar) return <button type="button" onClick={() => setConfirmar(true)} className="min-h-10 justify-self-start rounded-controle border border-critico/40 px-3 text-[13px] font-medium text-critico hover:bg-critico-cl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-critico">Excluir</button>;

  return <div className="col-span-full grid min-w-0 gap-2 rounded-cartao border border-critico/30 bg-critico-cl p-3">
    <p className="text-[12px] leading-5 text-tinta [overflow-wrap:anywhere]">A etiqueta <strong>{nome}</strong> será removida de {quantidadeSubtarefas === 1 ? "1 subtarefa" : `${quantidadeSubtarefas} subtarefas`} e excluída do catálogo.</p>
    <div className="flex flex-wrap gap-2">
      <form action={excluirEtiquetaAction.bind(null, id)}><button className="min-h-9 rounded-controle bg-critico px-3 text-[12px] font-semibold text-branco hover:bg-critico/90">Confirmar exclusão</button></form>
      <button type="button" onClick={() => setConfirmar(false)} className="min-h-9 rounded-controle border border-linha bg-branco px-3 text-[12px]">Cancelar</button>
    </div>
  </div>;
}
