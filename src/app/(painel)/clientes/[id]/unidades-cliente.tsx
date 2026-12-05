"use client";

import { useActionState, useState } from "react";
import { formatarDataHoraBrasilia } from "@/lib/datas";
import { formatarCnpj, mascararCnpj } from "@/lib/formatacao";
import type { listarUnidadesAdministracao } from "@/lib/unidades-cliente";
import { botaoPrimarioPequeno, botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { Campo, Etiqueta, inputClass } from "@/ui/campo";
import { Cartao } from "@/ui/cartao";
import { salvarPastaDriveUnidadeAction } from "./pasta-drive-actions";
import { definirUnidadeAtivaAction, salvarUnidadeAction } from "./unidades-actions";

type Unidade = Awaited<ReturnType<typeof listarUnidadesAdministracao>>[number];

function FormularioUnidade({ clienteId, unidade }: { clienteId: string; unidade?: Unidade }) {
  const [cnpj, setCnpj] = useState("");
  const [erro, enviar, pendente] = useActionState(async (estado: string | null, dados: FormData) => {
    const erro = await salvarUnidadeAction(clienteId, unidade?.id ?? null, estado, dados);
    if (!erro) setCnpj("");
    return erro;
  }, null);

  return (
    <form action={enviar} className="mt-3 space-y-3">
      <Campo label="Nome da unidade" obrigatorio>
        <input name="nome" required maxLength={120} defaultValue={unidade?.nome} className={inputClass} />
      </Campo>
      {!unidade && (
        <Campo label="CNPJ da unidade" obrigatorio>
          <input name="cnpj" required autoCapitalize="characters" value={cnpj} onChange={(evento) => setCnpj(mascararCnpj(evento.target.value))} className={inputClass} />
        </Campo>
      )}
      {erro && <p role="alert" className="text-sm text-critico">{erro}</p>}
      <button disabled={pendente} className={botaoPrimarioPequeno}>{unidade ? "Salvar nome" : "Cadastrar unidade"}</button>
    </form>
  );
}

/** Fase 5.2b — formulário do link da pasta da unidade, com a mesma validação da pasta da empresa. */
function FormularioPastaUnidade({ clienteId, unidade }: { clienteId: string; unidade: Unidade }) {
  const [erro, enviar, pendente] = useActionState(salvarPastaDriveUnidadeAction.bind(null, clienteId, unidade.id, false), null);
  return (
    <form action={enviar} className="mt-3 space-y-3">
      <Campo label={`Link da pasta da unidade ${unidade.nome} no Google Drive`} obrigatorio>
        <input
          name="url"
          type="url"
          required
          maxLength={500}
          inputMode="url"
          defaultValue={unidade.pastaDrive?.url ?? undefined}
          placeholder="https://drive.google.com/drive/folders/…"
          className={inputClass}
        />
      </Campo>
      {erro && <p role="alert" className="text-sm text-critico">{erro}</p>}
      <button disabled={pendente} className={botaoPrimarioPequeno}>Salvar link</button>
    </form>
  );
}

function RemoverPastaUnidade({ clienteId, unidade }: { clienteId: string; unidade: Unidade }) {
  const [erro, enviar, pendente] = useActionState(salvarPastaDriveUnidadeAction.bind(null, clienteId, unidade.id, true), null);
  return (
    <form action={enviar}>
      <button disabled={pendente} className={botaoSecundarioPequeno}>
        Remover link<span className="sr-only"> da pasta da unidade {unidade.nome}</span>
      </button>
      {erro && <p role="alert" className="mt-2 text-sm text-critico">{erro}</p>}
    </form>
  );
}

/** Pasta própria da unidade ou, sem ela, a indicação de que vale a da empresa (decisão 2a). */
function PastaDaUnidade({ clienteId, unidade, editavel, temPastaEmpresa }: {
  clienteId: string;
  unidade: Unidade;
  editavel: boolean;
  temPastaEmpresa: boolean;
}) {
  const url = unidade.pastaDrive?.url;
  const pasta = url && unidade.pastaDrive ? { ...unidade.pastaDrive, url } : null;
  return (
    <div className="text-sm">
      {pasta ? (
        <p className="min-w-0">
          <a href={pasta.url} target="_blank" rel="noopener noreferrer" title={pasta.url} className="text-azul-esc hover:underline">
            Abrir pasta da unidade <span aria-hidden="true" className="text-faint">↗</span>
            <span className="sr-only">{unidade.nome} (abre em nova aba)</span>
          </a>
          <span className="mt-0.5 block text-xs text-cinza">
            Atualizado {pasta.atualizadoPor ? `por ${pasta.atualizadoPor.nome} ` : ""}em <span className="tabular-nums">{formatarDataHoraBrasilia(pasta.atualizadoEm)}</span>
          </span>
        </p>
      ) : (
        <p className="text-cinza">{temPastaEmpresa ? "Usa a pasta da empresa." : "Sem pasta do Drive."}</p>
      )}
      {editavel && (
        <div className="mt-1 flex flex-wrap items-start gap-3">
          <details className="min-w-0 flex-1 basis-full">
            <summary className="cursor-pointer py-2 text-sm font-medium text-azul-esc">
              {pasta ? "Trocar pasta" : "Cadastrar pasta própria"}<span className="sr-only"> da unidade {unidade.nome}</span>
            </summary>
            <FormularioPastaUnidade key={pasta?.url ?? "nova"} clienteId={clienteId} unidade={unidade} />
          </details>
          {pasta && <RemoverPastaUnidade clienteId={clienteId} unidade={unidade} />}
        </div>
      )}
    </div>
  );
}

function AtivacaoUnidade({ clienteId, unidade }: { clienteId: string; unidade: Unidade }) {
  const [erro, enviar, pendente] = useActionState(definirUnidadeAtivaAction.bind(null, clienteId, unidade.id, !unidade.ativo), null);
  return (
    <form action={enviar} className="space-y-2">
      <button disabled={pendente} className={botaoSecundario}>{unidade.ativo ? "Desativar" : "Reativar"}</button>
      {erro && <p role="alert" className="text-sm text-critico">{erro}</p>}
    </form>
  );
}

export function UnidadesCliente({ clienteId, ativo, unidades, temPastaEmpresa }: {
  clienteId: string;
  ativo: boolean;
  unidades: Unidade[];
  temPastaEmpresa: boolean;
}) {
  return (
    <section id="unidades" aria-label="Unidades do cliente">
      <Cartao titulo="Unidades do cliente" semMargem>
        {!unidades.some((unidade) => unidade.principal) && (
          <p className="border-b border-linha px-5 py-3 text-sm text-cinza">A unidade principal está pendente. Confira o CNPJ do cadastro.</p>
        )}
        <ul>
          {unidades.map((unidade) => (
            <li key={unidade.id} className="space-y-2 border-t border-linha px-5 py-4 first:border-t-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words font-medium">{unidade.nome}</span>
                {unidade.principal && <Etiqueta>Principal</Etiqueta>}
                {!unidade.ativo && <Etiqueta tom="apagado">Desativada</Etiqueta>}
              </div>
              <p className="text-sm text-cinza">{formatarCnpj(unidade.cnpj)} · {unidade._count.projetos} {unidade._count.projetos === 1 ? "projeto ativo" : "projetos ativos"}</p>
              {unidade.ativo && <PastaDaUnidade clienteId={clienteId} unidade={unidade} editavel={ativo} temPastaEmpresa={temPastaEmpresa} />}
              {ativo && (
                <div className="flex flex-wrap items-start gap-3">
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer py-2 text-sm font-medium text-azul-esc">Editar nome</summary>
                    <FormularioUnidade key={unidade.nome} clienteId={clienteId} unidade={unidade} />
                  </details>
                  {!unidade.principal && <AtivacaoUnidade key={String(unidade.ativo)} clienteId={clienteId} unidade={unidade} />}
                </div>
              )}
            </li>
          ))}
        </ul>
        {ativo && (
          <details className="border-t border-linha px-5 py-4">
            <summary className="cursor-pointer text-sm font-medium text-azul-esc">Nova unidade</summary>
            <FormularioUnidade clienteId={clienteId} />
          </details>
        )}
      </Cartao>
    </section>
  );
}
