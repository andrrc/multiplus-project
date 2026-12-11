"use client";

import { useId, useRef } from "react";
import { botaoDiscretoPequeno, botaoPerigo, botaoPrimarioPequeno, botaoSecundario } from "@/ui/botoes";
import { inputClass } from "@/ui/campo";

/**
 * "Rejeitar" e "Confirmar" de uma conclusão no Painel: na administração, a conclusão sem comprovantes; no colaborador interno,
 * os comprovantes que ele confere (ao lado de "Ver"). Rejeitar abre a mesma janela da página da tarefa
 * (`faixa-pedido-conclusao.tsx`), com o motivo obrigatório, que volta para quem pediu.
 */
export function DecisaoConclusaoPainel({ titulo, decidir }: { titulo: string; decidir: (dados: FormData) => Promise<void> }) {
  const janela = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const motivoId = useId();

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => janela.current?.showModal()} className={botaoDiscretoPequeno}>Rejeitar</button>
      <form action={decidir}>
        <button name="decisao" value="APROVAR" className={botaoPrimarioPequeno}>Confirmar</button>
      </form>

      <dialog ref={janela} aria-labelledby={tituloId} className="m-auto w-[min(440px,calc(100vw-32px))] rounded-modal border border-linha bg-branco p-0 text-ink shadow-2xl backdrop:bg-tinta/45">
        <form action={decidir}>
          <div className="px-6 pt-5 pb-4">
            <h2 id={tituloId} className="text-lg font-semibold">Rejeitar a conclusão?</h2>
            <p className="mt-2 text-sm text-cinza">&quot;{titulo}&quot; volta para quem pediu, que recebe o motivo por e-mail e no sistema.</p>
            <label htmlFor={motivoId} className="mt-4 block text-[13px] font-medium text-ink">Motivo (obrigatório)</label>
            <textarea id={motivoId} name="comentario" required maxLength={2000} rows={3} className={`${inputClass} mt-1.5`} />
          </div>
          <div className="flex justify-end gap-2 rounded-b-modal border-t border-linha bg-cabecalho px-6 py-3.5">
            <button type="button" onClick={() => janela.current?.close()} className={botaoSecundario}>Cancelar</button>
            <button name="decisao" value="REJEITAR" className={botaoPerigo}>Rejeitar e avisar</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
