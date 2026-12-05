"use client";
/**
 * Formulários da aba "Prestadores de serviço": cadastrar, editar nome e CNPJ, desativar e reativar. Validação e permissão ficam no
 * servidor; aqui só a máscara do CNPJ e as mensagens.
 */

import { useActionState, useState } from "react";
import { mascararCnpj } from "@/lib/formatacao";
import { botaoPrimario, botaoSecundarioPequeno } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import {
  alternarPrestadorAction,
  atualizarPrestadorAction,
  criarPrestadorAction,
  type EstadoPrestador,
} from "./prestadores-actions";

function Mensagem({ estado }: { estado: EstadoPrestador }) {
  if (!estado) return null;
  return (
    <p role={estado.sucesso ? "status" : "alert"} className={`text-sm ${estado.sucesso ? "text-verde-esc" : "text-critico"}`}>
      {estado.mensagem}
    </p>
  );
}

function CamposPrestador({ nome, cnpj, rotulo }: { nome?: string; cnpj?: string | null; rotulo?: string }) {
  const [valorCnpj, definirCnpj] = useState(cnpj ? mascararCnpj(cnpj) : "");
  return (
    <>
      <Campo label="Nome do prestador" obrigatorio>
        <input
          name="nome"
          required
          maxLength={200}
          defaultValue={nome}
          autoComplete="off"
          aria-label={rotulo ? `Nome do prestador ${rotulo}` : undefined}
          className={inputClass}
        />
      </Campo>
      <Campo label="CNPJ">
        <input
          name="cnpj"
          value={valorCnpj}
          onChange={(evento) => definirCnpj(mascararCnpj(evento.target.value))}
          autoComplete="off"
          autoCapitalize="characters"
          placeholder="00.000.000/0000-00"
          aria-label={rotulo ? `CNPJ do prestador ${rotulo}` : undefined}
          className={inputClass}
        />
      </Campo>
    </>
  );
}

export function FormularioNovoPrestador() {
  // `cadastrados` conta os cadastros com sucesso: a chave do fieldset muda e os campos voltam vazios; num erro, ficam como estavam.
  const [estado, enviar, pendente] = useActionState(
    async (anterior: (EstadoPrestador & { cadastrados: number }) | null, form: FormData) => {
      const resultado = await criarPrestadorAction(anterior, form);
      return resultado && { ...resultado, cadastrados: (anterior?.cadastrados ?? 0) + (resultado.sucesso ? 1 : 0) };
    },
    null,
  );
  return (
    <form action={enviar} className="space-y-4">
      <fieldset key={estado?.cadastrados ?? 0} disabled={pendente} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <CamposPrestador />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pendente} className={botaoPrimario}>{pendente ? "Cadastrando…" : "Cadastrar prestador"}</button>
        <Mensagem estado={estado} />
      </div>
    </form>
  );
}

export function FormularioEditarPrestador({ id, nome, cnpj }: { id: string; nome: string; cnpj: string | null }) {
  const [estado, enviar, pendente] = useActionState(atualizarPrestadorAction, null);
  return (
    <details className="w-full">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-azul-esc underline md:min-h-8">Editar</summary>
      <form action={enviar} className="mt-3 space-y-3">
        <input type="hidden" name="id" value={id} />
        <fieldset disabled={pendente} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <CamposPrestador nome={nome} cnpj={cnpj} rotulo={nome} />
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pendente} className={botaoSecundarioPequeno}>{pendente ? "Salvando…" : "Salvar"}</button>
          <Mensagem estado={estado} />
        </div>
      </form>
    </details>
  );
}

export function FormularioAlternarPrestador({ id, nome, ativo }: { id: string; nome: string; ativo: boolean }) {
  const [estado, enviar, pendente] = useActionState(alternarPrestadorAction, null);
  return (
    <form action={enviar} className="space-y-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="ativo" value={ativo ? "false" : "true"} />
      <button type="submit" disabled={pendente} aria-label={`${ativo ? "Desativar" : "Reativar"} ${nome}`} className={botaoSecundarioPequeno}>
        {pendente ? "Salvando…" : ativo ? "Desativar" : "Reativar"}
      </button>
      {estado && !estado.sucesso && <Mensagem estado={estado} />}
    </form>
  );
}
