"use client";
/**
 * Componente de interface `formulario comentario`. Recebe dados e callbacks de seu chamador, mantém apenas o estado necessário à interação e delega validações e persistência ao servidor.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { criarComentarioAction } from "./actions";
import { inputClass } from "@/ui/campo";
import { botaoPrimarioPequeno } from "@/ui/botoes";

/** Botão discreto da barra do comentário (Link, Imagem, Visível ao cliente), como o `.tool` do protótipo 04-projeto. */
const FERRAMENTA = "inline-flex min-h-11 items-center gap-1.5 shrink-0 whitespace-nowrap rounded-controle px-2.5 font-[family-name:var(--font-interface)] text-[13px] text-cinza hover:bg-papel hover:text-ink md:min-h-8";

const ALVO_DO_PLACEHOLDER = { projeto: "ao projeto", tarefa: "à tarefa", subtarefa: "à subtarefa" } as const;

async function redimensionarImagem(arquivo: File): Promise<File> {
  if (arquivo.type === "image/webp" && arquivo.size <= 10 * 1024 * 1024) return arquivo;
  const imagem = new Image();
  const url = URL.createObjectURL(arquivo);
  try {
    await new Promise<void>((resolve, reject) => { imagem.onload = () => resolve(); imagem.onerror = () => reject(new Error("Não foi possível ler a imagem.")); imagem.src = url; });
    const escala = Math.min(1, 2000 / Math.max(imagem.naturalWidth, imagem.naturalHeight));
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(imagem.naturalWidth * escala)); canvas.height = Math.max(1, Math.round(imagem.naturalHeight * escala));
    canvas.getContext("2d")?.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!blob) throw new Error("Não foi possível preparar a imagem.");
    return new File([blob], "comentario.webp", { type: "image/webp" });
  } finally { URL.revokeObjectURL(url); }
}

type UsuarioMencionavel = { id: string; nome: string; perfil: string };

const perfilLabel: Record<string, string> = {
  ADMIN: "Administração",
  ADMIN_INTERNO: "Equipe interna",
  ADMIN_EXTERNO: "Equipe externa",
  CLIENTE: "Cliente",
};

