"use client";
/**
 * Barra de filtros da lista de Projetos (protótipo 03-listas-projetos-tarefas): busca que
 * se aplica enquanto se digita, botões de situação do prazo com contagem, "Mostrar
 * desativados" e a linha de resultado com "Limpar filtros". Cada escolha atualiza a URL e a
 * página (servidor) refaz a consulta. "Mostrar concluídos e cancelados" segue o protótipo; "Mostrar
 * desativados" continua ao lado (decisão de 10/12/2026). A ordem escolhida no cabeçalho é preservada.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ContagemSituacoes, FiltroSituacao } from "@/lib/situacao-prazo";

const ESPERA_DA_BUSCA_MS = 350;

type Valores = { busca: string; desativados: boolean; fechados: boolean; situacao: FiltroSituacao; cliente: string };

function urlProjetos({ busca, desativados, fechados, situacao, cliente }: Valores, ordem: string) {
  const parametros = new URLSearchParams();
  if (busca.trim()) parametros.set("busca", busca.trim());
  if (cliente) parametros.set("cliente", cliente);
  if (situacao !== "todos") parametros.set("situacao", situacao);
  if (fechados) parametros.set("todos", "1");
  if (desativados) parametros.set("desativados", "1");
  if (ordem) parametros.set("ordem", ordem);
  const query = parametros.toString();
  return query ? `/projetos?${query}` : "/projetos";
}

export function FiltrosProjetos({
  buscaInicial,
  clientes,
  clienteInicial,
  desativadosInicial,
  fechadosInicial,
  ordemAtual,
  situacaoInicial,
  rotulosSituacao,
  contagens,
  total,
}: {
  buscaInicial: string;
  clientes: Array<{ id: string; razaoSocial: string }>;
  clienteInicial: string;
  desativadosInicial: boolean;
  fechadosInicial: boolean;
  ordemAtual: string;
  situacaoInicial: FiltroSituacao;
  rotulosSituacao: Array<[FiltroSituacao, string]>;
  contagens: ContagemSituacoes;
  total: number;
}) {
  const router = useRouter();
  const [pendente, startTransition] = useTransition();
  const [busca, setBusca] = useState(buscaInicial);
  const [desativados, setDesativados] = useState(desativadosInicial);
  const [fechados, setFechados] = useState(fechadosInicial);
  const [situacao, setSituacao] = useState<FiltroSituacao>(situacaoInicial);
  const [cliente, setCliente] = useState(clienteInicial);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cancela uma busca agendada se a barra sair da tela.
  useEffect(() => () => { if (temporizador.current) clearTimeout(temporizador.current); }, []);

  const atuais: Valores = { busca, desativados, fechados, situacao, cliente };

  function aplicar(proxima: Valores) {
    startTransition(() => router.push(urlProjetos(proxima, ordemAtual), { scroll: false }));
  }

  function alterarBusca(valor: string) {
    setBusca(valor);
    // Espera uma pausa na digitação para não consultar o servidor a cada letra.
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => aplicar({ ...atuais, busca: valor }), ESPERA_DA_BUSCA_MS);
  }

  const temFiltro = busca.trim() !== "" || situacao !== "todos" || cliente !== "";

  return (
    <div className="mt-6" aria-label="Filtros da listagem">
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <label className="relative w-full min-w-0 flex-1 basis-[260px] md:max-w-[340px]">
          <span className="sr-only">Buscar projeto, cliente ou proposta</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className="pointer-events-none absolute left-[11px] top-1/2 -translate-y-1/2 text-faint" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            type="search"
            name="busca"
            value={busca}
            onChange={(evento) => alterarBusca(evento.target.value)}
            placeholder="Buscar por projeto, cliente ou proposta"
            className="h-11 w-full rounded-controle border border-linha-forte bg-branco pl-9 pr-3 font-[family-name:var(--font-interface)] text-sm text-ink focus:border-azul focus:outline-none focus:ring-[3px] focus:ring-azul/15 md:h-[38px]"
          />
        </label>
        <label className="w-full min-w-0 md:w-auto">
          <span className="sr-only">Cliente</span>
          <select
            name="cliente"
            value={cliente}
            disabled={pendente}
            onChange={(evento) => {
              setCliente(evento.target.value);
              aplicar({ ...atuais, cliente: evento.target.value });
            }}
            className="h-11 w-full min-w-0 rounded-controle border border-linha-forte bg-branco px-3 font-[family-name:var(--font-interface)] text-sm text-ink focus:border-azul focus:outline-none focus:ring-[3px] focus:ring-azul/15 disabled:opacity-60 md:h-[38px] md:w-auto md:max-w-[220px]"
          >
            <option value="">Todos os clientes</option>
            {clientes.map((item) => <option key={item.id} value={item.id}>{item.razaoSocial}</option>)}
          </select>
        </label>
      </div>

      <div className="mb-3">
        <div role="group" aria-label="Situação do prazo" className="inline-flex overflow-hidden rounded-controle border border-linha-forte bg-branco max-md:flex max-md:w-full max-md:overflow-x-auto">
          {rotulosSituacao.map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={situacao === valor}
              disabled={pendente}
              onClick={() => {
                setSituacao(valor);
                aplicar({ ...atuais, situacao: valor });
              }}
              className="h-11 whitespace-nowrap border-l border-linha px-3 font-[family-name:var(--font-interface)] text-[13px] font-medium text-cinza first:border-l-0 hover:bg-papel hover:text-ink aria-pressed:bg-selecionado aria-pressed:font-semibold aria-pressed:text-ink max-md:flex-1 md:h-9"
            >
              {rotulo}
              <span className="ml-1 font-medium tabular-nums text-faint">{contagens[valor]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mb-2.5 mt-1 flex flex-wrap items-center justify-between gap-3 text-[13px] text-cinza">
        <span aria-live="polite">
          <span className="tabular-nums">{total} {total === 1 ? "projeto" : "projetos"}</span>
          {temFiltro && <Link href={urlProjetos({ busca: "", situacao: "todos", cliente: "", desativados, fechados }, "")} className="ml-3 text-azul-esc hover:underline">Limpar filtros</Link>}
        </span>
        <div className="flex flex-wrap items-center gap-x-5">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-ink md:min-h-0">
          <input
            type="checkbox"
            name="todos"
            checked={fechados}
            disabled={pendente}
            onChange={(evento) => {
              setFechados(evento.target.checked);
              aplicar({ ...atuais, fechados: evento.target.checked });
            }}
            className="h-4 w-4 accent-tinta"
          />
          Mostrar concluídos e cancelados
        </label>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-ink md:min-h-0">
          <input
            type="checkbox"
            name="desativados"
            checked={desativados}
            disabled={pendente}
            onChange={(evento) => {
              setDesativados(evento.target.checked);
              aplicar({ ...atuais, desativados: evento.target.checked });
            }}
            className="h-4 w-4 accent-tinta"
          />
          Mostrar desativados
        </label>
        </div>
      </div>
    </div>
  );
}
