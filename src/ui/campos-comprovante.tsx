"use client";

/**
 * Campos de comprovante dos formulários de tarefa e subtarefa (só a administração os usa): marcar que o item exige
 * comprovante, a quantidade de fotos ou arquivos e a lista "o que enviar". O campo oculto `comprovanteCampos` avisa a
 * server action que o formulário trouxe estes campos; sem ele o item não é alterado.
 */
import { useRef, useState } from "react";
import Image from "next/image";
import { detectarTipoImagemExemplo, LIMITE_FOTO_EXEMPLO_BYTES } from "@/lib/foto-exemplo-formatos";
import { Campo, inputClass } from "@/ui/campo";

export function CamposComprovante({
  exigidoInicial = false,
  quantidadeInicial,
  instrucoesIniciais = [],
  fotoExemploUrl,
}: {
  exigidoInicial?: boolean;
  quantidadeInicial?: number | null;
  instrucoesIniciais?: string[];
  fotoExemploUrl?: string | null;
}) {
  const [exigido, setExigido] = useState(exigidoInicial);
  const [removerFoto, setRemoverFoto] = useState(false);
  const [previewLocal, setPreviewLocal] = useState<string | null>(null);
  const [erroFoto, setErroFoto] = useState<string | null>(null);
  const arquivoFoto = useRef<HTMLInputElement>(null);
  function limparPreview() {
    setPreviewLocal((atual) => {
      if (atual) URL.revokeObjectURL(atual);
      return null;
    });
  }
  return (
    <fieldset className="grid gap-4 rounded-cartao border border-linha p-4">
      <legend className="px-1 text-[13px] font-semibold text-ink">Comprovante do colaborador</legend>
      <input type="hidden" name="comprovanteCampos" value="1" />
      <input type="hidden" name="comprovanteExemploRemover" value={removerFoto ? "1" : "0"} />
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          name="comprovanteExigido"
          checked={exigido}
          onChange={(evento) => setExigido(evento.target.checked)}
          className="mt-1 accent-verde"
        />
        <span>
          <span className="font-medium">Exigir comprovante para concluir</span>
          <span className="block text-[13px] text-cinza">O responsável só consegue pedir a conclusão depois de anexar fotos ou arquivos.</span>
        </span>
      </label>
      {exigido && (
        <>
          <Campo label="Quantidade de fotos ou arquivos">
            <input type="number" name="comprovanteQuantidade" min={1} max={20} defaultValue={quantidadeInicial ?? 1} required className={inputClass} />
          </Campo>
          <Campo label="O que enviar (um item por linha)">
            <textarea
              name="comprovanteInstrucoes"
              rows={4}
              maxLength={4200}
              defaultValue={instrucoesIniciais.join("\n")}
              placeholder={"Plaqueta do equipamento visível\nFoto do painel de controle"}
              className={inputClass}
            />
          </Campo>
          <div className="grid gap-2">
            <label className="text-[13px] font-medium text-ink" htmlFor="comprovanteExemplo">Foto de exemplo (opcional)</label>
            <p className="text-[13px] text-cinza">JPEG, PNG ou WebP, até 10 MB. A foto ajuda o responsável a entender o que enviar.</p>
            {(previewLocal || (fotoExemploUrl && !removerFoto)) && (
              <Image src={previewLocal ?? fotoExemploUrl!} alt="Prévia da foto de exemplo" width={1024} height={768} unoptimized className="max-h-64 w-fit max-w-full rounded-controle border border-linha object-contain" />
            )}
            {removerFoto && <p role="status" className="text-[13px] text-cinza">A foto atual será removida ao salvar.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={arquivoFoto}
                id="comprovanteExemplo"
                type="file"
                name="comprovanteExemplo"
                accept="image/jpeg,image/png,image/webp"
                onChange={(evento) => {
                  const arquivo = evento.currentTarget.files?.[0];
                  limparPreview();
                  setErroFoto(null);
                  if (!arquivo) return;
                  if (arquivo.size <= 0) { setErroFoto("A foto está vazia."); evento.currentTarget.value = ""; return; }
                  if (arquivo.size > LIMITE_FOTO_EXEMPLO_BYTES) { setErroFoto("A foto deve ter no máximo 10 MB."); evento.currentTarget.value = ""; return; }
                  void arquivo.arrayBuffer().then((dados) => {
                    if (!detectarTipoImagemExemplo(new Uint8Array(dados))) {
                      setErroFoto("Formato não aceito. Envie uma imagem JPEG, PNG ou WebP.");
                      if (arquivoFoto.current) arquivoFoto.current.value = "";
                      return;
                    }
                    setPreviewLocal(URL.createObjectURL(arquivo));
                    setRemoverFoto(false);
                  });
                }}
                className="block min-w-0 max-w-full text-[13px] file:mr-3 file:min-h-10 file:rounded-controle file:border file:border-linha file:bg-branco file:px-3 file:font-medium"
              />
              {erroFoto && <p role="alert" className="basis-full text-[13px] text-critico">{erroFoto}</p>}
              {(fotoExemploUrl || previewLocal) && !removerFoto && (
                <button type="button" onClick={() => { limparPreview(); if (arquivoFoto.current) arquivoFoto.current.value = ""; setRemoverFoto(true); }} className="min-h-10 rounded-controle border border-linha px-3 text-[13px] font-medium text-critico">
                  Remover foto
                </button>
              )}
              {removerFoto && fotoExemploUrl && (
                <button type="button" onClick={() => setRemoverFoto(false)} className="min-h-10 rounded-controle border border-linha px-3 text-[13px] font-medium">Manter foto</button>
              )}
            </div>
          </div>
        </>
      )}
    </fieldset>
  );
}
