/** Fase 5.3b-2 — página Projetos do cliente, em `/portal/projetos`. O conteúdo mora em `../conteudo-projetos.tsx`. */
import { exigirAcessoARota } from "@/server/auth/contexto";
import { ROTAS_DO_PORTAL } from "@/lib/portal-filtro-projetos";
import { ConteudoProjetos } from "../conteudo-projetos";

export default async function PortalProjetosPage({ searchParams }: {
  searchParams: Promise<{ situacao?: string | string[]; unidade?: string | string[] }>;
}) {
  const [ctx, parametros] = await Promise.all([exigirAcessoARota("/portal/projetos"), searchParams]);
  return <ConteudoProjetos leitura={ctx} parametros={parametros} rotas={ROTAS_DO_PORTAL} />;
}
