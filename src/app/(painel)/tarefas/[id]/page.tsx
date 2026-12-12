/**
 * Página da rota `src/app/(painel)/tarefas/[id]/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 * O desenho segue o protótipo `telas-novas/sistema-gestao-multiplus/05-tarefa` (10/12/2026); os textos vêm de `@/lib/tarefa-detalhe-regras`.
 */
import { formatarDataHoraBrasilia, calcularDiasRestantes } from "@/lib/datas";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { comTransacaoCompartilhada } from "@/lib/prisma-app";
import { buscarTarefa, listarEnviosDaTarefa, listarPessoasParaProjeto } from "@/lib/projetos-tarefas";
import { listarQuemAcessaTarefa } from "@/lib/acesso-projeto";
import { proximaOcorrenciaDaTarefa } from "@/lib/regras-projetos-tarefas";
import { EnviosComprovantes } from "@/app/(painel)/projetos/envios-comprovantes";
import { CartaoPedidosPrazo } from "@/app/(painel)/minhas-tarefas/[id]/pedido-prazo/cartao";
import { carregarPedidosPrazo } from "@/lib/pedidos-prazo";
import { carregarMensagens } from "@/lib/mensagens-item";
import { CartaoMensagens } from "@/app/(painel)/minhas-tarefas/[id]/mensagens/cartao";
import { descricaoDaExigencia } from "@/lib/comprovantes-arquivos";
import {
  atualizarStatusSubtarefaAction,
  alterarStatusTarefaAction,
  atualizarResponsavelSubtarefaFormAction,
  decidirSolicitacaoConclusaoFormAction,
  definirAtivoTarefaFormAction,
  excluirTarefaAction,
} from "@/app/(painel)/projetos/actions";
import { Etiqueta, inputClass } from "@/ui/campo";
import { Comentarios } from "@/app/(painel)/projetos/comentarios";
import { carregarComentariosDasSubtarefas, podeMarcarVisivelAoCliente } from "@/lib/comentarios";
import { BotaoCobrar } from "@/app/(painel)/cobranca/botao-cobrar";
import { LinhaDoTempo } from "@/app/(painel)/linha-do-tempo";
import { StatusSubtarefa } from "@prisma/client";
import { ROTULO_SITUACAO_SUBTAREFA, subtarefaAberta } from "@/lib/situacao-subtarefa";
import { StatusCardInline, StatusInline } from "@/ui/status-inline";
import { listarEtiquetas } from "@/lib/etiquetas";
import { EtiquetasSubtarefa } from "@/ui/etiquetas-subtarefa";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { botaoDiscretoPequeno, botaoPrimarioPequeno, botaoSecundario } from "@/ui/botoes";
import { ICONES_DO_MENU, MenuMaisAcoes } from "@/ui/menu-mais-acoes";
import { DocumentosDoProjeto } from "@/app/(painel)/projetos/[id]/documentos-projeto";
import { Avatar, BlocoLateral, Cartao, CartaoLateral, CelulaResumo, COR_DO_AVATAR_POR_PERFIL, corDoAvatarPorNome, FaixaResumo, ListaChaveValor, Trilha } from "@/ui/cartao";
import { CelulaPrazo } from "@/ui/lista";
import { papelDoResponsavel } from "@/lib/projeto-detalhe-regras";
import {
  anelDaSubtarefa, periodicidadeCurta, seloDaConversa, textoDaRecorrencia, textoDasOcorrenciasAnteriores, type AnelDaSubtarefa,
} from "@/lib/tarefa-detalhe-regras";
import { FaixaPedidoConclusao } from "./faixa-pedido-conclusao";

const statuses: Record<string, string> = {
  A_INICIAR: "A iniciar",
  EM_ANDAMENTO: "Em andamento",
  AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento",
  VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada",
  PROTOCOLADO: "Protocolado",
  SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão",
  COM_EXIGENCIA_A_CUMPRIR: "Com exigência",
  CONCLUIDO: "Concluída",
  CANCELADO: "Cancelada",
};

