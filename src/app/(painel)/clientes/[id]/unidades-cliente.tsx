"use client";

import { useActionState, useState } from "react";
import { formatarCnpj, mascararCnpj } from "@/lib/formatacao";
import type { listarUnidadesAdministracao } from "@/lib/unidades-cliente";
import { botaoPrimarioPequeno, botaoSecundario } from "@/ui/botoes";
import { Campo, Etiqueta, inputClass } from "@/ui/campo";
import { Cartao } from "@/ui/cartao";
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

function AtivacaoUnidade({ clienteId, unidade }: { clienteId: string; unidade: Unidade }) {
  const [erro, enviar, pendente] = useActionState(definirUnidadeAtivaAction.bind(null, clienteId, unidade.id, !unidade.ativo), null);
  return (
    <form action={enviar} className="space-y-2">
      <button disabled={pendente} className={botaoSecundario}>{unidade.ativo ? "Desativar" : "Reativar"}</button>
      {erro && <p role="alert" className="text-sm text-critico">{erro}</p>}
    </form>
  );
}

export function UnidadesCliente({ clienteId, ativo, unidades }: { clienteId: string; ativo: boolean; unidades: Unidade[] }) {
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
