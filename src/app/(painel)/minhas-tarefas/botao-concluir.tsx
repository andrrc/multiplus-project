"use client";

import { useId, useRef, useState } from "react";
import { botaoPrimario, botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { inputClass } from "@/ui/campo";
import { ACCEPT_COMPROVANTE, MAX_ANEXOS_APOIO, mensagemDeErroComprovante } from "@/lib/comprovantes-arquivos";
import type { ArquivoAnexado, TipoItemComprovante } from "@/lib/comprovantes";

type FalhaNoAnexo = { id: number; arquivo: File; mensagem: string };

/**
 * "Concluir" da linha (Minhas tarefas e Painel do colaborador interno), como no protótipo `colaborador-interno/02-minhas-tarefas`:
 * abre uma janela com um comentário opcional e envia o pedido de conclusão, que a administração confirma. A ação recebida é a
 * mesma da página do item (`concluirTarefaFormAction`/`concluirSubtarefaFormAction`, já ligada ao id), que lê `observacao`.
 */
export function BotaoConcluir({ titulo, concluir, variante = "lista", apoio }: {
  titulo: string;
  concluir: (dados: FormData) => Promise<void>;
  variante?: "lista" | "menu" | "detalhe";
  apoio?: { tipo: TipoItemComprovante; itemId: string };
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const comentarioId = useId();
  const noMenu = variante === "menu";
  const campoArquivosId = useId();
  const [anexos, definirAnexos] = useState<ArquivoAnexado[]>([]);
  const [falhas, definirFalhas] = useState<FalhaNoAnexo[]>([]);
  const proximaFalha = useRef(0);
  const [carregado, definirCarregado] = useState(false);
  const [ocupado, definirOcupado] = useState("");
  const [erro, definirErro] = useState("");

  async function abrir() {
    janela.current?.showModal();
    if (!apoio || carregado || ocupado) return;
    definirErro("");
    definirOcupado("Carregando anexos…");
    try {
      const consulta = new URLSearchParams(apoio);
      const resposta = await fetch(`/api/comprovantes?${consulta}`);
      if (!resposta.ok) throw new Error();
      const { arquivos } = await resposta.json() as { arquivos: ArquivoAnexado[] };
      definirAnexos(arquivos);
      definirCarregado(true);
    } catch {
      definirErro("Não foi possível carregar os rascunhos. Feche a janela e tente de novo.");
    } finally {
      definirOcupado("");
    }
  }

  async function subir(arquivos: File[], repetir?: FalhaNoAnexo) {
    if (!apoio || ocupado || arquivos.length === 0) return;
    if (!repetir && anexos.length + falhas.length + arquivos.length > MAX_ANEXOS_APOIO) {
      definirErro("O pedido aceita até cinco anexos de apoio.");
      return;
    }
    definirErro("");
    if (repetir) definirFalhas((atual) => atual.filter((falha) => falha.id !== repetir.id));
    for (const [indice, arquivo] of arquivos.entries()) {
      const id = proximaFalha.current++;
      definirOcupado(`Enviando arquivo ${indice + 1} de ${arquivos.length}…`);
      try {
        const dados = new FormData();
        dados.set("tipo", apoio.tipo);
        dados.set("itemId", apoio.itemId);
        dados.set("finalidade", "apoio");
        dados.set("arquivo", arquivo);
        const resposta = await fetch("/api/comprovantes", { method: "POST", body: dados });
        const resultado = await resposta.json() as { arquivo?: ArquivoAnexado; erro?: string };
        if (!resposta.ok || !resultado.arquivo) {
          definirFalhas((atual) => [...atual, { id, arquivo, mensagem: resultado.erro ?? "O envio falhou." }]);
          continue;
        }
        const anexado = resultado.arquivo;
        definirAnexos((atual) => [...atual, anexado]);
      } catch {
        definirFalhas((atual) => [...atual, { id, arquivo, mensagem: "O envio falhou." }]);
      }
    }
    definirOcupado("");
  }

  async function remover(arquivoId: string) {
    definirOcupado("Removendo anexo…");
    definirErro("");
    try {
      const resposta = await fetch(`/api/comprovantes/${arquivoId}`, { method: "DELETE" });
      if (!resposta.ok) throw new Error();
      definirAnexos((atual) => atual.filter((arquivo) => arquivo.id !== arquivoId));
    } catch {
      definirErro("Não foi possível remover o anexo. Tente novamente.");
    } finally {
      definirOcupado("");
    }
  }

  async function enviar(dados: FormData) {
    definirErro("");
    definirOcupado("Enviando pedido…");
    try {
      await concluir(dados);
      definirAnexos([]);
      janela.current?.close();
    } catch (falha) {
      definirErro(mensagemDeErroComprovante(falha));
    } finally {
      definirOcupado("");
    }
  }

  return (
    <>
      <button
        type="button"
        role={noMenu ? "menuitem" : undefined}
        onClick={() => void abrir()}
        className={noMenu ? "flex min-h-11 w-full items-center rounded-controle px-3 text-left text-[13px] font-medium text-ink hover:bg-papel md:min-h-9" : botaoSecundarioPequeno}
        aria-label={noMenu ? undefined : `Concluir ${titulo}`}
      >
        {variante === "lista" ? "Concluir" : "Concluir e enviar para confirmação"}
      </button>
      <dialog ref={janela} aria-labelledby={tituloId} className="m-auto w-[min(460px,calc(100vw-32px))] rounded-modal border border-linha bg-branco p-0 text-left text-ink shadow-2xl backdrop:bg-tinta/45">
        {/* Depois do envio a linha troca o botão por "Aguardando confirmação", e a janela sai junto. */}
        <form action={enviar}>
          <div className="px-6 pt-5 pb-4">
            <h2 id={tituloId} className="text-lg font-semibold break-words">Concluir &quot;{titulo}&quot;</h2>
            <p className="mt-2 text-sm text-cinza">A administração recebe o pedido e confirma a conclusão. O prazo continua contando enquanto o item aguarda confirmação.</p>
            <label htmlFor={comentarioId} className="mt-4 block text-[13px] font-medium text-ink">Comentário (opcional)</label>
            <textarea id={comentarioId} name="observacao" maxLength={2000} rows={3} placeholder="Ex.: planilha consolidada na pasta do projeto." className={`${inputClass} mt-1.5`} />
            {apoio && (
              <div className="mt-4 grid gap-2">
                <label htmlFor={campoArquivosId} className="text-[13px] font-medium">Anexos de apoio (opcional)</label>
                <input id={campoArquivosId} type="file" accept={ACCEPT_COMPROVANTE} multiple disabled={Boolean(ocupado) || !carregado}
                  className={inputClass} onChange={(evento) => {
                    const arquivos = Array.from(evento.currentTarget.files ?? []);
                    evento.currentTarget.value = "";
                    void subir(arquivos);
                  }} />
                <p className="text-xs text-cinza">Até cinco arquivos de 10 MB cada.</p>
                {(anexos.length > 0 || falhas.length > 0) && (
                  <ul className="grid gap-2 text-sm" aria-label="Arquivos selecionados">
                    {anexos.map((arquivo) => <li key={arquivo.id} className="flex flex-wrap items-center justify-between gap-2">
                      <input type="hidden" name="anexoApoio" value={arquivo.id} />
                      <a href={`/api/comprovantes/${arquivo.id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words text-azul-esc underline">{arquivo.nomeOriginal}</a>
                      <button type="button" disabled={Boolean(ocupado)} onClick={() => void remover(arquivo.id)} aria-label={`Remover ${arquivo.nomeOriginal}`} className={botaoSecundarioPequeno}>Remover</button>
                    </li>)}
                    {falhas.map((falha) => <li key={falha.id} className="grid gap-1">
                      <p className="break-words text-critico">{falha.arquivo.name} · {falha.mensagem}</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={Boolean(ocupado)} onClick={() => void subir([falha.arquivo], falha)} className={botaoSecundarioPequeno}>Tentar novamente</button>
                        <button type="button" disabled={Boolean(ocupado)} onClick={() => definirFalhas((atual) => atual.filter((f) => f.id !== falha.id))} className={botaoSecundarioPequeno}>Remover arquivo</button>
                      </div>
                    </li>)}
                  </ul>
                )}
              </div>
            )}
            {ocupado && <p role="status" className="mt-2 text-sm text-cinza">{ocupado}</p>}
            {erro && <p role="alert" className="mt-2 text-sm text-critico">{erro}</p>}
          </div>
          <div className="flex justify-end gap-2 rounded-b-modal border-t border-linha bg-cabecalho px-6 py-3.5">
            <button type="button" onClick={() => janela.current?.close()} className={botaoSecundario}>Cancelar</button>
            <button disabled={Boolean(ocupado) || falhas.length > 0 || Boolean(apoio && !carregado)} className={botaoPrimario}>Enviar para confirmação</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
