"use client";
/**
 * Componente de interface `acoes cliente`. Recebe dados e callbacks de seu chamador, mantém apenas o estado necessário à interação e delega validações e persistência ao servidor.
 */

import { useActionState, useRef, useState, useTransition } from "react";
import { inputClass } from "@/ui/campo";
import { CampoClassificacaoDocumento } from "../../classificacao-documento";
import { rotulosClassificacao } from "@/lib/classificacao-documento";
import { CampoTelefone } from "@/ui/campo-telefone";
import type { EntidadeDesativavel } from "@/lib/desativacao";
import { mascararCnpj, mascararCpf } from "@/lib/formatacao";
import {
  adicionarDocumentoAction,
  classificarDocumentosAction,
  adicionarPessoaEnvolvidaAction,
  criarAcessoAction,
  definirAcessoAtivoAction,
  definirAtivoAction,
  reenviarConviteClienteAction,
} from "./actions";

/**
 * Fecha o formulário quando a action tem sucesso, ajustando o estado durante o
 * próprio render (em vez de useEffect) — evita o re-render em cascata que o
 * lint (react-hooks/set-state-in-effect) sinaliza para setState síncrono em efeito.
 */
function useFecharAoSucesso(sucessoEm: number | undefined, setAberto: (aberto: boolean) => void) {
  const [ultimoSucessoEm, setUltimoSucessoEm] = useState(sucessoEm);
  if (sucessoEm !== ultimoSucessoEm) {
    setUltimoSucessoEm(sucessoEm);
    if (sucessoEm) setAberto(false);
  }
}

