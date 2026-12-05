/** Fase 5.5 — "Ver como o cliente": página Projetos da empresa, somente leitura. */
import { ConteudoProjetos } from "../../../../portal/conteudo-projetos";
import { PaginaDaVisao, prepararVisao, VisaoIndisponivel } from "../visao";

export default async function VisaoProjetosPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ situacao?: string | string[]; unidade?: string | string[] }>;
}) {
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  const { visao, rotas } = await prepararVisao(id, "PROJETOS");
  if (visao.situacao !== "ok") return <VisaoIndisponivel clienteId={id} empresa={visao.empresa.nome} />;
  return (
    <PaginaDaVisao clienteId={id} empresa={visao.empresa.nome} aba="projetos">
      <ConteudoProjetos leitura={visao.leitura} parametros={parametros} rotas={rotas} />
    </PaginaDaVisao>
  );
}
