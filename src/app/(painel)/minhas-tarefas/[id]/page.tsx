/**
 * Página da rota `src/app/(painel)/minhas-tarefas/[id]/page.tsx` (colaboradores). Recebe os parâmetros da rota, valida o acesso no servidor, obtém os dados e compõe a resposta visual; as regras de conclusão e permissão ficam nas funções de domínio e nas actions.
 */
import { calcularDiasRestantes, formatarDataHoraBrasilia } from "@/lib/datas";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusSubtarefa } from "@prisma/client";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { cancelarSolicitacaoConclusaoFormAction, concluirSubtarefaFormAction, concluirTarefaFormAction, decidirSolicitacaoConclusaoFormAction } from "@/app/(painel)/projetos/actions";
import { Comentarios } from "@/app/(painel)/projetos/comentarios";
import { carregarComentariosDasSubtarefas, podeMarcarVisivelAoCliente } from "@/lib/comentarios";
import { Etiqueta } from "@/ui/campo";
import { listarEtiquetas } from "@/lib/etiquetas";
import { EtiquetasSubtarefa } from "@/ui/etiquetas-subtarefa";
import { codigoSubtarefa, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { IndicadorSemaforoProjeto } from "@/ui/indicador-dias-restantes";
import { botaoPerigoPequeno, botaoPrimario, botaoPrimarioPequeno, botaoSecundario, botaoSecundarioPequeno } from "@/ui/botoes";
import { Avatar, BlocoLateral, Cartao, CartaoLateral, CelulaResumo, COR_DO_AVATAR_POR_PERFIL, FaixaResumo, ListaChaveValor, Trilha } from "@/ui/cartao";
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
import { temResponsavelCobravel } from "@/lib/cobranca-regras";
import { LinhaDoTempo } from "../../linha-do-tempo";
import { ROTULOS_STATUS_LISTA } from "@/lib/minhas-tarefas-lista";
import { AnelSubtarefa } from "@/ui/anel-subtarefa";
import { ICONES_DO_MENU, MenuMaisAcoes, type ItemDoMenu } from "@/ui/menu-mais-acoes";
import { StatusCardInline } from "@/ui/status-inline";
import { FaixaPedidoConclusao } from "@/app/(painel)/tarefas/[id]/faixa-pedido-conclusao";
import { anelDaSubtarefa, periodicidadeCurta, seloDaConversa, textoDaRecorrencia, textoDasOcorrenciasAnteriores } from "@/lib/tarefa-detalhe-regras";
import { proximaOcorrenciaDaTarefa } from "@/lib/regras-projetos-tarefas";
import { papelNaEquipe } from "@/lib/itens-da-equipe";
import { descricaoDaExigencia } from "@/lib/comprovantes-arquivos";
import { BotaoConcluir } from "../botao-concluir";
import { listarAcessosDaTarefaParaInterno } from "@/lib/acessos-tarefa-interno";
import { descreverAcessoATarefa } from "@/lib/acessos-tarefa-interno-regras";

const status: Record<StatusSubtarefa, string> = ROTULO_SITUACAO_SUBTAREFA;
const data = (v: Date | null) => v ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(v) : null;
const dataHora = (v: Date) => formatarDataHoraBrasilia(v);
const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;
const statusDoInterno = STATUS_INTERMEDIARIOS_DO_INTERNO.map((valor) => ({ valor, label: ROTULOS_STATUS_LISTA[valor] ?? valor }));

type SubtarefaDoDetalhe = NonNullable<Awaited<ReturnType<typeof buscarTarefaParaColaborador>>>["subtarefas"][number];

function AcoesDaSubtarefa({ s, usuarioId, interno, internoDoProjeto, tarefaAberta }: {
  s: SubtarefaDoDetalhe;
  usuarioId: string;
  interno: boolean;
  internoDoProjeto: boolean;
  tarefaAberta: boolean;
}) {
  const podeComecar = podeComecarSubtarefa({ ativo: true, status: s.status }, !tarefaAberta) && (s.responsavelDaSessao || internoDoProjeto);
  const pedido = s.solicitacaoConclusao;
  const ultimoEnvio = s.envios[0];
  return (
    <>
      {podeComecar && (
        <form action={comecarSubtarefaAction.bind(null, s.id)} className="mt-3"><button className={botaoPrimarioPequeno}>Começar</button></form>
      )}
      {subtarefaAberta(s.status) && s.responsavelDaSessao && (pedido
        ? (pedido.solicitadoPorId === usuarioId
          ? <form action={cancelarSolicitacaoConclusaoFormAction.bind(null, pedido.id)} className="mt-3"><p className="text-[13px] text-ambar">Sua solicitação aguarda confirmação.</p><button className={`mt-2 ${botaoSecundarioPequeno}`}>Retirar solicitação</button></form>
          : <p className="mt-3 text-[13px] text-ambar">Pedido de {pedido.solicitadoPorNome} aguarda confirmação.</p>)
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
                motivoDevolucao={s.situacaoEnvio === "devolvida" && (interno || ultimoEnvio?.solicitadoPorId === usuarioId) ? ultimoEnvio?.comentarioDecisao ?? null : null}
              />
            </div>
          : interno
            ? <div className="mt-3"><BotaoConcluir titulo={s.titulo} concluir={concluirSubtarefaFormAction.bind(null, s.id)} variante="detalhe"
                apoio={{ tipo: "SUBTAREFA", itemId: s.id }} /></div>
            : <form action={concluirSubtarefaFormAction.bind(null, s.id)} className="mt-3"><button className={botaoPrimarioPequeno}>Solicitar conclusão</button></form>)}
    </>
  );
}

export default async function MinhaTarefaDetalhePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ subtarefa?: string | string[]; linha?: string; limite?: string }>;
}) {
  const ctx = await exigirAcessoARota("/minhas-tarefas");
  const [{ id }, { subtarefa, linha, limite }] = await Promise.all([params, searchParams]);
  const interno = ctx.perfil === "ADMIN_INTERNO";
  if (!interno && Array.isArray(subtarefa)) notFound();
  const subtarefaSelecionada = typeof subtarefa === "string" ? subtarefa : undefined;
  const [t, limites] = await Promise.all([
    buscarTarefaParaColaborador(ctx, id, { incluirResumoInterno: interno, subtarefaDoExterno: subtarefaSelecionada }),
    buscarLimitesSemaforo(ctx),
  ]);
  if (!t) notFound();
  const tarefaAberta = t.status !== "CONCLUIDO" && t.status !== "CANCELADO";
  if (!interno && subtarefaSelecionada !== undefined) {
    const s = t.subtarefas.find((s) => s.id === subtarefaSelecionada && s.responsavelDaSessao);
    if (!s) notFound();
    const [pedidosPrazo, mensagens] = await Promise.all([carregarPedidosPrazo(ctx, id, [s.id]), carregarMensagens(ctx, id, [s.id])]);
    const alvo = { tipo: "SUBTAREFA" as const, id: s.id };
    return (
      <div className="mx-auto w-full max-w-[760px]">
        <Trilha itens={[{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: t.projeto.nome }]} />
        <section id={`subtarefa-${s.id}`} className="scroll-mt-24">
          <h1 className="break-words text-[26px]">{s.titulo}</h1>
          <p className="mt-1 break-words text-sm text-cinza">Subtarefa de {t.nome} · {t.projeto.cliente.razaoSocial}</p>
          <div role="group" aria-label="Prazo e envio" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] text-cinza">
            {s.prazo && <span className="tabular-nums">Prazo <time dateTime={s.prazo.toISOString().slice(0, 10)}>{data(s.prazo)}</time></span>}
            <IndicadorSemaforoProjeto prazo={s.prazo} status={s.status} limites={limites} emConferenciaDesde={s.emConferenciaDesde} />
            <StatusPonto status={s.status}>{status[s.status]}</StatusPonto>
            {subtarefaAberta(s.status) && s.comprovanteExigido && <span>{descricaoDaExigencia(s.comprovanteQuantidade ?? 1)}</span>}
          </div>
          {s.descricao && <p className="mt-4 whitespace-pre-wrap break-words text-sm text-cinza">{s.descricao}</p>}
          <AcoesDaSubtarefa s={s} usuarioId={ctx.usuarioId} interno={false} internoDoProjeto={false} tarefaAberta={tarefaAberta} />
          <div className="mt-4 empty:hidden">
            <CartaoPedidosPrazo tarefaId={id} alvo={alvo} prazoVigente={s.prazo}
              prazoDaTarefa={t.prazo} previsaoDoProjeto={pedidosPrazo.previsaoDoProjeto}
              estado={pedidosPrazo.estados.get(s.id)} pedidos={pedidosPrazo.porItem.get(s.id) ?? []} podeDecidir={false} podeRetirar />
          </div>
          <div className="mt-4 empty:hidden">
            <CartaoMensagens tarefaId={id} alvo={alvo} tituloDoItem={s.titulo} conversas={mensagens.get(s.id) ?? []} perfil={ctx.perfil} />
          </div>
          <EnviosComprovantes envios={s.envios.filter((envio) => envio.solicitadoPorId === ctx.usuarioId)} titulo="Envios da subtarefa" />
        </section>
      </div>
    );
  }
  // O colaborador externo não lê comentários (a conversa dele são as mensagens do item).
  const subtarefasComComentarios = ctx.perfil !== "ADMIN_EXTERNO" ? t.subtarefas.map((s) => s.id) : [];
  const [catalogoEtiquetas, pedidosPrazo, mensagens, comentarios, acessos] = await Promise.all([
    listarEtiquetas(ctx), carregarPedidosPrazo(ctx, id, t.subtarefas.map((s) => s.id)),
    carregarMensagens(ctx, id, t.subtarefas.map((s) => s.id)), carregarComentariosDasSubtarefas(ctx, subtarefasComComentarios),
    t.internoDoProjeto ? listarAcessosDaTarefaParaInterno(ctx, id) : Promise.resolve([]),
  ]);
  const subtarefasSemResponsavel = t.subtarefas.filter(s => s.status !== StatusSubtarefa.CANCELADO && !s.atribuidoAId && !s.atribuidoAUsuarioId);
  const subtarefasConcluidas = t.subtarefas.filter(s => s.status === StatusSubtarefa.CONCLUIDO).length;
  const podeSolicitar = t.podeConcluirTarefa && tarefaAberta;
  const solicitacao = t.solicitacaoConclusao;
  const caminho = `/minhas-tarefas/${id}`;
  const editarStatus = t.internoDoProjeto && tarefaAberta && !solicitacao;
  const recorrente = !!(t.periodicidade || t.serieId);
  const podeCancelar = t.internoDoProjeto && tarefaAberta && !recorrente && !solicitacao && !t.subtarefas.some((s) => s.solicitacaoConclusao);
  const acoes: ItemDoMenu[] = t.internoDoProjeto ? [{ rotulo: "Duplicar tarefa", href: `${caminho}/duplicar`, icone: ICONES_DO_MENU.duplicar }] : [];
  if (podeCancelar) acoes.push({ rotulo: "Cancelar tarefa", href: `${caminho}/cancelar`, perigo: true });
  const rotuloStatus = ROTULOS_STATUS_LISTA[t.status] ?? t.status;
  const concluirSemComprovante = podeSolicitar && !solicitacao && !t.comprovanteExigido;
  const apoioDaTarefa = t.responsavelDaSessao ? { tipo: "TAREFA" as const, itemId: id } : undefined;
  const baseDaSerie = t.prazoOriginal ?? t.prazo;
  const recorrencia = t.periodicidade ? textoDaRecorrencia(t.periodicidade, baseDaSerie, t.diaSemana) : null;
  const proximaOcorrencia = interno ? proximaOcorrenciaDaTarefa(t) : null;
  const subtarefasAtrasadas = t.subtarefas.filter((s) => subtarefaAberta(s.status) && !s.emConferenciaDesde && s.prazo && calcularDiasRestantes(s.prazo) < 0).length;
  const responsaveis = t.responsaveisDoResumo;
  const avisoAntecipado = t.diasAntecedencia ? plural(t.diasAntecedencia, "dia", "dias") + " antes" : null;
  const ocorrencias = t.ocorrenciasAnteriores;
  const resumoOcorrencias = ocorrencias && textoDasOcorrenciasAnteriores(ocorrencias.itens.length, ocorrencias.comprovantes);
  const pedidosParaConferir = [...t.enviosDaTarefa, ...t.subtarefas.flatMap((s) => s.envios)]
    .filter((envio) => envio.status === "PENDENTE" && envio.podeDecidir)
    .sort((a, b) => a.solicitadoEm.getTime() - b.solicitadoEm.getTime());
  const titulosDasSubtarefas = new Map(t.subtarefas.map((s) => [s.id, s.titulo]));
  const abriuComprovantesDaTarefa = pedidosParaConferir.some((envio) => envio.tarefaId === t.id);
  const comprovantesDaTarefa = t.enviosDaTarefa.some((envio) => envio.arquivos.length > 0 || envio.anexosApoio.length > 0 || envio.status === "PENDENTE")
    ? <div id="comprovantes-da-tarefa" className="scroll-mt-24"><EnviosComprovantes envios={t.enviosDaTarefa} titulo="Comprovantes da tarefa" /></div>
    : null;
  const descricaoDaTarefa = t.descricao && (
    <BlocoLateral titulo="Descrição">
      <p className="whitespace-pre-wrap break-words text-[13.5px] leading-6 text-cinza">{t.descricao}</p>
    </BlocoLateral>
  );
  const documentosDeApoio = t.documentos.length > 0 && (
    <DocumentosDoProjeto titulo="Documentos de apoio" documentos={t.documentos} clienteId={t.projeto.cliente.id} projetoId={t.projetoId} somenteLeitura />
  );
  const ancoraDaSubtarefa = (subtarefaId: string) => {
    const filtro = new URLSearchParams({ subtarefa: subtarefaId });
    if (linha) filtro.set("linha", linha);
    if (limite) filtro.set("limite", limite);
    return `${caminho}?${filtro}#subtarefa-${subtarefaId}`;
  };

  return <div className="w-full max-w-[1280px]">
    <Trilha itens={interno ? [
      { rotulo: "Meus projetos", href: "/meus-projetos" },
      { rotulo: t.projeto.cliente.razaoSocial, href: `/meus-clientes/${t.projeto.cliente.id}` },
      { rotulo: t.projeto.nome, href: `/meus-projetos/${t.projeto.id}` },
    ] : [{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: t.projeto.nome }]} />

    <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <h1 className="break-words text-[26px]">{t.nome}</h1>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-cinza">
          <span className="tabular-nums">{codigoTarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal)}</span>
          {interno ? recorrencia && <span>Recorrente: {recorrencia}</span> : <span>{t.projeto.cliente.razaoSocial}</span>}
          <span>Criada por {t.criadoPorNome ?? "registro anterior"} em <span className="tabular-nums">{dataHora(t.criadoEm)}</span></span>
        </div>
        {!interno && (
          <div role="group" aria-label="Prazo e envio" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] text-cinza">
            {t.prazo && <span className="tabular-nums">Prazo <time dateTime={t.prazo.toISOString().slice(0, 10)}>{data(t.prazo)}</time></span>}
            <IndicadorSemaforoProjeto prazo={t.prazo} status={t.status} limites={limites} emConferenciaDesde={t.emConferenciaDesde} />
            {tarefaAberta && t.comprovanteExigido && <span>{descricaoDaExigencia(t.comprovanteQuantidade ?? 1)}</span>}
            {recorrencia && <span>{recorrencia}</span>}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 lg:max-w-[60%] lg:justify-end">
        {editarStatus ? (
          <StatusCardInline status={t.status} label={rotuloStatus} opcoes={statusDoInterno} action={alterarStatusDoInternoAction.bind(null, id)} alinhar="esquerda"
            rodape={concluirSemComprovante ? <BotaoConcluir titulo={t.nome} concluir={concluirTarefaFormAction.bind(null, id)} variante="menu" apoio={apoioDaTarefa} /> : undefined} />
        ) : <StatusPonto status={t.status}>{rotuloStatus}</StatusPonto>}
        {t.internoDoProjeto && tarefaAberta && <Link href={`/minhas-tarefas/${t.id}/editar`} className={botaoSecundario}>Editar</Link>}
        {acoes.length > 0 && <div className="ml-auto lg:ml-0"><MenuMaisAcoes itens={acoes} /></div>}
        {interno && concluirSemComprovante && !editarStatus && <BotaoConcluir titulo={t.nome} concluir={concluirTarefaFormAction.bind(null, id)} variante="detalhe" apoio={apoioDaTarefa} />}
        {!interno && concluirSemComprovante && (
          <form action={concluirTarefaFormAction.bind(null, t.id)}>
            <button className={botaoPrimario} title="A conclusão só será registrada depois da confirmação da Talita.">Solicitar conclusão</button>
          </form>
        )}
      </div>
    </div>

    {podeSolicitar && solicitacao && !abriuComprovantesDaTarefa && (
      <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-3.5 text-sm text-ambar">
        {solicitacao.solicitadoPorId === ctx.usuarioId
          ? <><span>Sua solicitação de conclusão aguarda confirmação.</span><form action={cancelarSolicitacaoConclusaoFormAction.bind(null, solicitacao.id)}><button className={botaoSecundario}>Retirar solicitação</button></form></>
          : <span>Pedido de {solicitacao.solicitadoPorNome} aguardando confirmação.</span>}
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
    {!interno && comprovantesDaTarefa && <div className="mb-6">{comprovantesDaTarefa}</div>}

    {subtarefasSemResponsavel.length > 0 && <div role="status" className="mb-6 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-3.5 text-sm text-ambar"><strong className="font-semibold">Atribuição pendente:</strong> {subtarefasSemResponsavel.length} {subtarefasSemResponsavel.length === 1 ? "subtarefa está" : "subtarefas estão"} sem responsável. A administração precisa definir quem ficará responsável.</div>}

    {interno && <FaixaResumo rotulo="Resumo da tarefa" colunas={4} proporcoes="1.1fr 1.2fr 1fr 1fr">
      <CelulaResumo rotulo="Prazo" detalhe={avisoAntecipado ? `Aviso ao responsável ${avisoAntecipado}` : undefined}>
        {t.prazo ? <span>{data(t.prazo)}</span> : <span className="text-faint">Sem prazo</span>}
        <IndicadorSemaforoProjeto prazo={t.prazo} status={t.status} limites={limites} emConferenciaDesde={t.emConferenciaDesde} />
      </CelulaResumo>
      <CelulaResumo rotulo="Responsável"
          acao={t.internoDoProjeto && tarefaAberta && !solicitacao && temResponsavelCobravel(responsaveis)
            ? <BotaoCobrar tarefaId={id} tipo="TAREFA" itemId={id} comoLink /> : undefined}>
          {responsaveis.length ? (
            <ul className="w-full space-y-2">
              {responsaveis.map((r) => (
                <li key={r.valor} className="flex min-w-0 items-center gap-2">
                  <Avatar nome={r.nome} tamanho={32} />
                  <span className="min-w-0 leading-tight">
                    <span className="block break-words text-base">{r.voce ? "Você" : r.nome}</span>
                    <span className="block text-[12.5px] font-normal text-cinza">{papelNaEquipe(r)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <span className="text-base font-normal text-cinza">{t.responsavelId || t.responsavelUsuarioId ? "Responsável indisponível" : "Sem responsável"}</span>}
      </CelulaResumo>
      <CelulaResumo rotulo="Subtarefas" detalhe={subtarefasAtrasadas > 0 ? <span className="text-critico">{plural(subtarefasAtrasadas, "atrasada", "atrasadas")}</span> : undefined}>
        <span>{subtarefasConcluidas} de {t.subtarefas.length}</span>
        <span className="text-[13px] font-normal text-cinza">concluídas</span>
      </CelulaResumo>
      {proximaOcorrencia
        ? <CelulaResumo rotulo="Próxima ocorrência" detalhe="Criada automaticamente ao concluir esta"><span>{data(proximaOcorrencia)}</span></CelulaResumo>
        : <CelulaResumo rotulo="Recorrência"><span className="text-base font-normal text-cinza">{recorrencia ?? "Não recorrente"}</span></CelulaResumo>}
    </FaixaResumo>}

    {interno && pedidosParaConferir.map((pedido) => (
      <FaixaPedidoConclusao key={pedido.id}
        pedido={{
          id: pedido.id,
          quem: pedido.solicitadoPorNome,
          item: pedido.subtarefaId ? titulosDasSubtarefas.get(pedido.subtarefaId) ?? t.nome : t.nome,
          quando: dataHora(pedido.solicitadoEm),
          arquivos: pedido.arquivos.length,
          ancora: pedido.subtarefaId ? ancoraDaSubtarefa(pedido.subtarefaId) : "#comprovantes-da-tarefa",
        }}
        decidir={decidirSolicitacaoConclusaoFormAction.bind(null, pedido.id)} />
    ))}

    <div className={`grid gap-6 ${interno ? "min-[1101px]:grid-cols-[minmax(0,1fr)_340px] min-[1101px]:items-start" : "lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start"}`}>
      <div className="flex min-w-0 flex-col gap-6">
      {interno && comprovantesDaTarefa}
      <Cartao
        titulo={<>Subtarefas <span className="rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{subtarefasConcluidas}/{t.subtarefas.length}</span></>}
        semMargem
        acao={t.podeCriarSubtarefas ? <Link href={`/minhas-tarefas/${id}/subtarefas/nova`} className={botaoPrimarioPequeno}>+ Nova subtarefa</Link> : undefined}
      >
        {t.subtarefas.length === 0 ? <p className="px-5 py-8 text-center text-sm text-cinza">Nenhuma subtarefa nesta tarefa.</p> : t.subtarefas.map(s => {
          const conversas = mensagens.get(s.id) ?? [];
          const conversa = interno && subtarefaAberta(s.status) ? seloDaConversa(conversas) : null;
          const nomes = s.responsaveisDoResumo.map((r) => r.voce ? "Você" : r.nome).join(", ");
          return (
          <details key={s.id} id={`subtarefa-${s.id}`} open={subtarefaSelecionada === s.id} className="group scroll-mt-24 border-t border-linha first:border-t-0">
            <summary className={`grid cursor-pointer list-none gap-x-2 gap-y-1.5 px-5 py-3.5 hover:bg-cabecalho xl:items-center xl:gap-3 [&::-webkit-details-marker]:hidden ${interno ? "grid-cols-[18px_minmax(0,1fr)_18px] xl:grid-cols-[18px_minmax(0,1fr)_112px_112px_18px]" : "xl:grid-cols-[minmax(0,1fr)_96px_104px_150px_18px]"}`}>
              {interno && <AnelSubtarefa tipo={anelDaSubtarefa(s.status, !!s.solicitacaoConclusao)} rotulo={s.solicitacaoConclusao ? "Conclusão solicitada" : status[s.status]} />}
              <span className="min-w-0">
                <span className="block break-words font-medium text-ink">{s.titulo}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] tabular-nums text-faint">
                  {codigoSubtarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, t.numeroLocal, s.numeroLocal)}
                  {interno && s.solicitacaoConclusao && <Etiqueta tom="atencao">Conclusão solicitada</Etiqueta>}
                  {conversa && <Etiqueta tom="atencao">{conversa === "aguardando" ? "Aguardando resposta" : "Mensagem a responder"}</Etiqueta>}
                </span>
                {interno && s.ultimaCobranca && subtarefaAberta(s.status) && <span className="mt-0.5 block text-[12.5px] text-cinza">Última cobrança em {data(s.ultimaCobranca)}</span>}
              </span>
              <span className={`text-[13px] text-ink ${interno ? "col-start-2 row-start-2 break-words xl:col-start-3 xl:row-start-1" : "truncate"}`}>
                {nomes || (interno && s.responsavelDaSessao ? "Você" : s.atribuidoA?.nome ?? s.atribuidoAUsuario?.nome) || <span className="text-faint">{interno && (s.atribuidoAId || s.atribuidoAUsuarioId) ? "Responsável indisponível" : "Sem responsável"}</span>}
              </span>
              <div className={interno ? "col-start-2 row-start-3 xl:col-start-4 xl:row-start-1" : undefined}>
                <CelulaPrazo prazo={s.prazo} status={s.status} ativo limites={limites} emConferenciaDesde={s.emConferenciaDesde} />
              </div>
              {!interno && <span className="flex flex-wrap items-center gap-2">
                <StatusPonto status={s.status}>{status[s.status]}</StatusPonto>
                {s.solicitacaoConclusao && <Etiqueta tom="atencao">Aguardando confirmação</Etiqueta>}
              </span>}
              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className={`shrink-0 text-cinza transition-transform group-open:rotate-180 ${interno ? "col-start-3 row-start-1 xl:col-start-5" : "hidden xl:block"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>
            </summary>
            <div className="border-t border-linha bg-cabecalho px-5 py-4">
              <p className="text-sm leading-6 text-cinza">{s.descricao || "Sem descrição."}</p>
              {interno && s.comprovanteExigido && !s.responsavelDaSessao && (
                <div className="mt-3 rounded-controle border border-linha bg-branco p-3 text-sm text-cinza">
                  <p><strong className="font-semibold text-ink">Comprovante exigido</strong> · {descricaoDaExigencia(s.comprovanteQuantidade) ?? "Sim"}</p>
                  {s.comprovanteInstrucoes.length > 0 && <ul className="mt-1 list-disc pl-5">{s.comprovanteInstrucoes.map((instrucao, indice) => <li key={indice} className="break-words">{instrucao}</li>)}</ul>}
                </div>
              )}
              <p className="mt-2 text-xs text-cinza">Criado por: {s.criadoPorNome ?? "Registro anterior"} · {dataHora(s.criadoEm)}</p>
              {t.internoDoProjeto && tarefaAberta && subtarefaAberta(s.status) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link href={`${caminho}/subtarefas/${s.id}/editar`} className={botaoSecundarioPequeno}>Editar subtarefa</Link>
                  {!recorrente && !s.solicitacaoConclusao && <Link href={`${caminho}/subtarefas/${s.id}/cancelar`} className={botaoPerigoPequeno}>Cancelar subtarefa</Link>}
                </div>
              )}
              {t.internoDoProjeto && tarefaAberta && subtarefaAberta(s.status) && !s.solicitacaoConclusao && temResponsavelCobravel(s.responsaveisDoResumo) && (
                <div className="mt-3"><BotaoCobrar tarefaId={t.id} tipo="SUBTAREFA" itemId={s.id} pequeno /></div>
              )}
              <EtiquetasSubtarefa nomes={s.etiquetas} catalogo={catalogoEtiquetas} />
              <AcoesDaSubtarefa s={s} usuarioId={ctx.usuarioId} interno={interno} internoDoProjeto={t.internoDoProjeto} tarefaAberta={tarefaAberta} />
              <div className="mt-3 empty:hidden">
                <CartaoPedidosPrazo tarefaId={id} alvo={{ tipo: "SUBTAREFA", id: s.id }} prazoVigente={s.prazo}
                  prazoDaTarefa={t.prazo} previsaoDoProjeto={pedidosPrazo.previsaoDoProjeto}
                  estado={pedidosPrazo.estados.get(s.id)} pedidos={pedidosPrazo.porItem.get(s.id) ?? []}
                  podeDecidir={ctx.perfil === "ADMIN_INTERNO"} podeRetirar={ctx.perfil === "ADMIN_EXTERNO"} />
              </div>
              <EnviosComprovantes envios={s.envios} />
              <div className="mt-3 empty:hidden">
                <CartaoMensagens tarefaId={id} alvo={{ tipo: "SUBTAREFA", id: s.id }} tituloDoItem={s.titulo} conversas={conversas} perfil={ctx.perfil} />
              </div>
              {ctx.perfil !== "ADMIN_EXTERNO" && <Comentarios comentarios={comentarios.porSubtarefa.get(s.id) ?? []} usuariosMencionaveis={comentarios.usuariosMencionaveis} podeMarcarVisivel={podeMarcarVisivelAoCliente(ctx.perfil, { subtarefaId: s.id })} podeRetirarDoPortal={ctx.perfil === "ADMIN"} nivel="subtarefa" entidadeId={s.id} tarefaId={t.id} />}
            </div>
          </details>
          );
        })}
        {resumoOcorrencias && ocorrencias && (
          <details className="border-t border-linha px-5 py-3.5 text-[13px] text-cinza">
            <summary className="cursor-pointer"><span>{resumoOcorrencias}</span> <span className="font-semibold text-azul-esc">Ver histórico</span></summary>
            <ul className="mt-2 space-y-1">
              {ocorrencias.itens.map((o) => (
                <li key={o.id}>
                  <Link href={`/minhas-tarefas/${o.id}`} className="font-medium text-azul-esc hover:underline">
                    {codigoTarefa(t.projeto.cliente.numeroIdentificacao, t.projeto.numeroLocal, o.numeroLocal)} · {data(o.prazo) ?? "Sem prazo"}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Cartao>

      {/* Só a equipe comenta no nível da tarefa: o externo tem a conversa por item (mensagens) e não lê comentários. */}
      {ctx.perfil === "ADMIN_INTERNO" && <LinhaDoTempo alvo={{ tarefaId: id }} nivel="tarefa" entidadeId={id} criadoEm={t.criadoEm} caminho={`/minhas-tarefas/${id}`} parametros={{ subtarefa: subtarefaSelecionada, linha, limite }} />}
      </div>

      {interno ? (
        <CartaoLateral>
          {descricaoDaTarefa}
          <BlocoLateral titulo="Configuração">
            <ListaChaveValor itens={[
              { rotulo: "Periodicidade", valor: t.periodicidade ? periodicidadeCurta(t.periodicidade, baseDaSerie, t.diaSemana) : "Não recorrente" },
              { rotulo: "Aviso antecipado", valor: avisoAntecipado ?? "Sem aviso extra" },
              { rotulo: "Confirmação de conclusão", valor: "Obrigatória" },
            ]} />
          </BlocoLateral>
          {acessos.length > 0 && (
            <BlocoLateral titulo="Quem acessa esta tarefa">
              <ul aria-label="Pessoas com acesso à tarefa" className="grid gap-2.5">
                {acessos.map((pessoa, indice) => (
                  <li key={indice} className="flex min-w-0 items-center gap-2.5 text-[13.5px] leading-[1.3]">
                    <Avatar nome={pessoa.nome} tamanho={28} cor={COR_DO_AVATAR_POR_PERFIL[pessoa.perfil]} />
                    <div className="min-w-0 break-words">
                      <p>{pessoa.voce ? "Você" : pessoa.nome}</p>
                      <p className="text-xs text-cinza">{descreverAcessoATarefa(pessoa)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </BlocoLateral>
          )}
          {documentosDeApoio}
        </CartaoLateral>
      ) : <>
        {descricaoDaTarefa && <CartaoLateral>{descricaoDaTarefa}</CartaoLateral>}
        {documentosDeApoio && <CartaoLateral>{documentosDeApoio}</CartaoLateral>}
      </>}
    </div>
  </div>;
}
