"use client";

import Link from "next/link";
import { useId, useRef } from "react";
import { botaoDiscretoPequeno, botaoPerigo, botaoPrimarioPequeno, botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { inputClass } from "@/ui/campo";

export type PedidoPendente = {
  id: string;
  quem: string;
  item: string;
  quando: string;
  arquivos: number;
  anexosApoio?: number;
  /** Onde estão os comprovantes na página (a subtarefa aberta ou o bloco da tarefa). */
  ancora: string;
};

/**
 * Faixa do pedido de conclusão pendente, como no protótipo `05-tarefa`: quem pediu, o quê e quantos arquivos, com "Ver
 * comprovantes", "Rejeitar" (o motivo é obrigatório e volta para quem pediu) e "Confirmar conclusão". Usa a mesma ação
 * do bloco de comprovantes, que confere a permissão no servidor e no banco.
 */
export function FaixaPedidoConclusao({ pedido, decidir }: { pedido: PedidoPendente; decidir: (dados: FormData) => Promise<void> }) {
  const janela = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const motivoId = useId();
  const anexos = pedido.anexosApoio ?? 0;
  const arquivos = anexos > 0 ? `${anexos} ${anexos === 1 ? "anexo de apoio" : "anexos de apoio"}`
    : pedido.arquivos === 0 ? "sem arquivos" : `${pedido.arquivos} ${pedido.arquivos === 1 ? "arquivo enviado" : "arquivos enviados"}`;

  return (
    <div role="status" className="mb-6 flex flex-col gap-3 rounded-cartao border border-ambar/30 bg-ambar-cl px-5 py-3.5 md:flex-row md:items-center md:gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{pedido.quem} pediu a conclusão de &quot;{pedido.item}&quot;</p>
        <p className="mt-0.5 text-[13px] text-cinza">{pedido.quando} · {arquivos}.{pedido.arquivos > 0 && " Confira os comprovantes antes de confirmar."}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={pedido.ancora} className={botaoSecundarioPequeno} onClick={() => {
          const alvo = document.getElementById(pedido.ancora.split("#")[1] ?? "");
          if (alvo instanceof HTMLDetailsElement) alvo.open = true;
        }}>{pedido.arquivos > 0 ? "Ver comprovantes" : "Ver pedido"}</Link>
        <button type="button" onClick={() => janela.current?.showModal()} className={botaoDiscretoPequeno}>Rejeitar</button>
        <form action={decidir}>
          <button name="decisao" value="APROVAR" className={botaoPrimarioPequeno}>Confirmar conclusão</button>
        </form>
      </div>

      <dialog ref={janela} aria-labelledby={tituloId} className="m-auto w-[min(440px,calc(100vw-32px))] rounded-modal border border-linha bg-branco p-0 text-ink shadow-2xl backdrop:bg-tinta/45">
        <form action={decidir}>
          <div className="px-6 pt-5 pb-4">
            <h2 id={tituloId} className="text-lg font-semibold">Rejeitar a conclusão?</h2>
            <p className="mt-2 text-sm text-cinza">O item volta para quem pediu, que recebe o motivo por e-mail e no sistema.</p>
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
