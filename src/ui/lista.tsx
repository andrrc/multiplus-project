import type { ReactNode } from "react";
import type { CorDoPrazo } from "@/lib/painel-interno";
import Link from "next/link";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import type { LimitesSemaforo } from "@/lib/semaforo";
import { StatusPonto } from "@/ui/status-ponto";

/**
 * Peças das listas de Projetos, Tarefas e Subtarefas (protótipo 03-listas-projetos-tarefas):
 * no desktop é uma tabela dentro de um cartão; no celular cada linha vira um cartão, sem
 * rolagem lateral. A linha inteira é clicável por um link esticado no título.
 */

const FONTE = "font-[family-name:var(--font-interface)]";

/** `ordenacao`: o cabeçalho vira link que alterna a ordem da coluna; `direcao` é a ordem ativa (ou `null`). */
export type ColunaLista = { titulo: string; largura: string; ordenacao?: { href: string; direcao: "asc" | "desc" | null } };

export function TabelaLista({
  rotulo,
  colunas,
  cartoesAte900,
  children,
}: {
  rotulo: string;
  colunas: ColunaLista[];
  cartoesAte900?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={rotulo}
      data-cartoes-ate-900={cartoesAte900 || undefined}
      className="overflow-hidden rounded-cartao border border-linha bg-branco lista-compacta:overflow-visible lista-compacta:border-0 lista-compacta:bg-transparent"
    >
      <table className={`w-full table-fixed border-collapse text-left text-sm leading-normal ${FONTE} lista-compacta:block`}>
        <colgroup className="lista-compacta:hidden">
          {colunas.map((coluna) => <col key={coluna.titulo} style={{ width: coluna.largura }} />)}
        </colgroup>
        <thead className="lista-compacta:hidden">
          <tr>
            {colunas.map((coluna) => (
              <th
                key={coluna.titulo}
                scope="col"
                aria-sort={coluna.ordenacao ? (coluna.ordenacao.direcao === "asc" ? "ascending" : coluna.ordenacao.direcao === "desc" ? "descending" : "none") : undefined}
                className="overflow-hidden text-ellipsis whitespace-nowrap border-b border-linha bg-cabecalho px-4 py-[11px] text-xs leading-normal font-semibold text-cinza"
              >
                {coluna.ordenacao ? (
                  <Link href={coluna.ordenacao.href} scroll={false} className="inline-flex items-center gap-1 hover:text-ink">
                    {coluna.titulo}
                    <span aria-hidden="true" className={`text-[9px] ${coluna.ordenacao.direcao ? "text-ink" : "text-faint"}`}>{coluna.ordenacao.direcao === "desc" ? "▼" : "▲"}</span>
                  </Link>
                ) : coluna.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="lista-compacta:block">{children}</tbody>
      </table>
    </div>
  );
}

/** `esmaecida` deixa a linha mais clara, como o registro desativado do protótipo 06-clientes. */
export function LinhaLista({ children, esmaecida }: { children: ReactNode; esmaecida?: boolean }) {
  return (
    <tr className={`${esmaecida ? "opacity-60 " : ""}relative border-t border-linha first:border-t-0 hover:bg-cabecalho lista-compacta:mb-2.5 lista-compacta:grid lista-compacta:grid-cols-[1fr_auto] lista-compacta:gap-x-3 lista-compacta:gap-y-1.5 lista-compacta:rounded-cartao lista-compacta:border lista-compacta:bg-branco lista-compacta:p-3.5`}>
      {children}
    </tr>
  );
}

/** `rotulo` aparece acima do valor só no celular, onde o cabeçalho da tabela some. */
export function CelulaLista({
  children,
  rotulo,
  larga,
  alinharADireita,
}: {
  children: ReactNode;
  rotulo?: string;
  /** No celular a célula ocupa a linha inteira do cartão (nome e contexto). */
  larga?: boolean;
  alinharADireita?: boolean;
}) {
  return (
    <td
      data-l={rotulo}
      className={`overflow-hidden px-4 py-[13px] align-middle lista-compacta:block lista-compacta:overflow-visible lista-compacta:p-0 ${larga ? "lista-compacta:col-span-full" : ""} ${alinharADireita ? "text-right lista-compacta:text-left" : ""} ${rotulo ? "lista-compacta:before:mb-0.5 lista-compacta:before:block lista-compacta:before:text-[11px] lista-compacta:before:font-semibold lista-compacta:before:uppercase lista-compacta:before:tracking-[0.04em] lista-compacta:before:text-faint lista-compacta:before:content-[attr(data-l)]" : ""}`}
    >
      {children}
    </td>
  );
}

/** Título da linha: o link se estende sobre a linha toda, então clicar em qualquer ponto abre o registro. */
export function TituloLinha({ href, children, rotuloAcessivel }: { href: string; children: ReactNode; rotuloAcessivel?: string }) {
  return (
    <Link
      href={href}
      aria-label={rotuloAcessivel}
      className="block truncate font-medium text-ink before:absolute before:inset-0 before:content-[''] hover:text-azul-esc lista-compacta:whitespace-normal"
    >
      {children}
    </Link>
  );
}

/** Link secundário dentro da linha (cliente, projeto): fica acima do link esticado do título. */
export function LinkSecundario({ href, children, suave }: { href: string; children: ReactNode; suave?: boolean }) {
  return (
    <Link href={href} className={`relative z-10 hover:text-azul-esc hover:underline ${suave ? "text-cinza" : "text-ink"}`}>
      {children}
    </Link>
  );
}

export function TextoPrincipal({ children }: { children: ReactNode }) {
  return <span className="block truncate lista-compacta:whitespace-normal">{children}</span>;
}

export function TextoSecundario({ children }: { children: ReactNode }) {
  return <span className="mt-px block truncate text-[12.5px] text-cinza lista-compacta:whitespace-normal">{children}</span>;
}

export function CodigoLinha({ children }: { children: ReactNode }) {
  return <span className="block truncate text-xs tabular-nums text-faint">{children}</span>;
}

export function Vazio({ titulo, descricao }: { titulo: string; descricao: string }) {
  return (
    <div className="rounded-cartao border border-linha bg-branco px-5 py-12 text-center text-cinza">
      <b className="mb-1 block font-semibold text-ink">{titulo}</b>
      {descricao}
    </div>
  );
}

// `StatusPonto` vive em `status-ponto.tsx` (sem dependências de servidor) e é reexportado aqui.
export { StatusPonto };

const formatarData = (data: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(data);

/** Data do prazo com o selo de situação logo abaixo. */
export function CelulaPrazo({
  prazo,
  status,
  ativo,
  limites,
  emConferenciaDesde = null,
}: {
  prazo: Date | null;
  status: string;
  ativo: boolean;
  limites: LimitesSemaforo;
  emConferenciaDesde?: Date | null;
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      {prazo && <span className="tabular-nums text-ink">{formatarData(prazo)}</span>}
      <IndicadorSemaforoProjeto prazo={prazo} status={status} ativo={ativo} limites={limites} emConferenciaDesde={emConferenciaDesde} />
    </div>
  );
}

/** Barra de progresso com a contagem ao lado (ex.: 2/3). */
export function ProgressoBarra({ concluidas, total }: { concluidas: number; total: number }) {
  if (total === 0) return <span className="text-faint">Sem tarefas</span>;
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-1.5 max-w-[110px] flex-1 overflow-hidden rounded-full bg-linha" role="img" aria-label={`${concluidas} de ${total} concluídas`}>
        <span className="block h-full bg-verde" style={{ width: `${Math.round((concluidas / total) * 100)}%` }} />
      </div>
      <span className="whitespace-nowrap text-[12.5px] tabular-nums text-cinza">{concluidas}/{total}</span>
    </div>
  );
}

/** Anel de progresso com o percentual no centro (cartões de projeto dos colaboradores). */
export const COR_ANEL: Record<CorDoPrazo, string> = { atrasado: "var(--critico)", proximo: "var(--ambar)", prazo: "var(--azul-esc)", sem: "var(--linha-forte)" };

export function AnelProgresso({ percentual, cor }: { percentual: number | null; cor: string }) {
  const valor = percentual ?? 0;
  return (
    <span
      role="img"
      aria-label={percentual === null ? "Sem tarefas ativas" : `${valor}% concluído`}
      className="grid size-[60px] shrink-0 place-items-center rounded-full"
      style={{ background: `conic-gradient(${cor} ${valor * 3.6}deg, var(--linha) 0)` }}
    >
      <span className="grid size-[46px] place-items-center rounded-full bg-branco text-[13px] font-semibold tabular-nums text-ink">
        {percentual === null ? "—" : `${valor}%`}
      </span>
    </span>
  );
}
