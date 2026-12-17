/**
 * Página da rota `src/app/(painel)/minhas-notificacoes/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import Link from "next/link";
import { IconSettings } from "@tabler/icons-react";
import { listarNotificacoes } from "@/lib/notificacoes";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { botaoDiscreto, botaoSecundario } from "@/ui/botoes";
import { marcarTodasNotificacoesLidasAction } from "../notificacoes/actions";
import { FiltrosAvisos } from "../notificacoes/filtros-avisos";
import { filtrarAvisos, opcoesTipoAviso } from "@/lib/avisos-filtro";
import { ListaAvisos } from "../notificacoes/lista-avisos";

export default async function MinhasNotificacoesPage({ searchParams }: { searchParams: Promise<{ lidos?: string | string[]; tipo?: string | string[] }> }) {
  const ctx = await exigirAcessoARota("/minhas-notificacoes");
  const externo = ctx.perfil === "ADMIN_EXTERNO";
  const parametros = await searchParams;
  const { itens, naoLidas } = await listarNotificacoes(ctx);
  const opcoesTipo = opcoesTipoAviso(ctx.perfil);
  const { visiveis, apenasNaoLidos, tipo, filtrado } = filtrarAvisos(itens, parametros, opcoesTipo);

  return <div className={`w-full ${externo ? "max-w-[760px]" : "max-w-[900px]"}`}>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-2xl">Avisos</h1>
      <div className="flex flex-wrap items-center gap-2">
        {(externo || naoLidas > 0) && <form action={marcarTodasNotificacoesLidasAction}>
          <button disabled={naoLidas === 0} className={botaoSecundario}>Marcar todos como lidos</button>
        </form>}
        {/* Fase 6.3: os avisos do perfil, só leitura, ficam em Meu perfil. */}
        <Link href="/meu-perfil#avisos" className={botaoDiscreto}>{externo && <IconSettings aria-hidden="true" size={16} />} Preferências</Link>
      </div>
    </div>
    <FiltrosAvisos
      key={`${apenasNaoLidos}|${tipo}`}
      rota="/minhas-notificacoes"
      apenasNaoLidosInicial={apenasNaoLidos}
      tipoInicial={tipo}
      opcoesTipo={opcoesTipo}
      totalTodos={itens.length}
      totalNaoLidos={naoLidas}
    />
    <ListaAvisos itens={visiveis} filtrado={filtrado} externo={externo} />
  </div>;
}
