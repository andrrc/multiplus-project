/**
 * Página da rota `src/app/(painel)/minhas-tarefas/[id]/page.tsx` (colaboradores). Recebe os parâmetros da rota, valida o acesso no servidor, obtém os dados e compõe a resposta visual; as regras de conclusão e permissão ficam nas funções de domínio e nas actions.
 */
import { formatarDataHoraBrasilia } from "@/lib/datas";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusSubtarefa } from "@prisma/client";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { cancelarSolicitacaoConclusaoFormAction, concluirSubtarefaFormAction, concluirTarefaFormAction } from "@/app/(painel)/projetos/actions";
import { Comentarios } from "@/app/(painel)/projetos/comentarios";
import { carregarComentariosDasSubtarefas, podeMarcarVisivelAoCliente } from "@/lib/comentarios";
import { Etiqueta } from "@/ui/campo";
import { listarEtiquetas } from "@/lib/etiquetas";
import { EtiquetasSubtarefa } from "@/ui/etiquetas-subtarefa";
import { codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { botaoPerigo, botaoPerigoPequeno, botaoPrimario, botaoPrimarioPequeno, botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { BlocoLateral, Cartao, CartaoLateral, CelulaResumo, FaixaResumo, Trilha } from "@/ui/cartao";
import { DocumentosDoProjeto } from "@/app/(painel)/projetos/[id]/documentos-projeto";
import { CelulaPrazo, StatusPonto } from "@/ui/lista";
import { EnviosComprovantes } from "@/app/(painel)/projetos/envios-comprovantes";
import { EnviarComprovante } from "./enviar-comprovante";
import { carregarPedidosPrazo } from "@/lib/pedidos-prazo";
import { CartaoPedidosPrazo } from "./pedido-prazo/cartao";
import { carregarMensagens } from "@/lib/mensagens-item";
import { CartaoMensagens } from "./mensagens/cartao";
import { STATUS_INTERMEDIARIOS_DO_INTERNO } from "@/lib/escrita-do-interno";
import { alterarStatusDoInternoAction, comecarSubtarefaAction } from "../escrita-actions";
import { podeComecarSubtarefa, ROTULO_SITUACAO_SUBTAREFA, subtarefaAberta } from "@/lib/situacao-subtarefa";
import { BotaoCobrar } from "../../cobranca/botao-cobrar";
import { LinhaDoTempo } from "../../linha-do-tempo";
import { ROTULOS_STATUS_LISTA } from "@/lib/minhas-tarefas-lista";
import { inputClass } from "@/ui/campo";

const status: Record<StatusSubtarefa, string> = ROTULO_SITUACAO_SUBTAREFA;
const statusTarefa: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento", VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada", PROTOCOLADO: "Protocolado", SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão", COM_EXIGENCIA_A_CUMPRIR: "Com exigência", CONCLUIDO: "Concluída", CANCELADO: "Cancelada" };
const data = (v: Date | null) => v ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(v) : null;
const dataHora = (v: Date) => formatarDataHoraBrasilia(v);

export default async function MinhaTarefaDetalhePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ subtarefa?: string; linha?: string; limite?: string }>;
}) {
  const ctx = await exigirAcessoARota("/minhas-tarefas");
  const { id } = await params;
  const [t, limites] = await Promise.all([buscarTarefaParaColaborador(ctx, id), buscarLimitesSemaforo(ctx)]);
  if (!t) notFound();
  // O colaborador externo não lê comentários (a conversa dele são as mensagens do item).
  const subtarefasComComentarios = ctx.perfil !== "ADMIN_EXTERNO" ? t.subtarefas.map((s) => s.id) : [];
  const [catalogoEtiquetas, pedidosPrazo, mensagens, comentarios, { subtarefa: subtarefaSelecionada, linha, limite }] = await Promise.all([
    listarEtiquetas(ctx), carregarPedidosPrazo(ctx, id, t.subtarefas.map((s) => s.id)),
    carregarMensagens(ctx, id, t.subtarefas.map((s) => s.id)), carregarComentariosDasSubtarefas(ctx, subtarefasComComentarios), searchParams,
  ]);
  const subtarefasSemResponsavel = t.subtarefas.filter(s => s.status !== StatusSubtarefa.CANCELADO && !s.atribuidoAId && !s.atribuidoAUsuarioId);
  const subtarefasConcluidas = t.subtarefas.filter(s => s.status === StatusSubtarefa.CONCLUIDO).length;
  const tarefaAberta = t.status !== "CONCLUIDO" && t.status !== "CANCELADO";
  const podeSolicitar = t.podeConcluirTarefa && tarefaAberta;
  const solicitacao = t.solicitacaoConclusao;
  // Só o colaborador interno tem a tela de projetos; o externo vê apenas o nome.
  const podeAbrirProjeto = ctx.perfil === "ADMIN_INTERNO";

  return <div className="w-full max-w-[1280px]">
    <Trilha itens={[{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: t.projeto.nome, href: podeAbrirProjeto ? `/meus-projetos/${t.projeto.id}` : undefined }]} />

    <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <h1 className="break-words text-[26px]">{t.nome}</h1>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-cinza">
          <span className="tabular-nums">{codigoTarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal)}</span>
          <span>{t.projeto.cliente.razaoSocial}</span>
          <span>Criada por {t.criadoPorNome ?? "registro anterior"} em <span className="tabular-nums">{dataHora(t.criadoEm)}</span></span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 lg:max-w-[60%] lg:justify-end">
        <StatusPonto status={t.status}>{statusTarefa[t.status] ?? t.status}</StatusPonto>
        {t.internoDoProjeto && tarefaAberta && <Link href={`/minhas-tarefas/${t.id}/editar`} className={botaoSecundario}>Editar</Link>}
        {t.internoDoProjeto && <Link href={`/minhas-tarefas/${t.id}/duplicar`} className={botaoSecundario}>Duplicar tarefa</Link>}
        {t.internoDoProjeto && tarefaAberta && <Link href={`/minhas-tarefas/${t.id}/cancelar`} className={botaoPerigo}>Cancelar tarefa</Link>}
        {t.internoDoProjeto && tarefaAberta && !solicitacao && <BotaoCobrar tarefaId={t.id} tipo="TAREFA" itemId={t.id} />}
        {podeSolicitar && !solicitacao && !t.comprovanteExigido && (
          <form action={concluirTarefaFormAction.bind(null, t.id)}>
            <button className={botaoPrimario} title="A conclusão só será registrada depois da confirmação da Talita.">Solicitar conclusão</button>
          </form>
        )}
      </div>
    </div>

    {podeSolicitar && solicitacao && (
      <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-3.5 text-sm text-ambar">
        {solicitacao.solicitadoPorId === ctx.usuarioId
          ? <><span>Sua solicitação de conclusão aguarda confirmação da Talita.</span><form action={cancelarSolicitacaoConclusaoFormAction.bind(null, solicitacao.id)}><button className={botaoSecundario}>Retirar solicitação</button></form></>
          : <span>Pedido de {solicitacao.solicitadoPorNome} aguardando confirmação da Talita.</span>}
      </div>
    )}

    {podeSolicitar && t.comprovanteExigido && !solicitacao && (
      <div className="mb-6">
        <Cartao titulo="Enviar comprovante">
          <EnviarComprovante
            tipo="TAREFA"
            itemId={t.id}
            quantidade={t.comprovanteQuantidade ?? 1}
            instrucoes={t.comprovanteInstrucoes}
            fotoExemploUrl={t.comprovanteExemploChave ? `/api/comprovantes/exemplo/tarefa/${t.id}` : null}
            rascunhosIniciais={t.rascunhosDaTarefa}
            acaoEnviar={concluirTarefaFormAction.bind(null, t.id)}
            motivoDevolucao={t.situacaoEnvioDaTarefa === "devolvida" ? t.enviosDaTarefa[0]?.comentarioDecisao ?? null : null}
          />
        </Cartao>
      </div>
    )}
    <div className="mb-6 empty:hidden">
      <CartaoPedidosPrazo tarefaId={id} alvo={{ tipo: "TAREFA", id }} prazoVigente={t.prazo}
        previsaoDoProjeto={pedidosPrazo.previsaoDoProjeto} estado={pedidosPrazo.estados.get(id)}
        pedidos={pedidosPrazo.porItem.get(id) ?? []} podeDecidir={ctx.perfil === "ADMIN_INTERNO"} podeRetirar={ctx.perfil === "ADMIN_EXTERNO"} />
    </div>
    <div className="mb-6 empty:hidden">
      <CartaoMensagens tarefaId={id} alvo={{ tipo: "TAREFA", id }} tituloDoItem={t.nome} conversas={mensagens.get(id) ?? []} perfil={ctx.perfil} />
    </div>
    {t.enviosDaTarefa.some((envio) => envio.arquivos.length > 0 || envio.status === "PENDENTE") && <div className="mb-6"><EnviosComprovantes envios={t.enviosDaTarefa} titulo="Comprovantes da tarefa" /></div>}

    {subtarefasSemResponsavel.length > 0 && <div role="status" className="mb-6 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-3.5 text-sm text-ambar"><strong className="font-semibold">Atribuição pendente:</strong> {subtarefasSemResponsavel.length} {subtarefasSemResponsavel.length === 1 ? "subtarefa está" : "subtarefas estão"} sem responsável. A administração precisa definir quem ficará responsável.</div>}

    <FaixaResumo rotulo="Resumo da tarefa" colunas={3}>
      <CelulaResumo rotulo="Prazo">
        {t.prazo ? <span>{data(t.prazo)}</span> : <span className="text-faint">Sem prazo</span>}
        <IndicadorSemaforoProjeto prazo={t.prazo} status={t.status} limites={limites} emConferenciaDesde={t.emConferenciaDesde} />
      </CelulaResumo>
      <CelulaResumo rotulo="Subtarefas">
        <span>{subtarefasConcluidas} de {t.subtarefas.length}</span>
        <span className="text-[13px] font-normal text-cinza">concluídas</span>
      </CelulaResumo>
      <CelulaResumo rotulo="Projeto">
        {podeAbrirProjeto
          ? <Link href={`/meus-projetos/${t.projeto.id}`} className="truncate text-base hover:text-azul-esc">{t.projeto.nome}</Link>
          : <span className="truncate text-base">{t.projeto.nome}</span>}
      </CelulaResumo>
    </FaixaResumo>

    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="flex min-w-0 flex-col gap-6">
      <Cartao
        titulo={<>Subtarefas <span className="rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{subtarefasConcluidas}/{t.subtarefas.length}</span></>}
        semMargem
        acao={t.podeCriarSubtarefas ? <Link href={`/minhas-tarefas/${id}/subtarefas/nova`} className={botaoPrimarioPequeno}>+ Nova subtarefa</Link> : undefined}
      >
        {t.subtarefas.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nenhuma subtarefa nesta tarefa.</p> : t.subtarefas.map(s => (
          <details key={s.id} id={`subtarefa-${s.id}`} open={subtarefaSelecionada === s.id} className="group border-t border-linha first:border-t-0">
            <summary className="grid cursor-pointer list-none gap-2 px-5 py-3.5 hover:bg-cabecalho xl:grid-cols-[minmax(0,1fr)_96px_104px_150px_18px] xl:items-center xl:gap-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block break-words font-medium text-ink">{s.titulo}</span>
                <span className="mt-px block text-[12.5px] tabular-nums text-faint">{codigoSubtarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal, s.numeroLocal)}</span>
              </span>
              <span className="truncate text-[13px] text-ink">{s.atribuidoA?.nome ?? s.atribuidoAUsuario?.nome ?? <span className="text-faint">Sem responsável</span>}</span>
              <CelulaPrazo prazo={s.prazo} status={s.status} ativo limites={limites} emConferenciaDesde={s.emConferenciaDesde} />
              <span className="flex flex-wrap items-center gap-2">
                <StatusPonto status={s.status}>{status[s.status]}</StatusPonto>
                {s.solicitacaoConclusao && <Etiqueta tom="atencao">Aguardando confirmação</Etiqueta>}
              </span>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className="hidden shrink-0 text-cinza transition-transform group-open:rotate-180 xl:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>
            </summary>
            <div className="border-t border-linha bg-cabecalho px-5 py-4">
              <p className="text-sm leading-6 text-cinza">{s.descricao || "Sem descrição."}</p>
              <p className="mt-2 text-xs text-cinza">Criado por: {s.criadoPorNome ?? "Registro anterior"} · {dataHora(s.criadoEm)}</p>
              {t.internoDoProjeto && tarefaAberta && subtarefaAberta(s.status) && (
                <p className="mt-2"><span className="flex flex-wrap gap-2"><Link href={`/minhas-tarefas/${t.id}/subtarefas/${s.id}/editar`} className={botaoSecundarioPequeno}>Editar subtarefa</Link><Link href={`/minhas-tarefas/${t.id}/subtarefas/${s.id}/cancelar`} className={botaoPerigoPequeno}>Cancelar subtarefa</Link></span></p>
              )}
              {t.internoDoProjeto && tarefaAberta && subtarefaAberta(s.status) && !s.solicitacaoConclusao && (s.atribuidoA || s.atribuidoAUsuario) && <div className="mt-3"><BotaoCobrar tarefaId={t.id} tipo="SUBTAREFA" itemId={s.id} pequeno /></div>}
              <EtiquetasSubtarefa nomes={s.etiquetas} catalogo={catalogoEtiquetas} />
              {/* Fase 7: o responsável (ou o interno do projeto) marca o início; enviar comprovante ou pedir a conclusão também começa. */}
              {podeComecarSubtarefa({ ativo: true, status: s.status }, !tarefaAberta) && (s.responsavelDaSessao || t.internoDoProjeto) && (
                <form action={comecarSubtarefaAction.bind(null, s.id)} className="mt-3"><button className={botaoPrimarioPequeno}>Começar</button></form>
              )}
              {subtarefaAberta(s.status) && s.responsavelDaSessao && (s.solicitacaoConclusao
                ? (s.solicitacaoConclusao.solicitadoPorId === ctx.usuarioId
                  ? <form action={cancelarSolicitacaoConclusaoFormAction.bind(null, s.solicitacaoConclusao.id)} className="mt-3"><p className="text-[13px] text-ambar">Seu pedido está aguardando confirmação da Talita.</p><button className={`mt-2 ${botaoSecundarioPequeno}`}>Retirar solicitação</button></form>
                  : <p className="mt-3 text-[13px] text-ambar">Pedido de {s.solicitacaoConclusao.solicitadoPorNome} aguardando confirmação da Talita.</p>)
                : s.comprovanteExigido
                  ? <div className="mt-4 rounded-cartao border border-linha bg-branco p-4">
                      <EnviarComprovante
                        tipo="SUBTAREFA"
                        itemId={s.id}
                        quantidade={s.comprovanteQuantidade ?? 1}
                        instrucoes={s.comprovanteInstrucoes}
                        fotoExemploUrl={s.comprovanteExemploChave ? `/api/comprovantes/exemplo/subtarefa/${s.id}` : null}
                        rascunhosIniciais={s.rascunhos}
                        acaoEnviar={concluirSubtarefaFormAction.bind(null, s.id)}
                        motivoDevolucao={s.situacaoEnvio === "devolvida" ? s.envios[0]?.comentarioDecisao ?? null : null}
                      />
                    </div>
                  : <form action={concluirSubtarefaFormAction.bind(null, s.id)} className="mt-3"><button className={botaoPrimarioPequeno}>Solicitar conclusão</button></form>)}
              <div className="mt-3 empty:hidden">
                <CartaoPedidosPrazo tarefaId={id} alvo={{ tipo: "SUBTAREFA", id: s.id }} prazoVigente={s.prazo}
                  prazoDaTarefa={t.prazo} previsaoDoProjeto={pedidosPrazo.previsaoDoProjeto}
                  estado={pedidosPrazo.estados.get(s.id)} pedidos={pedidosPrazo.porItem.get(s.id) ?? []}
                  podeDecidir={ctx.perfil === "ADMIN_INTERNO"} podeRetirar={ctx.perfil === "ADMIN_EXTERNO"} />
              </div>
              <EnviosComprovantes envios={s.envios} />
              <div className="mt-3 empty:hidden">
                <CartaoMensagens tarefaId={id} alvo={{ tipo: "SUBTAREFA", id: s.id }} tituloDoItem={s.titulo} conversas={mensagens.get(s.id) ?? []} perfil={ctx.perfil} />
              </div>
              {ctx.perfil !== "ADMIN_EXTERNO" && <Comentarios comentarios={comentarios.porSubtarefa.get(s.id) ?? []} usuariosMencionaveis={comentarios.usuariosMencionaveis} podeMarcarVisivel={podeMarcarVisivelAoCliente(ctx.perfil, { subtarefaId: s.id })} podeRetirarDoPortal={ctx.perfil === "ADMIN"} nivel="subtarefa" entidadeId={s.id} tarefaId={t.id} />}
            </div>
          </details>
        ))}
      </Cartao>

      {/* Só a equipe comenta no nível da tarefa: o externo tem a conversa por item (mensagens) e não lê comentários. */}
      {ctx.perfil === "ADMIN_INTERNO" && <LinhaDoTempo alvo={{ tarefaId: id }} nivel="tarefa" entidadeId={id} criadoEm={t.criadoEm} caminho={`/minhas-tarefas/${id}`} parametros={{ subtarefa: subtarefaSelecionada, linha, limite }} />}
      </div>

      {t.internoDoProjeto && tarefaAberta && (
        <CartaoLateral>
          <BlocoLateral titulo="Status da tarefa">
            <form action={alterarStatusDoInternoAction.bind(null, t.id)} className="grid gap-2">
              <select name="status" defaultValue={t.status} aria-label="Status da tarefa" className={inputClass}>
                {STATUS_INTERMEDIARIOS_DO_INTERNO.map((opcao) => <option key={opcao} value={opcao}>{ROTULOS_STATUS_LISTA[opcao] ?? opcao}</option>)}
              </select>
              <button className={botaoSecundario}>Atualizar status</button>
              <p className="text-[12.5px] leading-5 text-cinza">Concluir e cancelar têm fluxo próprio.</p>
            </form>
          </BlocoLateral>
        </CartaoLateral>
      )}

      {t.descricao && (
        <CartaoLateral>
          <BlocoLateral titulo="Descrição">
            <p className="whitespace-pre-wrap break-words text-[13.5px] leading-6 text-cinza">{t.descricao}</p>
          </BlocoLateral>
        </CartaoLateral>
      )}

      {/* Documentos de apoio que a administração vinculou à tarefa (só leitura; a RLS decide quem os vê). */}
      {t.documentos.length > 0 && (
        <CartaoLateral>
          <DocumentosDoProjeto titulo="Documentos de apoio" documentos={t.documentos} clienteId="" projetoId={t.projetoId} somenteLeitura />
        </CartaoLateral>
      )}
    </div>
  </div>;
}
