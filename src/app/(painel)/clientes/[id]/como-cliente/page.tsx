/** Fase 5.5 — "Ver como o cliente": Painel da empresa, somente leitura. */
import { ConteudoPainel } from "../../../portal/conteudo-painel";
import { PaginaDaVisao, prepararVisao, VisaoIndisponivel } from "./visao";

export default async function VisaoPainelPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ unidade?: string | string[] }>;
}) {
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  const { visao, rotas } = await prepararVisao(id, "PAINEL");
  if (visao.situacao !== "ok") return <VisaoIndisponivel clienteId={id} empresa={visao.empresa.nome} />;
  return (
    <PaginaDaVisao clienteId={id} empresa={visao.empresa.nome} aba="painel">
      <ConteudoPainel leitura={visao.leitura} unidade={parametros.unidade} rotas={rotas} titulo={`Painel de ${visao.empresa.nome}`} />
    </PaginaDaVisao>
  );
}
