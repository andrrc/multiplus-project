/**
 * Painel do cliente, em `/portal`. O conteúdo é comum ao "Ver como o cliente" e mora em `conteudo-painel.tsx`;
 * aqui ficam a guarda da rota, a saudação e o redirecionamento do endereço antigo com filtro (Fase 5.3b-2).
 */
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { redirecionamentoDoFiltroAntigo, ROTAS_DO_PORTAL } from "@/lib/portal-filtro-projetos";
import { ConteudoPainel } from "./conteudo-painel";

export default async function PortalPage({ searchParams }: {
  searchParams: Promise<{ situacao?: string | string[]; unidade?: string | string[] }>;
}) {
  const [ctx, parametros, sessao] = await Promise.all([exigirAcessoARota("/portal"), searchParams, auth()]);
  // Fase 5.3b-2 — o filtro de situação saiu do Painel: o endereço antigo leva à página Projetos.
  const destino = redirecionamentoDoFiltroAntigo(parametros.situacao, parametros.unidade);
  if (destino) redirect(destino);
  const primeiroNome = (sessao?.user?.name ?? "").trim().split(/\s+/)[0] || "cliente";
  return <ConteudoPainel leitura={ctx} unidade={parametros.unidade} rotas={ROTAS_DO_PORTAL} titulo={`Olá, ${primeiroNome}`} />;
}
