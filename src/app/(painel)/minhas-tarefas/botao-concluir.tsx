"use client";

import { useId, useRef } from "react";
import { botaoPrimario, botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { inputClass } from "@/ui/campo";

/**
 * "Concluir" da linha (Minhas tarefas e Painel do colaborador interno), como no protótipo `colaborador-interno/02-minhas-tarefas`:
 * abre uma janela com um comentário opcional e envia o pedido de conclusão, que a administração confirma. A ação recebida é a
 * mesma da página do item (`concluirTarefaFormAction`/`concluirSubtarefaFormAction`, já ligada ao id), que lê `observacao`.
 */
export function BotaoConcluir({ titulo, concluir, variante = "lista" }: {
  titulo: string;
  concluir: (dados: FormData) => Promise<void>;
  variante?: "lista" | "menu" | "detalhe";
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const comentarioId = useId();
  const noMenu = variante === "menu";

  return (
    <>
      <button
        type="button"
        role={noMenu ? "menuitem" : undefined}
        onClick={() => janela.current?.showModal()}
        className={noMenu ? "flex min-h-11 w-full items-center rounded-controle px-3 text-left text-[13px] font-medium text-ink hover:bg-papel md:min-h-9" : botaoSecundarioPequeno}
        aria-label={noMenu ? undefined : `Concluir ${titulo}`}
      >
        {variante === "lista" ? "Concluir" : "Concluir e enviar para confirmação"}
      </button>
      <dialog ref={janela} aria-labelledby={tituloId} className="m-auto w-[min(460px,calc(100vw-32px))] rounded-modal border border-linha bg-branco p-0 text-left text-ink shadow-2xl backdrop:bg-tinta/45">
        {/* Depois do envio a linha troca o botão por "Aguardando confirmação", e a janela sai junto. */}
        <form action={concluir}>
          <div className="px-6 pt-5 pb-4">
            <h2 id={tituloId} className="text-lg font-semibold break-words">Concluir &quot;{titulo}&quot;</h2>
            <p className="mt-2 text-sm text-cinza">A administração recebe o pedido e confirma a conclusão. Até lá, o item fica aguardando confirmação.{variante !== "lista" && " Como este pedido vai sem comprovante, o prazo continua contando."}</p>
            <label htmlFor={comentarioId} className="mt-4 block text-[13px] font-medium text-ink">Comentário (opcional)</label>
            <textarea id={comentarioId} name="observacao" maxLength={2000} rows={3} placeholder="Ex.: planilha consolidada na pasta do projeto." className={`${inputClass} mt-1.5`} />
          </div>
          <div className="flex justify-end gap-2 rounded-b-modal border-t border-linha bg-cabecalho px-6 py-3.5">
            <button type="button" onClick={() => janela.current?.close()} className={botaoSecundario}>Cancelar</button>
            <button className={botaoPrimario}>Enviar para confirmação</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