export function FormularioComentario({ nivel, entidadeId, tarefaId, usuariosMencionaveis, podeMarcarVisivel = false }: { nivel: "projeto" | "tarefa" | "subtarefa"; entidadeId: string; tarefaId?: string; usuariosMencionaveis: UsuarioMencionavel[]; podeMarcarVisivel?: boolean }) {
  const [enviando, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState(false);
  const [anexo, setAnexo] = useState<{ nome: string; tamanho: number; preview: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const imagemRef = useRef<HTMLInputElement>(null);
  const textoRef = useRef<HTMLTextAreaElement>(null);
  const [texto, setTexto] = useState("");
  const [mencoes, setMencoes] = useState<UsuarioMencionavel[]>([]);
  const [consultaMencao, setConsultaMencao] = useState<{ inicio: number; texto: string } | null>(null);
  const [opcaoMencaoAtiva, setOpcaoMencaoAtiva] = useState(0);
  // Protótipo 04-projeto: o campo de link só aparece depois de "Link"; a explicação do "Visível ao cliente", só ao marcar.
  const [mostrarLink, setMostrarLink] = useState(false);
  const [visivel, setVisivel] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (anexo) URL.revokeObjectURL(anexo.preview); }, [anexo]);

  function selecionarImagem(event: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = event.target.files?.[0];
    setErro(null);
    setSucesso(false);
    if (!arquivo) return setAnexo(null);
    setAnexo({ nome: arquivo.name, tamanho: arquivo.size, preview: URL.createObjectURL(arquivo) });
  }

  function removerImagem() {
    if (imagemRef.current) imagemRef.current.value = "";
    setAnexo(null);
  }

  const sugestoes = consultaMencao
    ? usuariosMencionaveis.filter((usuario) => usuario.nome.toLocaleLowerCase("pt-BR").includes(consultaMencao.texto.toLocaleLowerCase("pt-BR"))).slice(0, 6)
    : [];

  function alterarTexto(valor: string, cursor: number) {
    setTexto(valor);
    setMencoes((atuais) => atuais.filter((usuario) => valor.includes(`@${usuario.nome}`)));
    const antesDoCursor = valor.slice(0, cursor);
    const correspondencia = antesDoCursor.match(/@([^\s@]*)$/u);
    if (!correspondencia) {
      setConsultaMencao(null);
      return;
    }
    setConsultaMencao({ inicio: cursor - correspondencia[1].length - 1, texto: correspondencia[1] });
    setOpcaoMencaoAtiva(0);
  }

  function selecionarMencao(usuario: UsuarioMencionavel) {
    const campo = textoRef.current;
    if (!campo || !consultaMencao) return;
    const cursor = campo.selectionStart;
    const insercao = `@${usuario.nome} `;
    const novoTexto = `${texto.slice(0, consultaMencao.inicio)}${insercao}${texto.slice(cursor)}`;
    const novoCursor = consultaMencao.inicio + insercao.length;
    setTexto(novoTexto);
    setMencoes((atuais) => atuais.some((atual) => atual.id === usuario.id) ? atuais : [...atuais, usuario]);
    setConsultaMencao(null);
    requestAnimationFrame(() => { campo.focus(); campo.setSelectionRange(novoCursor, novoCursor); });
  }

  function navegarSugestoes(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!consultaMencao || sugestoes.length === 0) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setOpcaoMencaoAtiva((atual) => (atual + 1) % sugestoes.length); }
    if (event.key === "ArrowUp") { event.preventDefault(); setOpcaoMencaoAtiva((atual) => (atual - 1 + sugestoes.length) % sugestoes.length); }
    if (event.key === "Enter" || event.key === "Tab") { event.preventDefault(); selecionarMencao(sugestoes[opcaoMencaoAtiva] ?? sugestoes[0]); }
    if (event.key === "Escape") { setConsultaMencao(null); }
  }

  function enviar(formData: FormData) {
    setErro(null);
    setSucesso(false);
    startTransition(async () => {
      try {
        const arquivo = formData.get("imagem");
        if (arquivo instanceof File && arquivo.size > 0) formData.set("imagem", await redimensionarImagem(arquivo));
        await criarComentarioAction(formData);
        formRef.current?.reset();
        setTexto("");
        setMencoes([]);
        setConsultaMencao(null);
        setAnexo(null);
        setMostrarLink(false);
        setVisivel(false);
        setSucesso(true);
      } catch (error) {
        setErro(error instanceof Error ? error.message : "Não foi possível publicar o comentário.");
      }
    });
  }

  const tamanho = anexo && (anexo.tamanho < 1024 * 1024
    ? `${Math.max(1, Math.round(anexo.tamanho / 1024))} KB`
    : `${(anexo.tamanho / 1024 / 1024).toFixed(1)} MB`);

  return (
    <form ref={formRef} action={enviar} className="border-b border-linha px-5 py-4">
      <input type="hidden" name="nivel" value={nivel} />
      <input type="hidden" name="entidadeId" value={entidadeId} />
      {tarefaId && <input type="hidden" name="tarefaId" value={tarefaId} />}

      <div>
        <textarea ref={textoRef} name="texto" required rows={3} value={texto} onChange={(event) => alterarTexto(event.target.value, event.target.selectionStart)} onKeyDown={navegarSugestoes} aria-label="Escrever atualização" placeholder={`Escreva uma atualização. Use @ para mencionar alguém com acesso ${ALVO_DO_PLACEHOLDER[nivel]}.`} className={`${inputClass} min-h-[76px] resize-y`} aria-autocomplete="list" aria-controls="sugestoes-mencao-comentario" />
        {consultaMencao && sugestoes.length > 0 && <ul id="sugestoes-mencao-comentario" role="listbox" aria-label="Pessoas para mencionar" className="mt-1 max-h-56 overflow-y-auto rounded-controle border border-linha bg-branco py-1 shadow-lg">
          {sugestoes.map((usuario, indice) => <li key={usuario.id} role="option" aria-selected={indice === opcaoMencaoAtiva}><button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => selecionarMencao(usuario)} className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left ${indice === opcaoMencaoAtiva ? "bg-verde-cl" : "hover:bg-papel"}`}><span className="truncate text-[14px] font-medium text-tinta">{usuario.nome}</span><span className="shrink-0 text-[12px] text-cinza">{perfilLabel[usuario.perfil] ?? "Usuário"}</span></button></li>)}
        </ul>}
        {consultaMencao && sugestoes.length === 0 && <p role="status" className="mt-1 rounded-cartao border border-linha bg-branco px-3 py-2 text-[13px] text-cinza">Nenhuma pessoa com acesso a este registro corresponde à busca.</p>}
      </div>
      {mencoes.map((usuario) => <input key={usuario.id} type="hidden" name="mencaoUsuarioId" value={usuario.id} />)}
      {mostrarLink && (
        <div className="mt-2 flex items-center gap-2">
          <input ref={linkRef} name="link" type="url" aria-label="Link do comentário" placeholder="Cole o link (Google Drive ou outro)" className={inputClass} />
          <button type="button" onClick={() => setMostrarLink(false)} aria-label="Remover o link" className={`${FERRAMENTA} shrink-0 px-2.5`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current stroke-2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      )}

      {anexo && <div className="mt-3 flex items-center gap-3 rounded-controle border border-linha bg-papel p-3" aria-live="polite">
        {/* A prévia usa uma URL local temporária (blob), incompatível com a otimização remota do next/image. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={anexo.preview} alt="Prévia da imagem que será anexada" className="h-14 w-14 shrink-0 border border-linha bg-branco object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-[family-name:var(--font-interface)] text-[13px] font-semibold text-tinta">{anexo.nome}</p>
          <p className="mt-0.5 text-[12px] text-cinza">Imagem pronta para ser anexada · {tamanho}</p>
        </div>
        <button type="button" onClick={removerImagem} className="shrink-0 font-[family-name:var(--font-interface)] text-[13px] text-azul-esc hover:underline">Remover</button>
      </div>}

      {visivel && (
        <p className="mt-2 rounded-controle bg-verde-cl px-3 py-2 text-[12px] text-verde-esc">
          O texto aparece nas atualizações do portal do cliente, com seu nome e a data. Imagem, link e menções não aparecem.
        </p>
      )}

      {/* Barra do protótipo: Link e Imagem à esquerda, o aviso do e-mail no meio e "Publicar" à direita. */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 md:flex-nowrap">
        <button type="button" onClick={() => { setMostrarLink(true); requestAnimationFrame(() => linkRef.current?.focus()); }} aria-pressed={mostrarLink} className={FERRAMENTA}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></svg>
          Link
        </button>
        <label className={`${FERRAMENTA} cursor-pointer focus-within:bg-papel focus-within:text-ink`}>
          <input ref={imagemRef} name="imagem" type="file" accept="image/webp,image/jpeg,image/png" className="sr-only" onChange={selecionarImagem} />
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-current stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-5-5L5 21" /></svg>
          {anexo ? "Trocar imagem" : "Imagem"}
        </label>
        {podeMarcarVisivel && nivel !== "subtarefa" && (
          <label className={`${FERRAMENTA} cursor-pointer ${visivel ? "text-verde-esc" : ""}`}>
            <input name="visivelCliente" type="checkbox" checked={visivel} onChange={(evento) => setVisivel(evento.target.checked)} className="h-4 w-4 shrink-0 accent-azul-esc" />
            Visível ao cliente
          </label>
        )}
        <span className="ml-1.5 min-w-0 flex-1 truncate text-xs text-faint max-md:hidden">Você e os mencionados recebem um e-mail.</span>
        <button disabled={enviando} className={`${botaoPrimarioPequeno} shrink-0 max-md:ml-auto`}>{enviando ? "Publicando…" : "Publicar"}</button>
      </div>
      {erro && <p role="alert" className="mt-2 text-[13px] text-critico">{erro}</p>}
      {sucesso && <p role="status" className="mt-2 text-[13px] text-verde-esc">Comentário publicado.</p>}
    </form>
  );
}
