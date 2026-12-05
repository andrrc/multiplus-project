/** Fase 5.5 — "Ver como o cliente": Relatórios da empresa, com a prévia, o PDF e os resumos mensais. */
import { ConteudoRelatorios, type ParametrosDaPaginaDeRelatorios } from "../../../../portal/relatorios/conteudo-relatorios";
import { PaginaDaVisao, prepararVisao, VisaoIndisponivel } from "../visao";

export default async function VisaoRelatoriosPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<ParametrosDaPaginaDeRelatorios>;
}) {
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  const { visao, rotas } = await prepararVisao(id, "RELATORIOS");
  if (visao.situacao !== "ok") return <VisaoIndisponivel clienteId={id} empresa={visao.empresa.nome} />;
  return (
    <PaginaDaVisao clienteId={id} empresa={visao.empresa.nome} aba="relatorios">
      <ConteudoRelatorios leitura={visao.leitura} parametros={parametros} rotas={rotas} geradoPor={visao.geradoPor} />
    </PaginaDaVisao>
  );
}
