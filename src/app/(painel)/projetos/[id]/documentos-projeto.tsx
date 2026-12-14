"use client";

import { useRef, useState } from "react";
import { CampoClassificacaoDocumento } from "../../classificacao-documento";
import { adicionarDocumentoOperacionalAction, criarDocumentoProjetoAction } from "../actions";
import { inputClass } from "@/ui/campo";
import { botaoDiscretoPequeno, botaoPrimarioPequeno } from "@/ui/botoes";
import { BlocoLateral } from "@/ui/cartao";
import { origemDoDocumento, tipoDoDocumento } from "@/lib/projeto-detalhe-regras";

const ICONE = "h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.8] text-faint";

/** Documentos de cliente, projeto ou tarefa. O interno com atribuição ao projeto pode adicionar um link operacional. */
export function DocumentosDoProjeto({ documentos, clienteId, projetoId, tarefaId, titulo = "Documentos", somenteLeitura = false, peloInterno = false }: {
  documentos: Array<{ id: string; nome: string; link: string }>;
  clienteId: string;
  projetoId: string;
  tarefaId?: string;
  titulo?: string;
  somenteLeitura?: boolean;
  peloInterno?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  async function salvar(dados: FormData) {
    setErro(null);
    setSalvando(true);
    try {
      if (peloInterno) await adicionarDocumentoOperacionalAction(projetoId, dados);
      else await criarDocumentoProjetoAction(dados);
      formulario.current?.reset();
      setAberto(false);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar o documento.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <BlocoLateral
      titulo={titulo}
      acao={!somenteLeitura && !aberto && (
        <button type="button" onClick={() => setAberto(true)} className="inline-flex min-h-11 items-center text-[13px] font-medium text-azul-esc hover:underline md:min-h-0">
          Adicionar
        </button>
      )}
    >
      {documentos.length > 0 ? (
        <ul className="-mx-2 grid gap-0.5">
          {documentos.map((documento) => (
            <li key={documento.id}>
              <a href={documento.link} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2.5 rounded-controle px-2 py-[7px] text-[13.5px] text-ink hover:bg-papel md:min-h-0">
                {tipoDoDocumento(documento.link) === "pasta" ? (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className={ICONE} strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></svg>
                ) : (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className={ICONE} strokeLinejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" /><path d="M14 3v6h6" /></svg>
                )}
                <span className="min-w-0 flex-1 break-words">{documento.nome}</span>
                <span className="shrink-0 text-xs text-faint">{origemDoDocumento(documento.link)} <span aria-hidden="true">↗</span></span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        !aberto && <p className="text-[13px] text-cinza">Nenhum documento vinculado ainda.</p>
      )}
      {aberto && (
        <form ref={formulario} action={salvar} className="mt-2.5 grid gap-2">
          {!peloInterno && <>
            <input type="hidden" name="clienteId" value={clienteId} />
            <input type="hidden" name="projetoId" value={projetoId} />
            {tarefaId && <input type="hidden" name="tarefaId" value={tarefaId} />}
          </>}
          <input name="nome" aria-label="Nome do documento" required placeholder="Nome do documento" className={inputClass} autoFocus />
          <input name="link" aria-label="Link do Google Drive" type="url" required placeholder="Link do Google Drive" className={inputClass} />
          {peloInterno ? <p className="text-[13px] text-cinza">Este documento também poderá aparecer no portal do cliente.</p> : <CampoClassificacaoDocumento />}
          {erro && <p role="alert" className="text-[13px] text-critico">{erro}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setAberto(false); setErro(null); }} className={botaoDiscretoPequeno}>Cancelar</button>
            <button disabled={salvando} className={botaoPrimarioPequeno}>{salvando ? "Salvando…" : "Salvar"}</button>
          </div>
        </form>
      )}
    </BlocoLateral>
  );
}
