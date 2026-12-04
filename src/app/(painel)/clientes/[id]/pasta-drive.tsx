"use client";
/**
 * Fase 5.2 — bloco "Pasta do Drive" da ficha do cliente (administração). Guarda só o link: quem abre a
 * pasta é definido no compartilhamento do Drive, por isso o aviso fica sempre visível.
 */
import { useActionState } from "react";
import { botaoPrimarioPequeno, botaoSecundarioPequeno } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { salvarPastaDriveAction } from "./pasta-drive-actions";

export type PastaDriveFicha = { url: string; atualizadoEm: string; atualizadoPor: string | null } | null;

function FormularioLink({ clienteId, url }: { clienteId: string; url?: string }) {
  const [erro, enviar, pendente] = useActionState(salvarPastaDriveAction.bind(null, clienteId, false), null);
  return (
    <form action={enviar} className="mt-3 space-y-3">
      <Campo label="Link da pasta no Google Drive" obrigatorio>
        <input
          name="url"
          type="url"
          required
          maxLength={500}
          inputMode="url"
          defaultValue={url}
          placeholder="https://drive.google.com/drive/folders/…"
          className={inputClass}
        />
      </Campo>
      {erro && <p role="alert" className="text-sm text-critico">{erro}</p>}
      <button disabled={pendente} className={botaoPrimarioPequeno}>Salvar link</button>
    </form>
  );
}

function RemoverLink({ clienteId }: { clienteId: string }) {
  const [erro, enviar, pendente] = useActionState(salvarPastaDriveAction.bind(null, clienteId, true), null);
  return (
    <form action={enviar}>
      <button disabled={pendente} className={botaoSecundarioPequeno}>Remover link</button>
      {erro && <p role="alert" className="mt-2 text-sm text-critico">{erro}</p>}
    </form>
  );
}

export function PastaDriveCliente({ clienteId, ativo, pasta }: { clienteId: string; ativo: boolean; pasta: PastaDriveFicha }) {
  return (
    <div>
      {pasta ? (
        <>
          <a
            href={pasta.url}
            target="_blank"
            rel="noopener noreferrer"
            title={pasta.url}
            className="block min-w-0 truncate text-[13.5px] text-azul-esc hover:underline"
          >
            Abrir pasta do cliente <span className="text-faint">↗</span>
          </a>
          <p className="mt-1 text-xs text-cinza">
            Atualizado {pasta.atualizadoPor ? `por ${pasta.atualizadoPor} ` : ""}em <span className="tabular-nums">{pasta.atualizadoEm}</span>
          </p>
        </>
      ) : (
        <p className="text-[13px] text-cinza">Nenhuma pasta cadastrada. Sem ela, o portal do cliente não mostra “Documentos”.</p>
      )}
      <p className="mt-3 rounded-controle bg-papel px-3 py-2 text-xs text-cinza">
        Compartilhe a pasta no Drive só com os e-mails da diretoria do cliente, nunca com “qualquer pessoa com o link”.
        O sistema não controla quem abre a pasta.
      </p>
      {ativo && (
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <details className="min-w-0 flex-1 basis-full">
            <summary className="cursor-pointer py-2 text-sm font-medium text-azul-esc">{pasta ? "Trocar link" : "Cadastrar link"}</summary>
            <FormularioLink key={pasta?.url ?? "nova"} clienteId={clienteId} url={pasta?.url} />
          </details>
          {pasta && <RemoverLink clienteId={clienteId} />}
        </div>
      )}
    </div>
  );
}
