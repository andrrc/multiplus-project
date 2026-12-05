/** Fase 5.4 — Relatórios do cliente, em `/portal/relatorios`. O conteúdo mora em `conteudo-relatorios.tsx`. */
import { exigirAcessoARota } from "@/server/auth/contexto";
import { ROTAS_DO_PORTAL } from "@/lib/portal-filtro-projetos";
import { ConteudoRelatorios, type ParametrosDaPaginaDeRelatorios } from "./conteudo-relatorios";

export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<ParametrosDaPaginaDeRelatorios> }) {
  const [ctx, parametros] = await Promise.all([exigirAcessoARota("/portal/relatorios"), searchParams]);
  return <ConteudoRelatorios leitura={ctx} parametros={parametros} rotas={ROTAS_DO_PORTAL} />;
}
