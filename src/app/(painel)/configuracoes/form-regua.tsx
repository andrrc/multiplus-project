"use client";

import { useActionState, type ReactNode } from "react";
import { HORARIOS_DE_ENVIO, LIMITES_DA_REGUA } from "@/lib/regua-prazo";
import type { ConfiguracaoDaReguaNaTela } from "@/lib/notificacoes";
import { inputClass } from "@/ui/campo";
import { botaoPrimario } from "@/ui/botoes";
import { atualizarReguaAction, type EstadoRegua } from "../notificacoes/actions";

const NOVO = <span className="ml-1.5 rounded-full bg-azul-cl px-1.5 py-0.5 align-middle text-[11px] font-semibold text-azul-esc">Novo</span>;

function Linha({ id, titulo, descricao, children }: { id?: string; titulo: ReactNode; descricao: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-linha py-3.5 last:border-b-0">
      <label htmlFor={id} className="min-w-0 flex-1 basis-[300px]">
        <span className="block font-[family-name:var(--font-interface)] text-sm font-medium">{titulo}</span>
        <span className="mt-0.5 block text-[13px] text-cinza">{descricao}</span>
      </label>
      <div className="flex items-center gap-2 text-sm text-cinza">{children}</div>
    </div>
  );
}

const numero = `${inputClass} w-20 text-center tabular-nums`;

/**
 * Régua de avisos de prazo (Fase 6.1, protótipo 08-configuracoes, "Avisos de prazo" e "Envio diário"). O servidor repete os limites
 * e só a administração salva; o escalonamento ao cliente aparece desligado até o portal do cliente existir (decisão 4a).
 */
export function FormRegua({ regua }: { regua: ConfiguracaoDaReguaNaTela }) {
  const [estado, formAction, enviando] = useActionState(atualizarReguaAction, {} as EstadoRegua);
  return (
    <form action={formAction} aria-label="Avisos de prazo">
      <Linha id="antecedenciaPadrao" titulo="Primeiro aviso" descricao="Padrão para tarefas novas e para as subtarefas delas. Cada tarefa pode ter o seu próprio valor.">
        <input id="antecedenciaPadrao" name="antecedenciaPadrao" type="number" required defaultValue={regua.antecedenciaPadrao}
          min={LIMITES_DA_REGUA.antecedenciaPadrao.min} max={LIMITES_DA_REGUA.antecedenciaPadrao.max} className={numero} />
        <span className="whitespace-nowrap">dias antes do prazo</span>
      </Linha>
      <Linha id="lembreteVespera" titulo={<>Lembrete na véspera{NOVO}</>} descricao="Um dia antes do prazo, se o item ainda estiver aberto.">
        <input id="lembreteVespera" name="lembreteVespera" type="checkbox" defaultChecked={regua.lembreteVespera} className="size-5 accent-tinta" />
      </Linha>
      <Linha id="avisoAtrasoACadaDias" titulo={<>Aviso de atraso{NOVO}</>} descricao="Ao responsável, a partir do dia seguinte ao prazo. Repete até o item ser concluído e pausa enquanto ele está em conferência.">
        <span>a cada</span>
        <input id="avisoAtrasoACadaDias" name="avisoAtrasoACadaDias" type="number" required defaultValue={regua.avisoAtrasoACadaDias}
          min={LIMITES_DA_REGUA.avisoAtrasoACadaDias.min} max={LIMITES_DA_REGUA.avisoAtrasoACadaDias.max} className={numero} />
        <span>dias</span>
      </Linha>
      <Linha id="escalarAdminAposDias" titulo={<>Escalonar à administração{NOVO}</>} descricao="Avisa a administração, uma vez, quando um item da equipe ou de colaborador externo passa deste atraso. O aviso traz o botão Cobrar responsável.">
        <span>após</span>
        <input id="escalarAdminAposDias" name="escalarAdminAposDias" type="number" required defaultValue={regua.escalarAdminAposDias}
          min={LIMITES_DA_REGUA.escalarAdminAposDias.min} max={LIMITES_DA_REGUA.escalarAdminAposDias.max} className={numero} />
        <span className="whitespace-nowrap">dias de atraso</span>
      </Linha>
      <Linha titulo="Escalonar ao cliente" descricao="Disponível com o portal do cliente.">
        <input type="checkbox" disabled aria-label="Escalonar ao cliente (disponível com o portal do cliente)" className="size-5" />
      </Linha>
      <Linha id="horarioEnvio" titulo="Horário do envio" descricao="Horário de Brasília. Os avisos saem uma vez por dia, a partir deste horário.">
        <select id="horarioEnvio" name="horarioEnvio" defaultValue={String(regua.horarioEnvio)} className={`${inputClass} w-28 tabular-nums`}>
          {HORARIOS_DE_ENVIO.map((hora) => <option key={hora} value={hora}>{String(hora).padStart(2, "0")}:00</option>)}
        </select>
      </Linha>
      <div className="mt-2 flex flex-wrap items-center justify-end gap-3 border-t border-linha pt-4">
        {estado.erro ? <p role="alert" className="text-[13px] text-critico">{estado.erro}</p> : null}
        {estado.ok && !enviando ? <p role="status" className="text-[13px] text-verde-esc">Alterações salvas.</p> : null}
        <button disabled={enviando} className={botaoPrimario}>{enviando ? "Salvando…" : "Salvar alterações"}</button>
      </div>
    </form>
  );
}