/** RF-028/ADR-007 — tipo Pessoa ou Empresa/PJ envolvida determina os campos exibidos. */
export function FormularioPessoaEnvolvida({ clienteId }: { clienteId: string }) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<"PESSOA" | "EMPRESA">("PESSOA");
  const [cpf, setCpf] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [estado, formAction, pendente] = useActionState(
    adicionarPessoaEnvolvidaAction.bind(null, clienteId),
    {},
  );

  useFecharAoSucesso(estado.sucessoEm, setAberto);

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="text-[14px] font-medium text-azul-esc hover:underline"
      >
        + Adicionar pessoa envolvida
      </button>
    );
  }

  return (
    <form action={formAction} className="flex w-full flex-col gap-3 rounded-cartao border border-linha bg-branco p-4">
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-1.5 text-[14px] text-tinta">
          <input
            type="radio"
            name="tipo"
            value="PESSOA"
            checked={tipo === "PESSOA"}
            onChange={() => setTipo("PESSOA")}
            className="accent-verde"
          />
          Pessoa
        </label>
        <label className="flex items-center gap-1.5 text-[14px] text-tinta">
          <input
            type="radio"
            name="tipo"
            value="EMPRESA"
            checked={tipo === "EMPRESA"}
            onChange={() => setTipo("EMPRESA")}
            className="accent-verde"
          />
          Empresa/PJ envolvida
        </label>
      </div>
      <input name="nome" required placeholder={tipo === "EMPRESA" ? "Razão social" : "Nome"} className={inputClass} />
      {tipo === "PESSOA" ? (
        <input
          name="cpf"
          value={cpf}
          onChange={(evento) => setCpf(mascararCpf(evento.target.value))}
          inputMode="numeric"
          placeholder="CPF (opcional): 000.000.000-00"
          className={inputClass}
        />
      ) : (
        <input
          name="cnpj"
          value={cnpj}
          onChange={(evento) => setCnpj(mascararCnpj(evento.target.value))}
          autoCapitalize="characters"
          placeholder="CNPJ (opcional): 00.000.000/0000-00"
          className={inputClass}
        />
      )}
      <CampoTelefone name="telefone" className={inputClass} />
      <input name="email" required type="email" placeholder="E-mail" className={inputClass} />
      <label className="flex items-center gap-2 text-[14px] text-tinta">
        <input type="checkbox" name="temAcesso" className="h-4 w-4 accent-verde" />
        É um colaborador? Um e-mail será enviado para definir a senha de acesso.
      </label>
      {estado.erro && <p className="text-[14px] text-critico">{estado.erro}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pendente}
          className="min-h-11 rounded-controle bg-tinta px-4 py-2 text-[14px] font-medium text-branco hover:bg-tinta2 hover:text-branco disabled:opacity-60"
        >
          {pendente ? "Salvando…" : "Salvar"}
        </button>
        <button
          type="button"
          onClick={() => setAberto(false)}
          className="px-4 py-2 text-[14px] text-cinza hover:text-tinta"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function FormularioDocumento({ clienteId }: { clienteId: string }) {
  const [aberto, setAberto] = useState(false);
  const [estado, formAction, pendente] = useActionState(
    adicionarDocumentoAction.bind(null, clienteId),
    {},
  );

  useFecharAoSucesso(estado.sucessoEm, setAberto);

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="text-[14px] font-medium text-azul-esc hover:underline"
      >
        + Adicionar link do Drive
      </button>
    );
  }

  return (
    <form action={formAction} className="flex w-full flex-col gap-3 rounded-cartao border border-linha bg-branco p-4">
      <input name="nome" required placeholder="Nome do documento" className={inputClass} />
      <input name="link" required type="url" placeholder="Link do Google Drive" className={inputClass} />
      <CampoClassificacaoDocumento />
      {estado.erro && <p className="text-[14px] text-critico">{estado.erro}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pendente}
          className="min-h-11 rounded-controle bg-tinta px-4 py-2 text-[14px] font-medium text-branco hover:bg-tinta2 hover:text-branco disabled:opacity-60"
        >
          {pendente ? "Salvando…" : "Salvar"}
        </button>
        <button
          type="button"
          onClick={() => setAberto(false)}
          className="px-4 py-2 text-[14px] text-cinza hover:text-tinta"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function BotaoCriarAcesso({ clienteId }: { clienteId: string }) {
  const [pendente, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [convite, setConvite] = useState<"enviado" | "nao_configurado" | "falha_no_envio" | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  return (
    <div>
      {!link && (
        <button
          type="button"
          disabled={pendente}
          onClick={() =>
            startTransition(async () => {
              const resultado = await criarAcessoAction(clienteId);
              setErro(resultado.erro ?? null);
              setConvite(resultado.convite ?? null);
              setLink(resultado.link ?? null);
              setCopiado(false);
            })
          }
          className="min-h-11 rounded-controle border border-linha px-4 py-2 text-[14px] font-medium text-tinta hover:border-azul disabled:opacity-60"
        >
          {pendente ? "Criando…" : "Criar acesso do cliente"}
        </button>
      )}
      {erro && <p className="mt-2 text-[14px] text-critico">{erro}</p>}
      {link && convite && (
        <div className="mt-4 max-w-2xl rounded-cartao border border-linha bg-branco p-4" role="status">
          <p className="font-[family-name:var(--font-interface)] text-[14px] font-medium text-tinta">
            {convite === "enviado"
              ? "Convite enviado por e-mail."
              : convite === "nao_configurado"
                ? "E-mail não configurado; compartilhe o link manualmente."
                : "Não foi possível enviar o e-mail; compartilhe o link manualmente."}
          </p>
          <p className="mt-2 font-[family-name:var(--font-leitura)] text-[14px] text-cinza">
            Link válido por 7 dias e de uso único. Quem tiver o link poderá definir a senha desta conta.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              aria-label="Link para definir a senha do cliente"
              readOnly
              value={link}
              onFocus={(evento) => evento.currentTarget.select()}
              className={`${inputClass} min-w-0 flex-1 break-all`}
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setCopiado(true);
                } catch {
                  setCopiado(false);
                }
              }}
              className="min-h-11 rounded-controle border border-linha px-4 py-2 text-[14px] font-medium text-tinta hover:border-azul"
            >
              {copiado ? "Link copiado" : "Copiar link"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function BotaoReenviarConviteCliente({
  clienteId,
  email,
}: {
  clienteId: string;
  email: string;
}) {
  const [pendente, startTransition] = useTransition();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{
    convite: "enviado" | "nao_configurado" | "falha_no_envio";
    link: string;
    destinatario: string;
  } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const confirmacaoId = `confirmar-reenvio-convite-${clienteId}`;

  function reenviar() {
    setConfirmando(false);
    setErro(null);
    setResultado(null);
    setCopiado(false);
    startTransition(async () => {
      const resposta = await reenviarConviteClienteAction(clienteId);
      if (resposta.erro) {
        setErro(resposta.erro);
        return;
      }
      if (resposta.convite && resposta.link && resposta.destinatario) {
        setResultado({
          convite: resposta.convite,
          link: resposta.link,
          destinatario: resposta.destinatario,
        });
      }
    });
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={confirmando}
        aria-controls={confirmacaoId}
        disabled={pendente}
        onClick={() => {
          setErro(null);
          setConfirmando((aberto) => !aberto);
        }}
        className="min-h-11 rounded-controle border border-linha px-4 py-2 font-[family-name:var(--font-interface)] text-[14px] font-medium text-azul-esc hover:border-azul-esc disabled:opacity-60"
      >
        {pendente ? "Reenviando…" : "Reenviar convite"}
      </button>

      {confirmando && (
        <div id={confirmacaoId} className="mt-3 max-w-2xl rounded-controle border border-linha bg-papel px-4 py-3">
          <p className="font-[family-name:var(--font-leitura)] text-[14px] leading-5 text-tinta">
            O novo convite será enviado para <strong className="break-all">{email}</strong> e substituirá o link anterior. Ele valerá por 7 dias.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              className="min-h-11 rounded-controle border border-linha bg-branco px-4 py-2 font-[family-name:var(--font-interface)] text-[14px] text-tinta hover:bg-papel"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={pendente}
              onClick={reenviar}
              className="min-h-11 rounded-controle bg-tinta px-4 py-2 font-[family-name:var(--font-interface)] text-[14px] font-semibold text-branco hover:bg-tinta2 hover:text-branco disabled:opacity-60"
            >
              {pendente ? "Reenviando…" : "Confirmar reenvio"}
            </button>
          </div>
        </div>
      )}

      {erro && <p role="alert" className="mt-3 text-[14px] text-critico">{erro}</p>}

      {resultado && (
        <div className="mt-3 max-w-2xl rounded-cartao border border-linha bg-branco p-4" role="status">
          <p className="font-[family-name:var(--font-interface)] text-[14px] font-medium text-tinta">
            {resultado.convite === "enviado"
              ? `Convite reenviado para ${resultado.destinatario}.`
              : resultado.convite === "nao_configurado"
                ? `E-mail não configurado. Compartilhe o novo link com ${resultado.destinatario}.`
                : `Não foi possível enviar o e-mail. Compartilhe o novo link com ${resultado.destinatario}.`}
          </p>
          <p className="mt-2 font-[family-name:var(--font-leitura)] text-[14px] leading-5 text-cinza">
            O link vale por 7 dias, só pode ser usado uma vez e substitui o convite anterior.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              aria-label="Novo link para definir a senha do cliente"
              readOnly
              value={resultado.link}
              onFocus={(evento) => evento.currentTarget.select()}
              className={`${inputClass} min-w-0 flex-1 break-all`}
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(resultado.link);
                  setCopiado(true);
                } catch {
                  setCopiado(false);
                }
              }}
              className="min-h-11 rounded-controle border border-linha px-4 py-2 font-[family-name:var(--font-interface)] text-[14px] font-medium text-tinta hover:border-azul"
            >
              {copiado ? "Link copiado" : "Copiar link"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function BotaoAlternarAcesso({
  clienteId,
  usuarioId,
  ativo,
}: {
  clienteId: string;
  usuarioId: string;
  ativo: boolean;
}) {
  const [pendente, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  return (
    <>
      <button
        type="button"
        disabled={pendente}
        onClick={() => {
          setErro(null);
          startTransition(async () => {
            const resultado = await definirAcessoAtivoAction(clienteId, usuarioId, !ativo);
            if (resultado.erro) setErro(resultado.erro);
          });
        }}
        className="text-[14px] font-medium text-azul-esc hover:underline disabled:opacity-60"
      >
        {ativo ? "Bloquear acesso ao portal" : "Desbloquear acesso ao portal"}
      </button>
      {erro && <p role="alert" className="w-full text-[13px] text-critico">{erro}</p>}
    </>
  );
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Desativação do cadastro do cliente, claramente separada do acesso ao portal. Como no protótipo 06-clientes, a
 * confirmação oferece, já marcada, bloquear também o portal e os acessos das pessoas da empresa; a reativação oferece
 * devolver só os acessos bloqueados junto (docs/analises/desativar-cliente-bloquear-acessos.md).
 */
export function BotaoDesativarCliente({
  clienteId,
  nome,
  ativo,
  instancia,
  acessosAtivos = 0,
  acessosBloqueadosComCliente = 0,
}: {
  clienteId: string;
  nome: string;
  ativo: boolean;
  instancia: string;
  /** Acessos da empresa que a desativação bloquearia. */
  acessosAtivos?: number;
  /** Acessos bloqueados junto com a desativação, que a reativação pode devolver. */
  acessosBloqueadosComCliente?: number;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pendente, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [comAcessos, setComAcessos] = useState(true);
  const dialogId = `desativar-cliente-${instancia}-${clienteId}`;
  const compacto = instancia.startsWith("lista-");
  const acessosDaAcao = ativo ? acessosAtivos : acessosBloqueadosComCliente;
  // Reativar sem acesso marcado não precisa de confirmação, como antes.
  const pedeConfirmacao = ativo || acessosBloqueadosComCliente > 0;

  function alterarAtivo(novoEstado: boolean) {
    setErro(null);
    startTransition(async () => {
      const resultado = await definirAtivoAction(clienteId, "cliente", clienteId, novoEstado, acessosDaAcao > 0 && comAcessos);
      if (resultado.erro) {
        setErro(resultado.erro);
        return;
      }
      dialogRef.current?.close();
    });
  }

  return (
    <>
      <button
        type="button"
        disabled={pendente}
        aria-label={`${ativo ? "Desativar" : "Reativar"} cliente ${nome}`}
        onClick={() => {
          setErro(null);
          setComAcessos(true);
          if (pedeConfirmacao) dialogRef.current?.showModal();
          else alterarAtivo(true);
        }}
        className={`inline-flex items-center justify-center whitespace-nowrap rounded-controle border font-[family-name:var(--font-interface)] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azul-esc disabled:opacity-60 ${compacto ? "min-h-8 w-fit px-2.5 py-1 text-[12px]" : "min-h-9 px-3 py-1.5 text-[13px]"} ${
          ativo
            ? "border-[#E4A9A9] bg-[#FFF7F7] text-critico hover:bg-[#FDE9E9]"
            : "border-linha bg-branco text-azul-esc hover:border-azul"
        }`}
      >
        {pendente
          ? compacto
            ? ativo ? "Desativando…" : "Reativando…"
            : ativo ? "Desativando cliente…" : "Reativando cliente…"
          : compacto
            ? ativo ? "Desativar" : "Reativar"
            : ativo ? "Desativar cliente" : "Reativar cliente"}
      </button>

      {pedeConfirmacao && (
        <dialog
          ref={dialogRef}
          aria-labelledby={`${dialogId}-titulo`}
          aria-describedby={`${dialogId}-efeito`}
          onClick={(event) => {
            if (event.target === dialogRef.current && !pendente) dialogRef.current?.close();
          }}
          className={`fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[480px] overflow-y-auto border-0 bg-transparent p-0 text-tinta backdrop:bg-tinta/60 ${pendente ? "" : "backdrop:cursor-pointer"}`}
        >
          <div className="overflow-hidden rounded-controle border border-linha bg-branco shadow-2xl">
            <div className="border-b border-linha bg-papel px-5 py-5 sm:px-6">
              <p className={`text-[12px] font-semibold ${ativo ? "text-critico" : "text-azul-esc"}`}>Cadastro do cliente</p>
              <h2 id={`${dialogId}-titulo`} className="mt-1 text-[20px] font-semibold text-tinta">
                {ativo ? "Desativar" : "Reativar"} {nome}?
              </h2>
            </div>
            <div className="px-5 py-5 sm:px-6">
              <p id={`${dialogId}-efeito`} className="text-[14px] leading-6 text-tinta">
                {ativo
                  ? "O cadastro sairá das listas de clientes ativos e ficará somente para consulta. Os projetos e registros vinculados deixarão de ficar disponíveis enquanto ele estiver desativado. O histórico será preservado e você poderá reativá-lo depois."
                  : "O cadastro, os projetos e os registros vinculados voltam a ficar disponíveis."}
              </p>
              {acessosDaAcao > 0 && (
                <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-[14px] leading-5 text-tinta">
                  <input
                    type="checkbox"
                    checked={comAcessos}
                    disabled={pendente}
                    onChange={(evento) => setComAcessos(evento.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-tinta"
                  />
                  <span>
                    {ativo
                      ? "Bloquear também o portal do cliente e os acessos das pessoas da empresa"
                      : "Desbloquear também os acessos bloqueados junto com a desativação"}
                    <span className="block text-[13px] text-cinza">{plural(acessosDaAcao, "acesso", "acessos")}</span>
                  </span>
                </label>
              )}
              {erro && <p role="alert" className="mt-4 text-[13px] text-critico">{erro}</p>}
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  autoFocus
                  disabled={pendente}
                  onClick={() => dialogRef.current?.close()}
                  className="min-h-10 rounded-controle border border-linha px-4 py-2 font-[family-name:var(--font-interface)] text-[14px] font-medium text-tinta hover:bg-papel disabled:opacity-60"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => alterarAtivo(!ativo)}
                  className={`min-h-10 rounded-controle px-4 py-2 font-[family-name:var(--font-interface)] text-[14px] font-semibold text-branco hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 ${ativo ? "bg-critico focus-visible:outline-critico" : "bg-azul-esc focus-visible:outline-azul-esc"}`}
                >
                  {ativo ? (pendente ? "Desativando…" : "Desativar cadastro") : (pendente ? "Reativando…" : "Reativar cadastro")}
                </button>
              </div>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

/**
 * RF-039 — desativar/reativar. A confirmação explica o efeito antes de acontecer, porque
 * "desativar" some com o registro das listagens sem apagá-lo, e essa diferença é
 * justamente o que a Talita precisa entender para usar o botão sem medo.
 */
export function BotaoDesativar({
  clienteId,
  entidade,
  id,
  ativo,
  efeito,
  tamanho = "normal",
}: {
  clienteId: string;
  entidade: EntidadeDesativavel;
  id: string;
  ativo: boolean;
  /** O que sai do ar ao desativar — dito em português, não em nome de tabela. */
  efeito: string;
  tamanho?: "normal" | "pequeno";
}) {
  const [pendente, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  const classe =
    tamanho === "pequeno"
      ? "text-[13px] font-medium text-azul-esc hover:underline disabled:opacity-60"
      : "text-[14px] font-medium text-azul-esc hover:underline disabled:opacity-60";

  function executar() {
    startTransition(async () => {
      const resultado = await definirAtivoAction(clienteId, entidade, id, !ativo);
      setErro(resultado.erro ?? null);
      setConfirmando(false);
    });
  }

  if (confirmando) {
    return (
      <span className="flex flex-col gap-1.5">
        <span className="text-[13px] text-cinza">{efeito} Você pode reativar depois.</span>
        <span className="flex gap-3">
          <button type="button" onClick={executar} disabled={pendente} className={classe}>
            {pendente ? "Desativando…" : "Confirmar"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmando(false)}
            className="text-[13px] text-cinza hover:text-tinta"
          >
            Cancelar
          </button>
        </span>
      </span>
    );
  }

  return (
    <span>
      <button
        type="button"
        disabled={pendente}
        onClick={() => (ativo ? setConfirmando(true) : executar())}
        className={classe}
      >
        {ativo ? "Desativar" : pendente ? "Reativando…" : "Reativar"}
      </button>
      {erro && <p className="mt-1 text-[13px] text-critico">{erro}</p>}
    </span>
  );
}


export function RevisaoDocumentos({ clienteId, documentos, projetos }: {
  clienteId: string;
  documentos: { id: string; nome: string; projetoId: string | null; classificacao: keyof typeof rotulosClassificacao }[];
  projetos: { id: string; nome: string }[];
}) {
  const [projeto, setProjeto] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [estado, salvar, pendente] = useActionState(classificarDocumentosAction.bind(null, clienteId), {});
  const visiveis = documentos.filter(d => !projeto || (d.projetoId ?? "cliente") === projeto);

  return <details className="mt-3 rounded-controle border border-linha p-3 text-[13px]">
    <summary className="cursor-pointer font-medium text-azul-esc">Revisar documentos em lote</summary>
    <form action={salvar} className="mt-3 grid gap-2">
      <label className="grid gap-1">Documentos para revisar
        <select className={inputClass} value={projeto} onChange={e => { setProjeto(e.target.value); setSelecionados([]); }}>
          <option value="">Todos deste cliente</option><option value="cliente">Somente do cadastro do cliente</option>
          {projetos.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </label>
      <label><input type="checkbox" checked={visiveis.length > 0 && selecionados.length === visiveis.length}
        onChange={e => setSelecionados(e.target.checked ? visiveis.map(d => d.id) : [])} /> Selecionar todos</label>
      {visiveis.map(d => <label key={d.id} className="break-words">
        <input name="documento" type="checkbox" value={d.id} checked={selecionados.includes(d.id)}
          onChange={e => setSelecionados(e.target.checked ? [...selecionados, d.id] : selecionados.filter(id => id !== d.id))} />
        {" "}{d.nome} · {rotulosClassificacao[d.classificacao]}
      </label>)}
      <CampoClassificacaoDocumento />
      <button disabled={pendente || !selecionados.length} className="min-h-11 rounded-controle bg-tinta px-3 py-2 text-branco disabled:opacity-60">Aplicar classificação</button>
      {estado.erro && <p role="alert" className="text-critico">{estado.erro}</p>}
      {estado.aviso && <p role="status">{estado.aviso}</p>}
    </form>
  </details>;
}
