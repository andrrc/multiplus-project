import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";

/**
 * Cartões das páginas de detalhe (ficha do cliente, projeto, tarefa), no padrão dos
 * protótipos: fundo branco, borda de 1 px, raio de 8 px e cabeçalho com título de 16 px.
 */
const FONTE = "font-[family-name:var(--font-interface)]";

export function Cartao({
  titulo,
  acao,
  children,
  semMargem,
  id,
}: {
  titulo?: ReactNode;
  /** Controles à direita do título (botões, abas, contadores). */
  acao?: ReactNode;
  children: ReactNode;
  /** Sem espaçamento interno, para tabelas e listas que vão de ponta a ponta. */
  semMargem?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className="min-w-0 rounded-cartao border border-linha bg-branco">
      {(titulo || acao) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-linha px-5 py-4">
          <h2 className={`flex items-center gap-2.5 text-base font-semibold ${FONTE}`}>{titulo}</h2>
          {acao}
        </header>
      )}
      <div className={semMargem ? "" : "px-5 py-4"}>{children}</div>
    </section>
  );
}

/** Coluna lateral: um cartão só, dividido em blocos separados por linha. */
export function CartaoLateral({ children }: { children: ReactNode }) {
  return <aside className="min-w-0 rounded-cartao border border-linha bg-branco">{children}</aside>;
}

export function BlocoLateral({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <div className="border-t border-linha px-5 py-4 first:border-t-0">
      <h3 className={`mb-2.5 flex items-center justify-between gap-3 text-[13px] font-semibold ${FONTE}`}>
        {titulo}
        {acao}
      </h3>
      {children}
    </div>
  );
}

/** Pares rótulo/valor da coluna lateral: rótulo discreto à esquerda, valor alinhado à direita. */
export function ListaChaveValor({ itens }: { itens: Array<{ rotulo: string; valor: ReactNode }> }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
      {itens.map((item) => (
        <div key={item.rotulo} className="contents">
          <dt className="text-cinza">{item.rotulo}</dt>
          <dd className="min-w-0 break-words text-right tabular-nums">{item.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Texto âmbar para dado ausente: "Não informado", nunca um traço nem um selo vazio. */
export function NaoInformado({ children = "Não informado" }: { children?: ReactNode }) {
  return <span className="text-ambar">{children}</span>;
}

/** Trilha de navegação no topo das páginas de detalhe: "Projetos / Cliente / Projeto". */
export function Trilha({ itens }: { itens: Array<{ rotulo: string; href?: string }> }) {
  return (
    <nav aria-label="Caminho" className="mb-2.5 flex flex-wrap items-center gap-1.5 text-[13px] text-cinza">
      {itens.map((item, indice) => (
        <span key={`${item.rotulo}-${indice}`} className="flex min-w-0 items-center gap-1.5">
          {indice > 0 && <span aria-hidden="true">/</span>}
          {item.href ? <Link href={item.href} className="truncate hover:text-ink">{item.rotulo}</Link> : <span className="truncate">{item.rotulo}</span>}
        </span>
      ))}
    </nav>
  );
}

/** Faixa única com os números principais da página (prazo, progresso, pendências, valor). */
/**
 * `proporcoes` (desktop) repete as frações das colunas do protótipo, como `1.1fr 1.2fr 1fr 1fr` em 05-tarefa: a célula
 * do responsável ganha mais espaço que a da data. Sem ela, as colunas têm a mesma largura.
 */
export function FaixaResumo({ rotulo, colunas, proporcoes, children }: { rotulo: string; colunas: 3 | 4 | 5; proporcoes?: string; children: ReactNode }) {
  const grade = proporcoes
    ? "lg:[grid-template-columns:var(--proporcoes-resumo)]"
    : colunas === 3 ? "lg:grid-cols-3" : colunas === 4 ? "lg:grid-cols-4" : "lg:grid-cols-5";
  return (
    <section
      aria-label={rotulo}
      style={proporcoes ? ({ "--proporcoes-resumo": proporcoes } as CSSProperties) : undefined}
      className={`mb-6 grid grid-cols-2 rounded-cartao border border-linha bg-branco ${grade}`}
    >
      {children}
    </section>
  );
}

/** `acao` fica na linha do rótulo, à direita, para não aumentar a altura da faixa (ex.: "Cobrar responsável"). */
export function CelulaResumo({ rotulo, children, detalhe, acao }: { rotulo: string; children: ReactNode; detalhe?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="min-w-0 border-l border-linha px-5 py-4 first:border-l-0 max-lg:odd:border-l-0 max-lg:[&:nth-child(n+3)]:border-t">
      {acao ? (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p className="text-[12.5px] font-medium text-cinza">{rotulo}</p>
          {acao}
        </div>
      ) : <p className="text-[12.5px] font-medium text-cinza">{rotulo}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-lg font-semibold tabular-nums">{children}</div>
      {detalhe && <p className="mt-1 text-[12.5px] tabular-nums text-cinza">{detalhe}</p>}
    </div>
  );
}

/** Cor do avatar pelo papel, como em "Quem acessa este projeto" do protótipo 04-projeto. */
export const COR_DO_AVATAR_POR_PERFIL: Record<"ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO" | "CLIENTE", string> = {
  ADMIN: "bg-tinta",
  ADMIN_INTERNO: "bg-azul-esc",
  ADMIN_EXTERNO: "bg-ambar",
  CLIENTE: "bg-cinza",
};

const CORES_POR_NOME = ["bg-tinta", "bg-azul-esc", "bg-ambar", "bg-verde-esc", "bg-lilas", "bg-cinza"];

/** Cor fixa para cada nome (a mesma pessoa tem sempre a mesma cor), para distinguir autores numa conversa. */
export function corDoAvatarPorNome(nome: string): string {
  let soma = 0;
  for (const letra of nome.trim().toLocaleLowerCase("pt-BR")) soma = (soma * 31 + letra.charCodeAt(0)) % 9973;
  return CORES_POR_NOME[soma % CORES_POR_NOME.length];
}

/** Círculo com as iniciais do nome, usado em comentários e responsáveis. `cor` troca o fundo padrão (classe `bg-*` de token). */
export function Avatar({ nome, tamanho = 32, cor = "bg-tinta2" }: { nome: string; tamanho?: number; cor?: string }) {
  const partes = nome.trim().split(/\s+/);
  const iniciais = ((partes[0]?.[0] ?? "?") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
  return (
    <span
      aria-hidden="true"
      style={{ width: tamanho, height: tamanho }}
      className={`flex shrink-0 items-center justify-center rounded-full text-xs font-semibold text-branco ${cor}`}
    >
      {iniciais}
    </span>
  );
}
