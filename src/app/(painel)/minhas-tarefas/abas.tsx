import Link from "next/link";
import type { AbaMinhasTarefas } from "@/lib/minhas-tarefas-lista";

const ABAS: Array<[AbaMinhasTarefas, string, string]> = [
  ["minhas", "Minhas", "/minhas-tarefas"],
  ["equipe", "Da equipe", "/minhas-tarefas?aba=equipe"],
];

/**
 * Abas de Minhas tarefas (colaborador interno): o que é dele e o que está aberto nos projetos dele, com quantos itens abertos
 * cada uma tem, como no protótipo. Cada aba é um link, resolvido no servidor.
 */
export function AbasMinhasTarefas({ atual, contagens }: { atual: AbaMinhasTarefas; contagens: Record<AbaMinhasTarefas, number> }) {
  return (
    <nav aria-label="Visão das tarefas" className="mt-4 flex gap-1 border-b border-linha">
      {ABAS.map(([aba, rotulo, href]) => (
        <Link
          key={aba}
          href={href}
          aria-current={atual === aba ? "page" : undefined}
          className={`-mb-px inline-flex h-11 items-center gap-2 border-b-2 px-4 font-[family-name:var(--font-interface)] text-sm font-semibold ${
            atual === aba ? "border-azul-esc text-azul-esc" : "border-transparent text-cinza hover:text-ink"
          }`}
        >
          {rotulo}
          <span className="rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{contagens[aba]}</span>
        </Link>
      ))}
    </nav>
  );
}
