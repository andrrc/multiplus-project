"use client";

import { useActionState, useState } from "react";
import type { ConfiguracaoInstrucoes } from "@/lib/instrucoes";
import { ACEITAR_MODELO, LIMITE_MODELOS_ATIVOS, LIMITE_NOME_CONTATO_GERAL, LIMITE_TITULO_MODELO } from "@/lib/instrucoes-regras";
import { botaoPrimario, botaoSecundarioPequeno } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { cadastrarModeloAction, desativarModeloAction, salvarInstrucoesAction, type EstadoInstrucoes } from "./instrucoes-actions";

const CAMPOS = [
  { nome: "videoUrl", rotulo: "Link do vídeo", tipo: "url" },
  { nome: "contatoGeralNome", rotulo: "Nome do contato geral", tipo: "text" },
  { nome: "contatoGeralEmail", rotulo: "E-mail do contato geral", tipo: "email" },
  { nome: "contatoGeralTelefone", rotulo: "Telefone do contato geral", tipo: "tel" },
  { nome: "politicaPrivacidadeUrl", rotulo: "Link da política de privacidade", tipo: "url" },
] as const;

function Mensagem({ estado }: { estado: EstadoInstrucoes }) {
  if (!estado) return null;
  return (
    <p role={estado.sucesso ? "status" : "alert"} className={`text-sm ${estado.sucesso ? "text-verde-esc" : "text-critico"}`}>
      {estado.mensagem}
    </p>
  );
}

export function FormularioConfiguracaoInstrucoes({ configuracao }: { configuracao: ConfiguracaoInstrucoes }) {
  const [estado, enviar, pendente] = useActionState(salvarInstrucoesAction, null);
  const [valores, definirValores] = useState(configuracao);
  return (
    <form action={enviar} className="space-y-4">
      <p className="text-sm text-cinza">Todos os campos são opcionais. Use links HTTPS para o vídeo do YouTube ou Google Drive e para a política de privacidade.</p>
      <fieldset disabled={pendente} className="grid min-w-0 gap-4 sm:grid-cols-2">
        {CAMPOS.map(({ nome, rotulo, tipo }) => (
          <Campo key={nome} label={rotulo}>
            <input name={nome} type={tipo} value={valores[nome] ?? ""}
              maxLength={nome === "contatoGeralNome" ? LIMITE_NOME_CONTATO_GERAL : undefined}
              onChange={(evento) => definirValores((atual) => ({ ...atual, [nome]: evento.target.value }))}
              className={inputClass} />
          </Campo>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pendente} className={botaoPrimario}>{pendente ? "Salvando…" : "Salvar configuração"}</button>
        <Mensagem estado={estado} />
      </div>
    </form>
  );
}

export function FormularioCadastroModelo({ ativos }: { ativos: number }) {
  const [estado, enviar, pendente] = useActionState(cadastrarModeloAction, null);
  const limiteAtingido = ativos >= LIMITE_MODELOS_ATIVOS;
  return (
    <form action={enviar} className="space-y-4">
      <p className="text-sm text-cinza">
        {ativos} de {LIMITE_MODELOS_ATIVOS} modelos ativos. Cada arquivo pode ter até 10 MB.
        {limiteAtingido ? " Desative um modelo para cadastrar outro." : null}
      </p>
      <fieldset disabled={pendente || limiteAtingido} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <Campo label="Título do modelo" obrigatorio>
          <input name="titulo" required maxLength={LIMITE_TITULO_MODELO} className={inputClass} />
        </Campo>
        <Campo label="Arquivo do modelo" obrigatorio>
          <input name="arquivo" type="file" required accept={ACEITAR_MODELO} className={`${inputClass} min-w-0`} />
        </Campo>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pendente || limiteAtingido} className={botaoPrimario}>{pendente ? "Cadastrando…" : "Cadastrar modelo"}</button>
        <Mensagem estado={estado} />
      </div>
    </form>
  );
}

export function FormularioDesativarModelo({ id, titulo }: { id: string; titulo: string }) {
  const [estado, enviar, pendente] = useActionState(desativarModeloAction, null);
  return (
    <form action={enviar} className="space-y-1">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pendente} className={botaoSecundarioPequeno} aria-label={`Desativar ${titulo}`}>
        {pendente ? "Desativando…" : "Desativar"}
      </button>
      <Mensagem estado={estado} />
    </form>
  );
}