const data = (v: Date | null) => v ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(v) : null;
const dataHora = (v: Date) => formatarDataHoraBrasilia(v);
const statusSubtarefa: Record<StatusSubtarefa, string> = ROTULO_SITUACAO_SUBTAREFA;
const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;

/** Ícone de situação da subtarefa (protótipo 05-tarefa): vazio, meio cheio, âmbar em conferência, verde concluída. */
function Anel({ tipo, rotulo }: { tipo: AnelDaSubtarefa; rotulo: string }) {
  const base = "relative mt-0.5 block h-[18px] w-[18px] shrink-0 rounded-full border-2";
  const estilo: Record<AnelDaSubtarefa, string> = {
    "a-iniciar": "border-linha-forte",
    andamento: "border-azul bg-[linear-gradient(90deg,var(--color-azul)_50%,transparent_50%)]",
    conferencia: "border-ambar",
    concluida: "border-verde bg-verde",
    cancelada: "border-linha-forte bg-papel",
  };
  return (
    <span className={`${base} ${estilo[tipo]}`} title={rotulo}>
      {tipo === "concluida" && <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute inset-0 m-auto h-3 w-3 fill-none stroke-branco stroke-[3.5]" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
      <span className="sr-only">{rotulo}</span>
    </span>
  );
}

export default async function TarefaDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ subtarefa?: string; linha?: string; limite?: string }> }) {
  const ctx = await exigirAcessoARota("/tarefas");
  const { id } = await params;
  const { subtarefa: subtarefaSelecionada, linha, limite } = await searchParams;
  // Todas as leituras da página numa transação só, com o mesmo contexto de RLS.
  const dados = await comTransacaoCompartilhada(ctx, async () => {
    const tarefa = await buscarTarefa(ctx, id, true);
    if (!tarefa) return null;
    const subtarefasComComentarios = tarefa.ativo ? tarefa.subtarefas.filter((s) => s.ativo).map((s) => s.id) : [];
    const leituras = await Promise.all([
      listarPessoasParaProjeto(ctx, tarefa.projeto.clienteId),
      listarEtiquetas(ctx),
      buscarLimitesSemaforo(ctx),
      listarEnviosDaTarefa(ctx, id),
      carregarPedidosPrazo(ctx, id, tarefa.subtarefas.map((s) => s.id)),
      carregarMensagens(ctx, id, tarefa.subtarefas.map((s) => s.id)),
      listarQuemAcessaTarefa(ctx, id),
      carregarComentariosDasSubtarefas(ctx, subtarefasComComentarios),
    ]);
    return { tarefa, leituras };
  });
  if (!dados) notFound();
  const t = dados.tarefa;
  const [{ pessoas, usuarios }, catalogoEtiquetas, limites, envios, pedidosPrazo, mensagens, quemAcessa, comentarios] = dados.leituras;
  const subtarefasSemResponsavel = t.subtarefas.filter(s => s.ativo && s.status !== StatusSubtarefa.CANCELADO && !s.atribuidoAId && !s.atribuidoAUsuarioId);
  const proximaOcorrencia = proximaOcorrenciaDaTarefa(t);
  const subtarefasConcluidas = t.subtarefas.filter(s => s.status === StatusSubtarefa.CONCLUIDO).length;
  const subtarefasAtrasadas = t.subtarefas.filter(s => s.ativo && subtarefaAberta(s.status) && !s.emConferenciaDesde && s.prazo && calcularDiasRestantes(s.prazo) < 0).length;
  const baseDaSerie = t.prazoOriginal ?? t.prazo;
  const aberta = t.status !== "CONCLUIDO" && t.status !== "CANCELADO";

  // Responsável no resumo: nome e papel ("Colaborador externo · Manutenção", "Equipe").
  const responsavel = t.responsavel;
  const papel = !responsavel ? null : "perfil" in responsavel
    ? papelDoResponsavel({ tipo: "usuario", perfil: responsavel.perfil })
    : [responsavel.temAcesso ? "Colaborador externo" : null, responsavel.cargo].filter(Boolean).join(" · ") || "Pessoa da empresa";
  const corDoResponsavel = !responsavel ? "" : "perfil" in responsavel ? COR_DO_AVATAR_POR_PERFIL[responsavel.perfil] : corDoAvatarPorNome(responsavel.nome);

  // Faixa do protótipo: o pedido de conclusão pendente mais antigo que a administração pode decidir.
  const titulos = new Map(t.subtarefas.map((s) => [s.id, s.titulo]));
  const pendente = envios
    .filter((envio) => envio.status === "PENDENTE" && envio.podeDecidir)
    .sort((a, b) => a.solicitadoEm.getTime() - b.solicitadoEm.getTime())[0];
  // Selo "Conclusão solicitada": qualquer pedido pendente (a conferência do prazo só conta os pedidos com arquivo).
  const comPedidoPendente = new Set(envios.filter((envio) => envio.status === "PENDENTE" && envio.subtarefaId).map((envio) => envio.subtarefaId));
  const ocorrencias = textoDasOcorrenciasAnteriores(t.ocorrenciasAnteriores.itens.length, t.ocorrenciasAnteriores.comprovantes);

  return (
    <div className="w-full max-w-[1280px]">
      <Trilha itens={[
        { rotulo: "Projetos", href: "/projetos" },
        { rotulo: t.projeto.cliente.razaoSocial, href: `/clientes/${t.projeto.clienteId}` },
        { rotulo: t.projeto.nome, href: `/projetos/${t.projetoId}` },
      ]} />

      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-[26px]">{t.nome}</h1>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-cinza">
            <span className="tabular-nums">{codigoTarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal)}</span>
            {t.periodicidade && (() => {
              const [nome, ...resto] = textoDaRecorrencia(t.periodicidade, baseDaSerie, t.diaSemana).split(", ");
              return <span>Recorrente: <b className="font-medium text-ink">{nome}</b>{resto.length > 0 && `, ${resto.join(", ")}`}</span>;
            })()}
            <span>Criada {t.criadoPorNome ? `por ${t.criadoPorNome} ` : ""}em <span className="tabular-nums">{data(t.criadoEm)}</span></span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {t.ativo ? (
            <>
              <StatusCardInline status={t.status} label={statuses[t.status]} opcoes={Object.entries(statuses).map(([valor, label]) => ({ valor, label }))} action={alterarStatusTarefaAction.bind(null, id)} />
              <Link href={`/tarefas/${id}/editar`} className={`${botaoSecundario} gap-2`}>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 fill-none stroke-current stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>
                Editar
              </Link>
              <MenuMaisAcoes
                itens={[{ rotulo: "Duplicar tarefa", href: `/tarefas/${id}/duplicar`, icone: ICONES_DO_MENU.duplicar }]}
                desativar={{
                  rotulo: "Desativar tarefa",
                  titulo: `Desativar a tarefa "${t.nome}"?`,
                  descricao: (
                    <>
                      <p>A tarefa sai das listas e fica só para consulta:</p>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        <li>as subtarefas deixam de aparecer e de gerar avisos;</li>
                        <li>o histórico e os comentários ficam guardados;</li>
                        <li>a tarefa pode ser reativada a qualquer momento.</li>
                      </ul>
                    </>
                  ),
                  action: excluirTarefaAction.bind(null, id),
                }}
              />
            </>
          ) : (
            <>
              <Etiqueta tom="apagado">Desativada</Etiqueta>
              <form action={definirAtivoTarefaFormAction.bind(null, id, true)}><button className={botaoSecundario}>Reativar tarefa</button></form>
            </>
          )}
        </div>
      </div>

      {/* Proporções do protótipo 05-tarefa (.summary.s5). */}
      <FaixaResumo rotulo="Resumo da tarefa" colunas={4} proporcoes="1.1fr 1.2fr 1fr 1fr">
        <CelulaResumo rotulo="Prazo" detalhe={t.diasAntecedencia ? `Aviso ao responsável ${plural(t.diasAntecedencia, "dia", "dias")} antes` : undefined}>
          {t.prazo ? <span>{data(t.prazo)}</span> : <span className="text-faint">Sem prazo</span>}
          <IndicadorSemaforoProjeto prazo={t.prazo} status={t.status} ativo={t.ativo} limites={limites} emConferenciaDesde={t.emConferenciaDesde} />
        </CelulaResumo>
        <CelulaResumo
          rotulo="Responsável"
          // Cobrar a tarefa inteira fica com o responsável, na linha do rótulo; a cobrança de cada subtarefa fica na subtarefa.
          acao={t.ativo && aberta && responsavel ? <BotaoCobrar tarefaId={id} tipo="TAREFA" itemId={id} comoLink /> : undefined}
        >
          {responsavel ? (
            <span className="flex min-w-0 items-center gap-2.5">
              <Avatar nome={responsavel.nome} cor={corDoResponsavel} />
              <span className="min-w-0 leading-tight">
                <span className="block break-words text-base">{responsavel.nome}</span>
                {papel && <span className="block text-[12.5px] font-normal text-cinza">{papel}</span>}
              </span>
            </span>
          ) : <span className="text-ambar">Sem responsável</span>}
        </CelulaResumo>
        <CelulaResumo rotulo="Subtarefas" detalhe={subtarefasAtrasadas > 0 ? <span className="text-critico">{plural(subtarefasAtrasadas, "atrasada", "atrasadas")}</span> : undefined}>
          <span>{subtarefasConcluidas} de {t.subtarefas.length}</span>
          <span className="text-[13px] font-normal text-cinza">concluídas</span>
        </CelulaResumo>
        {proximaOcorrencia && t.periodicidade ? (
          <CelulaResumo rotulo="Próxima ocorrência" detalhe="Criada automaticamente ao concluir esta">
            <span>{data(proximaOcorrencia)}</span>
          </CelulaResumo>
        ) : (
          <CelulaResumo rotulo="Recorrência">
            {t.periodicidade ? <span className="capitalize">{textoDaRecorrencia(t.periodicidade, baseDaSerie, t.diaSemana)}</span> : <span className="text-base font-normal text-cinza">Não recorrente</span>}
          </CelulaResumo>
        )}
      </FaixaResumo>

      {pendente && (
        <FaixaPedidoConclusao
          pedido={{
            id: pendente.id,
            quem: pendente.solicitadoPorNome,
            item: pendente.subtarefaId ? titulos.get(pendente.subtarefaId) ?? t.nome : t.nome,
            quando: dataHora(pendente.solicitadoEm),
            arquivos: pendente.arquivos.length,
            ancora: pendente.subtarefaId ? `/tarefas/${id}?subtarefa=${pendente.subtarefaId}#subtarefa-${pendente.subtarefaId}` : "#comprovantes-da-tarefa",
          }}
          decidir={decidirSolicitacaoConclusaoFormAction.bind(null, pendente.id)}
        />
      )}

      <div className="mb-6 empty:hidden">
        <CartaoPedidosPrazo tarefaId={id} alvo={{ tipo: "TAREFA", id }} prazoVigente={t.prazo}
          previsaoDoProjeto={pedidosPrazo.previsaoDoProjeto} pedidos={pedidosPrazo.porItem.get(id) ?? []} podeDecidir podeRetirar={false} />
      </div>

      <div className="mb-6 empty:hidden">
        <CartaoMensagens tarefaId={id} alvo={{ tipo: "TAREFA", id }} tituloDoItem={t.nome} conversas={mensagens.get(id) ?? []} perfil={ctx.perfil} />
      </div>

      {subtarefasSemResponsavel.length > 0 && <div role="status" className="mb-6 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-3.5 text-sm text-ambar">
        <strong className="font-semibold">Atribuição pendente:</strong> {subtarefasSemResponsavel.length} {subtarefasSemResponsavel.length === 1 ? "subtarefa está" : "subtarefas estão"} sem responsável.
        <Link href={`/tarefas/${id}?subtarefa=${subtarefasSemResponsavel[0].id}#subtarefa-${subtarefasSemResponsavel[0].id}`} className="ml-1 font-semibold underline underline-offset-2">Atribuir agora</Link>
      </div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <Cartao
            titulo="Subtarefas"
            semMargem
            acao={t.ativo ? (
              <Link href={`/tarefas/${id}/subtarefas/nova`} className={`${botaoPrimarioPequeno} gap-1.5`}>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-current stroke-2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                Nova subtarefa
              </Link>
            ) : undefined}
          >
            {t.subtarefas.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm font-medium text-ink">Nenhuma subtarefa ainda</p>
                <p className="mt-1 text-[13px] text-cinza">Cadastre a primeira etapa desta tarefa.</p>
              </div>
            ) : t.subtarefas.map(s => {
              const selo = seloDaConversa(mensagens.get(s.id) ?? []);
              const nomeResponsavel = s.atribuidoA?.nome ?? s.atribuidoAUsuario?.nome;
              return (
                <details key={s.id} id={`subtarefa-${s.id}`} open={subtarefaSelecionada === s.id} className="group border-t border-linha first:border-t-0">
                  <summary className="grid cursor-pointer list-none grid-cols-[18px_minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-5 py-3.5 hover:bg-cabecalho xl:grid-cols-[18px_minmax(0,1fr)_120px_112px_18px] xl:items-center [&::-webkit-details-marker]:hidden">
                    <span className="row-span-2 xl:row-span-1"><Anel tipo={anelDaSubtarefa(s.status, comPedidoPendente.has(s.id))} rotulo={comPedidoPendente.has(s.id) ? "Conclusão solicitada" : statusSubtarefa[s.status]} /></span>
                    <span className="min-w-0">
                      <span className="block break-words font-medium text-ink xl:truncate">{s.titulo}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-cinza">
                        {comPedidoPendente.has(s.id) && <span className="rounded-[4px] bg-ambar-cl px-1.5 py-px text-[11.5px] font-semibold text-ambar">Conclusão solicitada</span>}
                        {selo === "aguardando" && <span className="rounded-[4px] border border-ambar/40 bg-ambar-cl px-1.5 py-px text-[11.5px] font-medium text-ambar">Aguardando resposta</span>}
                        {selo === "responder" && <span className="rounded-[4px] bg-azul-cl px-1.5 py-px text-[11.5px] font-semibold text-azul-esc">Mensagem a responder</span>}
                        <span className="tabular-nums text-faint">{codigoSubtarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal, s.numeroLocal)}</span>
                        <EtiquetasSubtarefa nomes={s.etiquetas} catalogo={catalogoEtiquetas} compacta />
                      </span>
                      {s.ultimaCobranca && subtarefaAberta(s.status) && <span className="mt-0.5 block text-[12.5px] text-cinza">Última cobrança em <span className="tabular-nums">{data(s.ultimaCobranca)}</span></span>}
                    </span>
                    <span className="col-start-2 truncate text-[13px] text-ink xl:col-start-auto">{nomeResponsavel ?? <span className="text-ambar">Sem responsável</span>}</span>
                    <span className="col-start-3 row-start-1 justify-self-end xl:col-start-auto xl:row-start-auto xl:justify-self-start">
                      <CelulaPrazo prazo={s.prazo} status={s.status} ativo={s.ativo} limites={limites} emConferenciaDesde={s.emConferenciaDesde} />
                    </span>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className="hidden shrink-0 text-cinza transition-transform group-open:rotate-180 xl:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>
                  </summary>
                  <div className="px-5 pb-5 xl:pl-[52px]">
                    <p className="text-sm leading-[1.6] text-ink">{s.descricao || <span className="text-cinza">Sem descrição.</span>}</p>
                    {s.comprovanteExigido && (
                      <div className="mt-3 flex gap-2.5 rounded-controle border border-linha bg-papel px-3.5 py-2.5 text-[13px] text-ink">
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-px h-4 w-4 shrink-0 fill-none stroke-cinza stroke-[1.8]" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="m8 12 3 3 5-6" /></svg>
                        <p><b className="font-semibold">Comprovante exigido:</b> {descricaoDaExigencia(s.comprovanteQuantidade) ?? "sim"}. Sem os anexos, o responsável não consegue pedir a conclusão.</p>
                      </div>
                    )}
                    <EtiquetasSubtarefa nomes={s.etiquetas} catalogo={catalogoEtiquetas} />
                    {s.comprovanteExemploChave && <Image src={`/api/comprovantes/exemplo/subtarefa/${s.id}`} alt={`Foto de exemplo de ${s.titulo}`} width={1024} height={768} unoptimized className="mt-3 max-h-64 w-fit max-w-full rounded-controle border border-linha object-contain" />}
                    <div className="my-3 empty:hidden">
                      <CartaoPedidosPrazo tarefaId={id} alvo={{ tipo: "SUBTAREFA", id: s.id }} prazoVigente={s.prazo}
                        prazoDaTarefa={t.prazo} previsaoDoProjeto={pedidosPrazo.previsaoDoProjeto}
                        pedidos={pedidosPrazo.porItem.get(s.id) ?? []} podeDecidir podeRetirar={false} />
                    </div>
                    <div className="my-3 empty:hidden">
                      <CartaoMensagens tarefaId={id} alvo={{ tipo: "SUBTAREFA", id: s.id }} tituloDoItem={s.titulo} conversas={mensagens.get(s.id) ?? []} perfil={ctx.perfil} />
                    </div>
                    <EnviosComprovantes envios={envios.filter((envio) => envio.subtarefaId === s.id)} titulo="Comprovantes" />
                    {t.ativo && s.ativo && (
                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-linha pt-3.5">
                        <StatusInline status={s.status} label={statusSubtarefa[s.status]} opcoes={Object.values(StatusSubtarefa).map(valor => ({ valor, label: statusSubtarefa[valor] }))} action={atualizarStatusSubtarefaAction.bind(null, s.id)} alinhar="esquerda" />
                        <span className="flex-1" />
                        <Link href={`/tarefas/${id}/subtarefas/${s.id}/editar`} className={botaoDiscretoPequeno}>Editar subtarefa</Link>
                        {subtarefaAberta(s.status) && (s.atribuidoA || s.atribuidoAUsuario) && <BotaoCobrar tarefaId={id} tipo="SUBTAREFA" itemId={s.id} pequeno />}
                      </div>
                    )}
                    {t.ativo && s.ativo && <form action={atualizarResponsavelSubtarefaFormAction.bind(null, s.id)} className="mt-3 flex flex-wrap items-end gap-2"><label className="grid gap-1 text-xs font-medium">Responsável<select name="responsavelId" required defaultValue={s.atribuidoAUsuarioId ? `usuario:${s.atribuidoAUsuarioId}` : s.atribuidoAId ?? ""} className={`${inputClass} min-w-[220px]`}><option value="" disabled>Selecione</option><optgroup label="Equipe Múltiplus">{usuarios.map(u => <option key={u.id} value={`usuario:${u.id}`}>{u.nome}</option>)}</optgroup><optgroup label="Pessoas envolvidas">{pessoas.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</optgroup></select></label><button className={botaoSecundario}>Salvar responsável</button></form>}
                    <p className="mt-3 text-xs text-cinza">Criado por: {s.criadoPorNome ?? "Registro anterior"} · <span className="tabular-nums">{dataHora(s.criadoEm)}</span></p>
                    {t.ativo && s.ativo && <div className="mt-3"><Comentarios comentarios={comentarios.porSubtarefa.get(s.id) ?? []} usuariosMencionaveis={comentarios.usuariosMencionaveis} podeMarcarVisivel={podeMarcarVisivelAoCliente(ctx.perfil, { subtarefaId: s.id })} podeRetirarDoPortal={ctx.perfil === "ADMIN"} nivel="subtarefa" entidadeId={s.id} tarefaId={t.id} /></div>}
                  </div>
                </details>
              );
            })}
            {ocorrencias && (
              <details className="group/anteriores border-t border-linha">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-[13px] text-cinza [&::-webkit-details-marker]:hidden">
                  <span>{ocorrencias}</span>
                  <span className="font-medium text-azul-esc group-open/anteriores:hidden">Ver histórico</span>
                  <span className="hidden font-medium text-azul-esc group-open/anteriores:inline">Ocultar</span>
                </summary>
                <ul className="px-5 pb-3">
                  {t.ocorrenciasAnteriores.itens.map((o) => (
                    <li key={o.id} className="border-t border-linha first:border-t-0">
                      <Link href={`/tarefas/${o.id}`} className="flex items-center justify-between gap-3 py-2 text-[13px] text-ink hover:text-azul-esc">
                        <span className="tabular-nums">{codigoTarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, o.numeroLocal)}</span>
                        <span className="tabular-nums text-cinza">Prazo {data(o.prazo) ?? "sem data"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Cartao>

          <div id="comprovantes-da-tarefa" className="empty:hidden">
            <EnviosComprovantes envios={envios.filter((envio) => envio.tarefaId === t.id)} titulo="Comprovantes da tarefa" />
          </div>

          <LinhaDoTempo alvo={{ tarefaId: t.id }} nivel="tarefa" entidadeId={t.id} criadoEm={t.criadoEm} caminho={`/tarefas/${t.id}`} parametros={{ subtarefa: subtarefaSelecionada, linha, limite }} />
        </div>

        <CartaoLateral>
          {t.descricao && (
            <BlocoLateral titulo="Descrição">
              <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[1.55] text-ink">{t.descricao}</p>
            </BlocoLateral>
          )}
          <BlocoLateral titulo="Configuração">
            <ListaChaveValor
              itens={[
                { rotulo: "Periodicidade", valor: t.periodicidade ? periodicidadeCurta(t.periodicidade, baseDaSerie, t.diaSemana) : "Não recorrente" },
                { rotulo: "Aviso antecipado", valor: t.diasAntecedencia ? `${plural(t.diasAntecedencia, "dia", "dias")} antes` : <span className="text-cinza">Sem aviso extra</span> },
                { rotulo: "Comprovante exigido", valor: t.comprovanteExigido ? (descricaoDaExigencia(t.comprovanteQuantidade) ?? "Sim") : <span className="text-cinza">Não</span> },
              ]}
            />
            <div className="mt-2.5 flex items-center justify-between gap-3 text-[13px]">
              <span className="text-cinza">Responsável pode criar subtarefas</span>
              {t.colaboradorPodeCriarSubtarefas
                ? <span className="rounded-[4px] bg-verde-cl px-2 py-px text-xs font-semibold text-verde-esc">Sim</span>
                : <span className="rounded-[4px] bg-papel px-2 py-px text-xs font-semibold text-cinza">Não</span>}
            </div>
            {t.comprovanteExemploChave && <Image src={`/api/comprovantes/exemplo/tarefa/${t.id}`} alt="Foto de exemplo do comprovante" width={1024} height={768} unoptimized className="mt-3 max-h-64 w-fit max-w-full rounded-controle border border-linha object-contain" />}
          </BlocoLateral>
          <BlocoLateral titulo="Quem acessa esta tarefa">
            {quemAcessa.length === 0 ? (
              <p className="text-[13px] text-cinza">Ninguém tem acesso a esta tarefa.</p>
            ) : (
              <ul className="grid gap-2.5">
                {quemAcessa.map((pessoa) => (
                  <li key={pessoa.chave} className="flex min-w-0 items-center gap-2.5 text-[13.5px] leading-[1.3]">
                    <Avatar nome={pessoa.nome} tamanho={28} cor={COR_DO_AVATAR_POR_PERFIL[pessoa.perfil]} />
                    <div className="min-w-0">
                      <p className="break-words text-ink">{pessoa.nome}</p>
                      <p className="break-words text-xs text-cinza">{pessoa.descricao}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </BlocoLateral>
          <DocumentosDoProjeto titulo="Documentos de apoio" documentos={t.documentos} clienteId={t.projeto.clienteId} projetoId={t.projetoId} tarefaId={t.id} />
          <BlocoLateral titulo="Registro">
            <ListaChaveValor
              itens={[
                { rotulo: "Criada em", valor: dataHora(t.criadoEm) },
                { rotulo: "Última alteração", valor: dataHora(t.atualizadoEm) },
              ]}
            />
          </BlocoLateral>
        </CartaoLateral>
      </div>
    </div>
  );
}
