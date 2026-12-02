import type { EventoDoHistorico } from "@/lib/escrita-do-interno";
import { formatarDataHoraBrasilia } from "@/lib/datas";
import { Cartao } from "@/ui/cartao";

/** Dia em que o registro automático entrou no ar (migration 20261202180000). */
const INICIO_DO_REGISTRO_AUTOMATICO = new Date("2026-12-02T00:00:00.000Z");

const ROTULOS: Record<string, string> = {
  CRIADO: "Criada",
  DUPLICADO: "Duplicada",
  EDITADO: "Editada",
  STATUS: "Status",
  PRAZO: "Prazo",
  RESPONSAVEL: "Responsável",
  CANCELADO: "Cancelada",
  ATIVADO: "Reativado",
  DESATIVADO: "Desativado",
};

/** Histórico do item (tarefa e subtarefas), do mais novo para o mais antigo: quem fez, quando, e o antes e o depois. */
export function CartaoHistorico({ eventos, criadoEm }: { eventos: EventoDoHistorico[]; criadoEm?: Date }) {
  // O registro automático começa na data da migration: antes dela, as alterações não foram guardadas.
  const anteriorAoRegistro = criadoEm !== undefined && criadoEm < INICIO_DO_REGISTRO_AUTOMATICO;
  return (
    <Cartao titulo="Histórico de alterações" semMargem>
      {eventos.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-cinza">Nenhuma alteração registrada.</p>
      ) : (
        <ol className="divide-y divide-linha">
          {eventos.map((evento) => (
            <li key={evento.id} className="px-5 py-3 text-[13.5px]">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <strong className="font-semibold text-ink">{ROTULOS[evento.evento] ?? evento.evento}</strong>
                {evento.subtarefaTitulo && <span className="break-words text-cinza">· subtarefa {evento.subtarefaTitulo}</span>}
              </p>
              {(evento.antes || evento.depois) && (
                <p className="mt-0.5 break-words text-cinza">
                  {evento.antes && <span>{evento.antes}</span>}
                  {evento.antes && evento.depois && <span aria-hidden="true"> → </span>}
                  {evento.depois && <span className="text-ink">{evento.depois}</span>}
                </p>
              )}
              {evento.motivo && <p className="mt-0.5 break-words text-cinza">Motivo: {evento.motivo}</p>}
              <p className="mt-0.5 text-xs text-faint">{evento.autorNome} · <span className="tabular-nums">{formatarDataHoraBrasilia(evento.criadoEm)}</span></p>
            </li>
          ))}
        </ol>
      )}
      {anteriorAoRegistro && (
        <p className="border-t border-linha px-5 py-3 text-xs text-faint">Alterações feitas antes de 02/12/2026 não foram registradas.</p>
      )}
    </Cartao>
  );
}
