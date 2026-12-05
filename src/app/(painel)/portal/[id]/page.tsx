/** Detalhe do projeto no portal do cliente, em `/portal/[id]`. O conteúdo mora em `../conteudo-projeto.tsx`. */
import { exigirAcessoARota } from "@/server/auth/contexto";
import { ROTAS_DO_PORTAL } from "@/lib/portal-filtro-projetos";
import { ConteudoProjeto } from "../conteudo-projeto";

export default async function PortalProjetoPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ situacao?: string | string[]; unidade?: string | string[] }>;
}) {
  const [ctx, { id }, parametros] = await Promise.all([exigirAcessoARota("/portal"), params, searchParams]);
  return <ConteudoProjeto leitura={ctx} projetoId={id} parametros={parametros} rotas={ROTAS_DO_PORTAL} />;
}
