"use client";

import Link from "next/link";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { botaoSecundario } from "@/ui/botoes";
import { JanelaConfirmacao } from "@/ui/botao-confirmacao";
import { useFecharAoClicarFora } from "@/ui/use-fechar-ao-clicar-fora";

const ICONE = "h-[18px] w-[18px] shrink-0 fill-none stroke-current stroke-[1.8]";
const ITEM = "flex min-h-11 w-full items-center gap-2.5 rounded-controle px-2.5 text-left font-[family-name:var(--font-interface)] text-sm hover:bg-papel md:min-h-9";

/**
 * "Mais ações" do cabeçalho do projeto, como no protótipo `sistema-gestao-multiplus/04-projeto`: exportar o PDF,
 * duplicar e, depois de um separador, desativar (que ainda pede confirmação). Só reúne as ações que já existiam;
 * a permissão de cada uma continua conferida no servidor.
 */
export function MenuAcoesProjeto({ urlPdf, urlDuplicar, desativar }: {
  urlPdf: string;
  urlDuplicar: string;
  desativar: { titulo: string; descricao: ReactNode; action: () => Promise<void> };
}) {
  const [aberto, setAberto] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);
  const janela = useRef<HTMLDialogElement>(null);
  const fechar = useCallback(() => setAberto(false), []);
  useFecharAoClicarFora(contenedor, aberto, fechar, gatilho);

  return (
    <div ref={contenedor} className="relative">
      <button
        ref={gatilho}
        type="button"
        aria-label="Mais ações"
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={() => setAberto((atual) => !atual)}
        className={`${botaoSecundario} px-2.5`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className={`${ICONE} stroke-[2.4]`} strokeLinecap="round">
          <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
        </svg>
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1.5 w-max min-w-[220px] rounded-controle border border-linha-forte bg-branco p-1.5 text-ink shadow-xl">
          <a href={urlPdf} role="menuitem" onClick={fechar} className={ITEM}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className={ICONE} strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>
            Exportar PDF do projeto
          </a>
          <Link href={urlDuplicar} role="menuitem" onClick={fechar} className={ITEM}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className={ICONE} strokeLinecap="round" strokeLinejoin="round"><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M4 16V5a1 1 0 0 1 1-1h11" /></svg>
            Duplicar projeto
          </Link>
          <hr className="my-1.5 border-linha" />
          <button
            type="button"
            role="menuitem"
            onClick={() => { fechar(); janela.current?.showModal(); }}
            className={`${ITEM} text-critico`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className={ICONE} strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="m5.7 5.7 12.6 12.6" /></svg>
            Desativar projeto
          </button>
        </div>
      )}
      <JanelaConfirmacao janela={janela} titulo={desativar.titulo} descricao={desativar.descricao} rotuloConfirmar="Desativar projeto" action={desativar.action} />
    </div>
  );
}
