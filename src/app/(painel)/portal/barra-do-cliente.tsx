"use client";
/**
 * Barra superior do cliente, como nos protótipos cliente/01-painel, 02-projetos e 03-relatorios: o seletor de unidade à
 * esquerda e "Gerar relatório" à direita. Só aparece nessas três páginas; no detalhe do projeto e em Meu perfil a barra
 * fica só com o botão do menu, como em cliente/04-meu-perfil.
 *
 * A unidade escolhida vai para o endereço (`?unidade=`), que as páginas já leem no servidor e limitam à empresa da
 * sessão; os demais parâmetros (situação, período, seções) continuam. Sem JavaScript, o formulário envia pelo botão
 * "Aplicar", visível só para quem navega pelo teclado ou leitor de tela.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { rotuloDaUnidade } from "@/lib/portal-filtro-projetos";
import { botaoPrimario } from "@/ui/botoes";

const PAGINAS_COM_FILTRO = new Set(["/portal", "/portal/projetos", "/portal/relatorios"]);

type Unidade = { id: string; nome: string };

export function BarraDoCliente({ unidades }: { unidades: Unidade[] }) {
  return (
    <Suspense fallback={null}>
      <ConteudoDaBarra unidades={unidades} />
    </Suspense>
  );
}

function ConteudoDaBarra({ unidades }: { unidades: Unidade[] }) {
  const caminho = usePathname();
  const parametros = useSearchParams();
  const router = useRouter();
  if (!PAGINAS_COM_FILTRO.has(caminho)) return null;

  const unidade = parametros.get("unidade") ?? "";
  const outros = [...parametros.entries()].filter(([chave]) => chave !== "unidade");
  const escolher = (valor: string) => {
    const busca = new URLSearchParams(outros);
    if (valor) busca.set("unidade", valor);
    const consulta = busca.toString();
    router.push(consulta ? `${caminho}?${consulta}` : caminho);
  };
  // Na página Relatórios o botão leva até a prévia, como no protótipo; nas outras, abre Relatórios com a unidade.
  const relatorio = caminho === "/portal/relatorios"
    ? "#folha-relatorio"
    : unidade ? `/portal/relatorios?unidade=${encodeURIComponent(unidade)}` : "/portal/relatorios";

  return (
    <>
      {unidades.length > 0 && (
        <form action={caminho} aria-label="Filtrar por unidade" className="min-w-0" onSubmit={(evento) => {
          evento.preventDefault();
          escolher(String(new FormData(evento.currentTarget).get("unidade") ?? ""));
        }}>
          {outros.map(([chave, valor], indice) => <input key={`${chave}-${indice}`} type="hidden" name={chave} value={valor} />)}
          <label className="flex h-10 min-w-0 items-center gap-2 rounded-controle border border-linha-forte bg-papel px-2.5 text-cinza">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 fill-none stroke-current stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 21V8l6-4v17M9 21h12V10l-6-3" /><path d="M13 12h4M13 16h4" />
            </svg>
            <select
              key={unidade}
              name="unidade"
              aria-label="Unidade"
              defaultValue={unidade}
              onChange={(evento) => escolher(evento.currentTarget.value)}
              className="h-[38px] min-w-0 max-w-[150px] cursor-pointer truncate bg-transparent pr-1 font-[family-name:var(--font-interface)] text-sm font-medium text-ink focus:outline-none sm:max-w-[280px]"
            >
              <option value="">Todas as unidades</option>
              {unidades.map((item) => <option key={item.id} value={item.id}>{rotuloDaUnidade(item.nome)}</option>)}
            </select>
          </label>
          <button type="submit" className="sr-only focus:not-sr-only">Aplicar</button>
        </form>
      )}
      <span className="flex-1" />
      <Link href={relatorio} aria-label="Gerar relatório" className={`${botaoPrimario} shrink-0 max-sm:w-11 max-sm:px-0`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" />
        </svg>
        <span className="max-sm:hidden">Gerar relatório</span>
      </Link>
    </>
  );
}
