import Link from "next/link";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { carregarTrabalhoDoInterno, listarProjetosAtribuidos } from "@/lib/projetos-tarefas";
import { calcularDiasRestantes } from "@/lib/datas";
import { contarEsperasPorProjeto, corDoPrazo, itensAguardando } from "@/lib/painel-interno";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import { codigoProjeto } from "@/lib/identificadores-hierarquicos";
import { AnelProgresso, COR_ANEL, StatusPonto, Vazio } from "@/ui/lista";
import { interpretarBuscaLista } from "@/lib/busca-lista";
import { descricaoSemProximaEntrega, interpretarOrdemMeusProjetos, interpretarSituacaoMeusProjetos, prepararMeusProjetos, proximaEntrega, tarefaEmAberto } from "@/lib/lista-meus-projetos";
import { FiltrosMeusProjetos } from "./filtros-meus-projetos";
import { botaoSecundario } from "@/ui/botoes";
import { urlExportacaoPdf } from "@/lib/filtro-responsavel";

const status: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
const data = (v: Date | null) => v ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(v) : null;

export default async function MeusProjetosPage({ searchParams }: { searchParams: Promise<{ busca?: string | string[]; cliente?: string; situacao?: string | string[]; ordem?: string | string[] }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const parametros = await searchParams;
  const [projetos, limites, { tarefas, conferencias, esperas }] = await Promise.all([
    listarProjetosAtribuidos(ctx), buscarLimitesSemaforo(ctx), carregarTrabalhoDoInterno(ctx),
  ]);
  const aguardandoPorProjeto = contarEsperasPorProjeto(itensAguardando(tarefas, new Map(), esperas));
  const paraConferir = new Map<string, number>();
  for (const pedido of conferencias) {
    const id = pedido.subtarefa?.tarefa.projeto.id ?? pedido.tarefa?.projeto.id;
    if (id) paraConferir.set(id, (paraConferir.get(id) ?? 0) + 1);
  }

  // Busca, cliente, aba e ordem valem sobre os projetos que a RLS já entregou a este colaborador.
  const busca = interpretarBuscaLista(parametros.busca);
  const situacao = interpretarSituacaoMeusProjetos(parametros.situacao);
  const ordem = interpretarOrdemMeusProjetos(parametros.ordem);
  const clienteId = typeof parametros.cliente === "string" ? parametros.cliente : "";
  const { contagens, visiveis } = prepararMeusProjetos(projetos, { busca, clienteId, situacao, ordem });
  const clientes = [...new Map(projetos.map((p) => [p.clienteId, p.cliente.razaoSocial])).entries()]
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return (
    <div className="w-full max-w-[1280px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl">Meus projetos</h1>
        {/* A exportação leva os mesmos filtros da tela e só o que o colaborador enxerga (sem valor nem proposta). */}
        <Link
          href={urlExportacaoPdf("/api/exportacao-pdf/meus-projetos", { cliente: clienteId, busca, situacao: situacao === "ativos" ? undefined : situacao, ordem: ordem === "prazo" ? undefined : ordem })}
          className={botaoSecundario}
          title="Exporta a lista com os filtros aplicados"
        >Exportar PDF</Link>
      </div>
      <p className="mt-1 text-sm text-cinza">Projetos em que você atua.</p>
      <FiltrosMeusProjetos
        key={`${clienteId}|${situacao}|${ordem}`}
        buscaInicial={busca}
        clienteInicial={clienteId}
        situacaoInicial={situacao}
        ordemInicial={ordem}
        clientes={clientes}
        contagens={contagens}
        total={visiveis.length}
      />

      {visiveis.length === 0 ? (
        <Vazio
          titulo={projetos.length === 0 ? "Nenhum projeto por enquanto." : "Nenhum projeto nesta seleção."}
          descricao={projetos.length === 0 ? "Quando você receber um projeto, uma tarefa ou uma subtarefa, o projeto aparecerá aqui." : "Ajuste a busca, o cliente ou a aba."}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 min-[901px]:grid-cols-[repeat(auto-fill,minmax(min(340px,100%),1fr))]">
          {visiveis.map((p) => {
            const conclusao = calcularPercentualConclusao(p.tarefas);
            const abertas = p.tarefas.filter(tarefaEmAberto);
            // A próxima entrega é a tarefa em aberto com o prazo mais próximo que ainda conta (a que aguarda conferência não entra).
            const proxima = proximaEntrega(abertas);
            const dias = p.dataPrevistaConclusao ? calcularDiasRestantes(p.dataPrevistaConclusao) : null;
            const encerrado = p.status === "CONCLUIDO" || p.status === "CANCELADO";
            const cor = encerrado
              ? (p.status === "CONCLUIDO" ? "var(--verde)" : COR_ANEL.sem)
              : COR_ANEL[corDoPrazo(dias, limites.diasAmareloAte)];
            const pedidos = paraConferir.get(p.id) ?? 0;
            const aguardando = aguardandoPorProjeto.get(p.id) ?? 0;
            return (
              <li key={p.id} className={`relative flex min-w-0 flex-col rounded-cartao border border-linha bg-branco hover:border-linha-forte ${encerrado ? "opacity-75" : ""}`}>
                <div className="flex items-start justify-between gap-4 px-5 pt-[18px]">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2.5 text-[13px] text-cinza">
                      <span className="truncate">{p.cliente.razaoSocial}</span>
                      <StatusPonto status={p.status}>{status[p.status] ?? p.status}</StatusPonto>
                    </p>
                    <h2 className="mt-1 break-words text-base font-semibold">
                      <Link href={`/meus-projetos/${p.id}`} className="before:absolute before:inset-0 before:content-[''] hover:text-azul-esc">{p.nome}</Link>
                    </h2>
                    <p className="mt-0.5 text-xs tabular-nums text-faint">{codigoProjeto(p.cliente.numeroIdentificacao, p.numeroLocal)}</p>
                  </div>
                  <AnelProgresso percentual={conclusao.percentual} cor={cor} />
                </div>
                <p className="flex flex-wrap items-center gap-2 px-5 pb-4 pt-2.5 text-[13px] text-cinza">
                  Prazo
                  {p.dataPrevistaConclusao ? <b className="font-semibold tabular-nums text-ink">{data(p.dataPrevistaConclusao)}</b> : <span className="text-faint">sem previsão</span>}
                  <IndicadorSemaforoProjeto prazo={p.dataPrevistaConclusao} status={p.status} limites={limites} />
                  {pedidos > 0 && <span className="rounded-selo bg-azul-cl px-2 py-0.5 text-xs font-semibold text-azul-esc">{pedidos} para conferir</span>}
                  {aguardando > 0 && <span className="rounded-selo bg-lilas-cl px-2 py-0.5 text-xs font-semibold text-lilas">{aguardando} aguardando terceiros</span>}
                </p>
                <dl className="grid grid-cols-3 border-t border-linha">
                  {[
                    { rotulo: "Minhas pendências", valor: p.minhasPendencias, alerta: false },
                    { rotulo: "Minhas atrasadas", valor: p.minhasAtrasadas, alerta: p.minhasAtrasadas > 0 },
                    { rotulo: "Abertas na equipe", valor: abertas.length, alerta: false },
                  ].map((numero) => (
                    <div key={numero.rotulo} className="min-w-0 border-l border-linha px-3.5 py-3 first:border-l-0">
                      <dt className="break-words text-xs text-cinza">{numero.rotulo}</dt>
                      <dd className={`mt-0.5 text-xl font-semibold tabular-nums ${numero.alerta ? "text-critico" : numero.valor === 0 ? "text-faint" : "text-ink"}`}>{numero.valor}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-auto flex items-center justify-between gap-3 border-t border-linha px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-xs text-cinza">Próxima entrega</p>
                    <p className="text-[13.5px] font-medium">{proxima ? <span className="block truncate">{proxima.nome}</span> : <span className="font-normal text-faint">{descricaoSemProximaEntrega(abertas)}</span>}</p>
                  </div>
                  {proxima && <IndicadorSemaforoProjeto prazo={proxima.prazo} status={proxima.status} limites={limites} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
