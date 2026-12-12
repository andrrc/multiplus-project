"use client";
/**
 * Filtros da agenda do colaborador interno (protótipo `colaborador-interno/07-agenda`): cliente, responsável e tipo (Todos, Só os
 * meus, Prazos, Visitas e reuniões, Recorrentes). Cada escolha atualiza a URL, preservando o mês e a visualização, e a página
 * (servidor) refaz a seleção sobre o que a consulta já entregou a ele. O PDF leva os mesmos filtros.
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { OPCOES_TIPO_AGENDA_COLABORADOR, type TipoAgendaColaborador } from "@/lib/agenda-itens";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";
import { botaoSecundario } from "@/ui/botoes";

const campoClasse = "h-11 w-full min-w-0 rounded-controle border border-linha-forte bg-branco px-3 font-[family-name:var(--font-interface)] text-sm text-ink focus:border-azul focus:outline-none focus:ring-[3px] focus:ring-azul/15 disabled:opacity-60 md:h-[38px] md:w-auto md:max-w-[260px]";
const ICONE_EXPORTAR = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>;

type Filtros = { cliente: string; responsavel: string; tipo: TipoAgendaColaborador };

export function FiltrosMinhaAgenda({
  mes,
  visao,
  inicial,
  clientes,
  responsaveis,
}: {
  mes?: string;
  visao: "mes" | "lista";
  inicial: Filtros;
  clientes: Array<{ id: string; razaoSocial: string }>;
  responsaveis: Array<{ valor: string; nome: string }>;
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [filtros, setFiltros] = useState(inicial);

  function aplicar(proximo: Filtros) {
    setFiltros(proximo);
    const parametros = new URLSearchParams();
    if (mes) parametros.set("mes", mes);
    if (proximo.cliente) parametros.set("cliente", proximo.cliente);
    if (proximo.responsavel) parametros.set("responsavel", proximo.responsavel);
    if (proximo.tipo !== "todos") parametros.set("tipo", proximo.tipo);
    if (visao === "lista") parametros.set("visao", "lista");
    const query = parametros.toString();
    startTransition(() => router.push(query ? `/minha-agenda?${query}` : "/minha-agenda", { scroll: false }));
  }

  // O PDF leva o mês e os filtros em uso; a visualização (mês ou lista) não muda o conteúdo.
  const hrefExportacao = urlExportacaoPdf("/api/exportacao-pdf/minha-agenda", {
    mes, cliente: filtros.cliente, responsavel: filtros.responsavel, tipo: filtros.tipo === "todos" ? undefined : filtros.tipo,
  });

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2.5" aria-label="Filtros da agenda">
      <select aria-label="Cliente" value={filtros.cliente} disabled={pendente} onChange={(evento) => aplicar({ ...filtros, cliente: evento.target.value })} className={campoClasse}>
        <option value="">Todos os clientes</option>
        {clientes.map((c) => <option key={c.id} value={c.id}>{c.razaoSocial}</option>)}
      </select>
      <select aria-label="Responsável" value={filtros.responsavel} disabled={pendente} onChange={(evento) => aplicar({ ...filtros, responsavel: evento.target.value })} className={campoClasse}>
        <option value="">Todos os responsáveis</option>
        <option value="sem">Sem responsável</option>
        {filtros.responsavel && filtros.responsavel !== "sem" && !responsaveis.some((r) => r.valor === filtros.responsavel) && <option value={filtros.responsavel}>Filtro inválido</option>}
        {responsaveis.map((r) => <option key={r.valor} value={r.valor}>{r.nome}</option>)}
      </select>
      <div role="group" aria-label="Tipo" className="inline-flex max-w-full overflow-x-auto rounded-controle border border-linha-forte bg-branco max-md:w-full">
        {OPCOES_TIPO_AGENDA_COLABORADOR.map(([tipo, rotulo]) => (
          <button
            key={tipo}
            type="button"
            aria-pressed={filtros.tipo === tipo}
            disabled={pendente}
            onClick={() => aplicar({ ...filtros, tipo })}
            className="h-11 shrink-0 whitespace-nowrap border-l border-linha px-3 font-[family-name:var(--font-interface)] text-[13px] font-medium text-cinza first:border-l-0 hover:bg-papel hover:text-ink aria-pressed:bg-selecionado aria-pressed:font-semibold aria-pressed:text-ink max-md:flex-1 md:h-9"
          >
            {rotulo}
          </button>
        ))}
      </div>
      <Link href={hrefExportacao} className={`${botaoSecundario} md:ml-auto`} title="Exporta a agenda do mês com os filtros aplicados">{ICONE_EXPORTAR}Exportar PDF</Link>
    </div>
  );
}
