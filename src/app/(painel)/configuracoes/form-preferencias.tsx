"use client";

import { useActionState } from "react";
import type { EventoNotificacao } from "@prisma/client";
import { AVISOS, campoDaPreferencia, EVENTOS_NA_ORDEM, NOME_DO_PERFIL_NOS_AVISOS, PERFIS_DE_AVISO, avisoValeParaPerfil } from "@/lib/avisos-por-perfil";
import { botaoPrimario } from "@/ui/botoes";
import { atualizarPreferenciasAction, type EstadoPreferencias } from "../notificacoes/actions";

type Canais = { email: boolean; inApp: boolean };
const CANAIS = ["email", "inApp"] as const;
const COLUNAS = "md:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]";

/**
 * Tabela única "aviso × perfil" (protótipo 08-configuracoes, Fase 6.3), com um Salvar para tudo. "Não se aplica" onde o aviso não
 * existe para o perfil, pela lista única de `src/lib/avisos-por-perfil.ts`. No celular, cada aviso vira um bloco com os quatro
 * perfis; as caixas são as mesmas, então o formulário envia um valor por caixa.
 */
export function FormPreferencias({ valores }: { valores: Record<string, Canais> }) {
  const [estado, formAction, enviando] = useActionState(atualizarPreferenciasAction, {} as EstadoPreferencias);
  return (
    <form action={formAction} aria-label="Notificações por perfil">
      <div role="table" aria-label="Avisos por perfil" className="text-[13px]">
        <div role="row" className={`hidden gap-3 border-b border-linha pb-2 font-[family-name:var(--font-interface)] text-xs font-semibold text-cinza md:grid ${COLUNAS}`}>
          <span role="columnheader">Aviso</span>
          {PERFIS_DE_AVISO.map((perfil) => <span key={perfil} role="columnheader">{NOME_DO_PERFIL_NOS_AVISOS[perfil]}</span>)}
        </div>
        {EVENTOS_NA_ORDEM.map((evento) => (
          <LinhaDoAviso key={evento} evento={evento} valores={valores} />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-linha pt-4">
        {estado.erro ? <p role="alert" className="text-[13px] text-critico">{estado.erro}</p> : null}
        {estado.ok && !enviando ? <p role="status" className="text-[13px] text-verde-esc">Alterações salvas.</p> : null}
        <button disabled={enviando} className={botaoPrimario}>{enviando ? "Salvando…" : "Salvar alterações"}</button>
      </div>
    </form>
  );
}

function LinhaDoAviso({ evento, valores }: { evento: EventoNotificacao; valores: Record<string, Canais> }) {
  const aviso = AVISOS[evento];
  return (
    <div role="row" className={`grid gap-x-3 gap-y-2 border-b border-linha py-3 md:items-center ${COLUNAS}`}>
      <div role="rowheader" className="min-w-0">
        <span className="block break-words font-[family-name:var(--font-interface)] font-medium text-ink">{aviso.rotulo}</span>
        <span className="mt-0.5 block break-words text-xs text-cinza">{aviso.descricao}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 md:contents">
        {PERFIS_DE_AVISO.map((perfil) => {
          const atual = valores[`${perfil}:${evento}`];
          return (
            <div key={perfil} role="cell" className="min-w-0">
              <span className="block text-xs text-faint md:hidden">{NOME_DO_PERFIL_NOS_AVISOS[perfil]}</span>
              {avisoValeParaPerfil(evento, perfil) ? (
                <span className="flex flex-wrap gap-x-3 font-[family-name:var(--font-interface)] text-xs">
                  {CANAIS.filter((canal) => canal === "email" || !aviso.somenteEmail).map((canal) => (
                    <label key={canal} className="flex min-h-11 items-center gap-1.5 whitespace-nowrap md:min-h-8">
                      <input
                        type="checkbox"
                        name={campoDaPreferencia(canal, perfil, evento)}
                        defaultChecked={atual?.[canal] ?? false}
                        aria-label={`${canal === "email" ? "E-mail" : "Sistema"}: ${aviso.rotulo}, ${NOME_DO_PERFIL_NOS_AVISOS[perfil]}`}
                        className="accent-tinta"
                      />
                      {canal === "email" ? "E-mail" : "Sistema"}
                    </label>
                  ))}
                </span>
              ) : (
                <span className="flex min-h-11 items-center text-xs text-faint md:min-h-8">Não se aplica</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
