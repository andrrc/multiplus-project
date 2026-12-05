/** Fase 5.5 — "Ver como o cliente": detalhe de um projeto da empresa, somente leitura. Projeto alheio: 404. */
import { ConteudoProjeto } from "../../../../portal/conteudo-projeto";
import { PaginaDaVisao, prepararVisao, VisaoIndisponivel } from "../visao";

export default async function VisaoProjetoPage({ params, searchParams }: {
  params: Promise<{ id: string; projetoId: string }>;
  searchParams: Promise<{ situacao?: string | string[]; unidade?: string | string[] }>;
}) {
  const [{ id, projetoId }, parametros] = await Promise.all([params, searchParams]);
  const { visao, rotas } = await prepararVisao(id, "PROJETO");
  if (visao.situacao !== "ok") return <VisaoIndisponivel clienteId={id} empresa={visao.empresa.nome} />;
  return (
    <PaginaDaVisao clienteId={id} empresa={visao.empresa.nome} aba="projetos">
      <ConteudoProjeto leitura={visao.leitura} projetoId={projetoId} parametros={parametros} rotas={rotas} />
    </PaginaDaVisao>
  );
}
