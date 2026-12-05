/**
 * Fase 5.5 — partes comuns das páginas do "Ver como o cliente" (docs/analises/fase5-5-ver-como-cliente.md):
 * a guarda da rota (só ADMIN), a abertura da visão com o registro e a faixa fixa "Somente leitura" com as abas do
 * cliente. A sessão da administradora não muda: o menu e a barra superior continuam os dela.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { rotasDaVisao } from "@/lib/portal-filtro-projetos";
import { abrirVisaoDoCliente, MENSAGEM_SEM_ACESSO, type PaginaDaVisao } from "@/lib/ver-como-cliente";
import { botaoSecundario } from "@/ui/botoes";
import { Vazio } from "@/ui/lista";

type Aba = "painel" | "projetos" | "relatorios";

/** Confere o ADMIN, abre a visão (gravando o registro) e devolve o contexto de leitura. Cliente inexistente: 404. */
export async function prepararVisao(clienteId: string, pagina: PaginaDaVisao) {
  const ctx = await exigirAcessoARota(`/clientes/${clienteId}/como-cliente`);
  const visao = await abrirVisaoDoCliente(ctx, clienteId, pagina);
  if (visao.situacao === "inexistente") notFound();
  return { visao, rotas: rotasDaVisao(clienteId) };
}

export function FaixaDaVisao({ clienteId, empresa, aba }: { clienteId: string; empresa: string; aba?: Aba }) {
  const { base } = rotasDaVisao(clienteId);
  const abas: Array<[Aba, string, string]> = [
    ["painel", "Painel", base],
    ["projetos", "Projetos", `${base}/projetos`],
    ["relatorios", "Relatórios", `${base}/relatorios`],
  ];
  return (
    <section aria-label="Visão do cliente" className="mb-6 rounded-cartao border border-ambar bg-ambar-cl px-4 py-3 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-[13.5px] text-ink">
          Você está vendo o portal como <strong className="break-words font-semibold">{empresa}</strong>. Somente leitura.
        </p>
        <Link href={`/clientes/${encodeURIComponent(clienteId)}`} className={`${botaoSecundario} max-sm:w-full`}>
          Sair da visão do cliente
        </Link>
      </div>
      <nav aria-label="Páginas do portal do cliente" className="-mx-1 mt-2 flex gap-1 overflow-x-auto">
        {abas.map(([chave, rotulo, href]) => (
          <Link
            key={chave}
            href={href}
            aria-current={aba === chave ? "page" : undefined}
            className="inline-flex min-h-9 shrink-0 items-center rounded-controle px-3 text-[13px] font-medium text-cinza hover:bg-branco hover:text-ink aria-[current=page]:bg-branco aria-[current=page]:font-semibold aria-[current=page]:text-ink"
          >
            {rotulo}
          </Link>
        ))}
      </nav>
    </section>
  );
}

/** Empresa sem usuário CLIENTE ativo: nada a ler, e nenhum registro foi gravado. */
export function VisaoIndisponivel({ clienteId, empresa }: { clienteId: string; empresa: string }) {
  return (
    <div className="w-full max-w-[1280px]">
      <h1 className="mb-4 break-words text-2xl">Ver como o cliente · {empresa}</h1>
      <Vazio titulo={MENSAGEM_SEM_ACESSO} descricao="Crie o acesso ao portal na ficha do cliente para ver o portal como a empresa." />
      <Link href={`/clientes/${encodeURIComponent(clienteId)}`} className="mt-3 inline-block text-sm text-azul-esc underline">Voltar à ficha do cliente</Link>
    </div>
  );
}

export function PaginaDaVisao({ clienteId, empresa, aba, children }: { clienteId: string; empresa: string; aba?: Aba; children: ReactNode }) {
  return (
    <div className="w-full max-w-[1280px]">
      <FaixaDaVisao clienteId={clienteId} empresa={empresa} aba={aba} />
      {children}
    </div>
  );
}
