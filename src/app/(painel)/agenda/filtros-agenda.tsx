"use client";
/**
 * Filtros da agenda (protótipo 09-agenda): cliente, projeto, responsável e tipo (todos ou só visitas e reuniões).
 * Cada escolha atualiza a URL, preservando o mês e a visualização, e a página (servidor) refaz a consulta.
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";
import { botaoSecundario } from "@/ui/botoes";

const ICONE_EXPORTAR = <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>;
const campoClasse = "h-11 w-full min-w-0 rounded-controle border border-linha-forte bg-branco px-3 font-[family-name:var(--font-interface)] text-sm text-ink focus:border-azul focus:outline-none focus:ring-[3px] focus:ring-azul/15 disabled:opacity-60 md:h-[38px] md:w-auto md:max-w-[260px]";

export function FiltrosAgenda({
  mes,
  visao,
  clienteInicial,
  projetoInicial,
  responsavelInicial,
  apenasVisitasInicial,
  clientes,
  projetos,
  responsaveis,
}: {
  mes?: string;
  visao: "mes" | "lista";
  clienteInicial: string;
  projetoInicial: string;
  responsavelInicial: string;
  apenasVisitasInicial: boolean;
  clientes: Array<{ id: string; razaoSocial: string }>;
  projetos: Array<{ id: string; nome: string }>;
  responsaveis: Array<{ valor: string; nome: string }>;
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [cliente, setCliente] = useState(clienteInicial);
  const [projeto, setProjeto] = useState(projetoInicial);
  const [responsavel, setResponsavel] = useState(responsavelInicial);
  const [apenasVisitas, setApenasVisitas] = useState(apenasVisitasInicial);

  function aplicar(proximo: { cliente: string; projeto: string; responsavel: string; apenasVisitas: boolean }) {
    setCliente(proximo.cliente);
    setProjeto(proximo.projeto);
    setResponsavel(proximo.responsavel);
    setApenasVisitas(proximo.apenasVisitas);
    const parametros = new URLSearchParams();
    if (mes) parametros.set("mes", mes);
    if (proximo.cliente) parametros.set("cliente", proximo.cliente);
    if (proximo.projeto) parametros.set("projeto", proximo.projeto);
    if (proximo.responsavel) parametros.set("responsavel", proximo.responsavel);
    if (proximo.apenasVisitas) parametros.set("visitas", "1");
    if (visao === "lista") parametros.set("visao", "lista");
    const query = parametros.toString();
    startTransition(() => router.push(query ? `/agenda?${query}` : "/agenda", { scroll: false }));
  }

  // O PDF leva o mês e os filtros em uso; a visualização (mês ou lista) não muda o conteúdo.
  const hrefExportacao = urlExportacaoPdf("/api/exportacao-pdf/agenda", { mes, cliente, projeto, responsavel, visitas: apenasVisitas ? "1" : undefined });

  const opcoesTipo = [
    { visitas: false, rotulo: "Todos os tipos" },
    { visitas: true, rotulo: "Só visitas e reuniões" },
  ];

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2.5" aria-label="Filtros da agenda">
      <select aria-label="Cliente" value={cliente} disabled={pendente} onChange={(evento) => aplicar({ cliente: evento.target.value, projeto, responsavel, apenasVisitas })} className={campoClasse}>
        <option value="">Todos os clientes</option>
        {clientes.map((c) => <option key={c.id} value={c.id}>{c.razaoSocial}</option>)}
      </select>
      <select aria-label="Projeto" value={projeto} disabled={pendente} onChange={(evento) => aplicar({ cliente, projeto: evento.target.value, responsavel, apenasVisitas })} className={campoClasse}>
        <option value="">Todos os projetos</option>
        {projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
      <select aria-label="Responsável" value={responsavel} disabled={pendente} onChange={(evento) => aplicar({ cliente, projeto, responsavel: evento.target.value, apenasVisitas })} className={campoClasse}>
        <option value="">Todos os responsáveis</option>
        <option value="sem">Sem responsável</option>
        {responsavelInicial === "invalido" && <option value="invalido">Filtro inválido</option>}
        {responsaveis.map((r) => <option key={r.valor} value={r.valor}>{r.nome}</option>)}
      </select>
      <div role="group" aria-label="Tipo" className="inline-flex overflow-hidden rounded-controle border border-linha-forte bg-branco max-md:w-full">
        {opcoesTipo.map((opcao) => (
          <button
            key={opcao.rotulo}
            type="button"
            aria-pressed={apenasVisitas === opcao.visitas}
            disabled={pendente}
            onClick={() => aplicar({ cliente, projeto, responsavel, apenasVisitas: opcao.visitas })}
            className="h-11 whitespace-nowrap border-l border-linha px-3 font-[family-name:var(--font-interface)] text-[13px] font-medium text-cinza first:border-l-0 hover:bg-papel hover:text-ink aria-pressed:bg-selecionado aria-pressed:font-semibold aria-pressed:text-ink max-md:flex-1 md:h-9"
          >
            {opcao.rotulo}
          </button>
        ))}
      </div>
      <Link href={hrefExportacao} className={`${botaoSecundario} md:ml-auto`} title="Exporta a agenda do mês com os filtros aplicados">{ICONE_EXPORTAR}Exportar PDF</Link>
    </div>
  );
}
