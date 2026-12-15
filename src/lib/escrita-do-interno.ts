/**
 * Escrita do colaborador interno em tarefas (Fase 3b, análise em docs/analises/fase3b-escrita-do-colaborador-interno.md).
 * Tudo roda com o contexto dele: o RLS e os gatilhos do banco são a barreira, e as checagens daqui só dão mensagens claras.
 * O interno só atua nos projetos em que tem atribuição, só cria tarefa simples (sem recorrência nem comprovante exigido,
 * que são da administração) e só escolhe responsável entre as pessoas do projeto (função `responsavel_valido_no_projeto`).
 */
import { StatusTarefa, type Prisma } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { prisma } from "@/lib/prisma";
import { validarHoraParaStatusDaVisita, validarHoraVisita } from "@/lib/horario-visita";
import { dispararEventoNotificacao, dispararNotificacaoAtribuicaoRecebida, listarAdministradoresAtivos } from "@/lib/notificacoes";

/** Os sete status que o interno pode escolher; Concluído e Cancelado têm fluxo próprio. */
export const STATUS_INTERMEDIARIOS_DO_INTERNO: readonly StatusTarefa[] = [
  StatusTarefa.A_INICIAR,
  StatusTarefa.EM_ANDAMENTO,
  StatusTarefa.AGUARDANDO_DOCUMENTO_CLIENTE,
  StatusTarefa.VISITA_REUNIAO_AGENDADA,
  StatusTarefa.PROTOCOLADO,
  StatusTarefa.SOB_ANALISE_ORGAO_AMBIENTAL,
  StatusTarefa.COM_EXIGENCIA_A_CUMPRIR,
];

export const LIMITE_NOME_DA_TAREFA = 200;

export function exigirInterno(ctx: ContextoUsuario): void {
  if (ctx.perfil !== "ADMIN_INTERNO") throw new Error("Ação exclusiva do colaborador interno.");
}

/** Nome da tarefa: sem espaços nas pontas, de 1 a 200 caracteres. */
export function validarNomeDaTarefa(nome: string): string {
  const valor = nome.trim();
  if (!valor) throw new Error("Informe o nome da tarefa.");
  if (valor.length > LIMITE_NOME_DA_TAREFA) throw new Error(`O nome da tarefa aceita até ${LIMITE_NOME_DA_TAREFA} caracteres.`);
  return valor;
}

export function statusIntermediario(valor: string | undefined | null): StatusTarefa {
  if (!valor) return StatusTarefa.A_INICIAR;
  const status = STATUS_INTERMEDIARIOS_DO_INTERNO.find((item) => item === valor);
  if (!status) throw new Error("Escolha um status válido para a tarefa.");
  return status;
}

export type ProjetoDoInterno = { id: string; nome: string; clienteNome: string };

/** Projetos ativos atribuídos ao interno (a RLS já limita), para o seletor do "Nova tarefa". */
export async function listarProjetosParaCriar(ctx: ContextoUsuario): Promise<ProjetoDoInterno[]> {
  exigirInterno(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const projetos = await tx.projeto.findMany({
      where: { ativo: true, cliente: { ativo: true }, status: { notIn: ["CONCLUIDO", "CANCELADO"] } },
      select: { id: true, nome: true, cliente: { select: { razaoSocial: true } } },
      orderBy: [{ cliente: { razaoSocial: "asc" } }, { nome: "asc" }],
    });
    return projetos.map((projeto) => ({ id: projeto.id, nome: projeto.nome, clienteNome: projeto.cliente.razaoSocial }));
  });
}

export type OpcoesDeResponsavel = {
  usuarios: { id: string; nome: string; externo: boolean }[];
  pessoas: { id: string; nome: string }[];
};

/**
 * Quem pode ser responsável por um item do projeto: colegas internos do projeto, externos que já trabalham nele (a função
 * do banco devolve só id, nome e se é externo) e as pessoas envolvidas do cliente. Sem acesso ao projeto, a lista vem vazia.
 */
export async function listarResponsaveisDoProjeto(ctx: ContextoUsuario, projetoId: string): Promise<OpcoesDeResponsavel> {
  exigirInterno(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT interno_atribuido_ao_projeto(${projetoId}) AS ok`;
    if (!ok) return { usuarios: [], pessoas: [] };
    const [usuarios, pessoas] = await Promise.all([
      tx.$queryRaw<{ usuario_id: string; nome: string; externo: boolean }[]>`SELECT usuario_id, nome, externo FROM listar_responsaveis_do_projeto(${projetoId})`,
      tx.pessoaEnvolvida.findMany({
        where: { ativo: true, cliente: { projetos: { some: { id: projetoId } } } },
        select: { id: true, nome: true },
        orderBy: { nome: "asc" },
      }),
    ]);
    return { usuarios: usuarios.map((u) => ({ id: u.usuario_id, nome: u.nome, externo: u.externo })), pessoas };
  });
}

/** Mesma ideia da lista, para o item: o responsável escolhido precisa ser do projeto (o banco confere de novo). */
export async function exigirResponsavelDoProjeto(
  tx: Prisma.TransactionClient,
  projetoId: string,
  usuarioId: string | null,
  pessoaId: string | null,
): Promise<void> {
  if (usuarioId && pessoaId) throw new Error("Informe apenas um tipo de responsável.");
  const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT responsavel_valido_no_projeto(${projetoId}, ${usuarioId}, ${pessoaId}) AS ok`;
  if (!ok) throw new Error("O responsável precisa ser alguém deste projeto.");
}

/** A conta que deve ser avisada quando a pessoa envolvida tem acesso (o interno não lê `usuarios`, por isso a consulta é do servidor). */
export async function contaDaPessoaComAcesso(pessoaId: string): Promise<string | null> {
  const pessoa = await prisma.pessoaEnvolvida.findUnique({ where: { id: pessoaId }, select: { temAcesso: true, usuario: { select: { id: true, ativo: true } } } });
  return pessoa?.temAcesso && pessoa.usuario?.ativo ? pessoa.usuario.id : null;
}

export type DadosTarefaDoInterno = {
  projetoId: string;
  nome: string;
  descricao?: string | null;
  prazo: Date;
  status?: string | null;
  horaVisitaMinutos?: number | null;
  responsavelId?: string | null;
  responsavelUsuarioId?: string | null;
};

/** Cria a tarefa (simples) no projeto do interno, dá acesso ao responsável, registra o histórico e avisa quem recebeu. */
export async function criarTarefaDoInterno(ctx: ContextoUsuario, dados: DadosTarefaDoInterno) {
  exigirInterno(ctx);
  if (!dados.prazo || Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido.");
  const nome = validarNomeDaTarefa(dados.nome);
  const status = statusIntermediario(dados.status);
  const horaVisitaMinutos = dados.horaVisitaMinutos;
  validarHoraParaStatusDaVisita(horaVisitaMinutos, status);
  const responsavelUsuarioId = dados.responsavelUsuarioId || null;
  const responsavelId = dados.responsavelId || null;

  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT interno_atribuido_ao_projeto(${dados.projetoId}) AS ok`;
    if (!ok) throw new Error("Projeto não encontrado ou sem acesso.");
    await exigirResponsavelDoProjeto(tx, dados.projetoId, responsavelUsuarioId, responsavelId);
    const tarefa = await tx.tarefa.create({
      data: {
        projetoId: dados.projetoId,
        nome,
        descricao: dados.descricao?.trim() || null,
        prazo: dados.prazo,
        // Guarda a âncora do prazo, como na criação da administração.
        prazoOriginal: dados.prazo,
        status,
        responsavelId,
        responsavelUsuarioId,
        criadoPorId: ctx.usuarioId,
      },
    });
    const contas = await tx.$queryRaw<{ usuario_id: string }[]>`SELECT usuario_id FROM sincronizar_atribuicoes_da_tarefa(${tarefa.id})`;
    await tx.$executeRaw`SELECT registrar_historico_item('TAREFA', ${tarefa.id}, 'CRIADO', NULL, ${nome}, NULL)`;
    if (horaVisitaMinutos == null) return { tarefa, contas };
    await tx.$executeRaw`SELECT definir_hora_visita_pelo_interno(${tarefa.id}, ${horaVisitaMinutos}::integer)`;
    const atualizada = await tx.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } });
    return { tarefa: atualizada, contas };
  }).catch((erro) => { throw mensagemDaRegra(erro); });
  // O aviso sai depois da transação, para não atrasar nem desfazer a gravação.
  for (const usuarioId of new Set(resultado.contas.map((conta) => conta.usuario_id))) {
    if (usuarioId !== ctx.usuarioId) void dispararNotificacaoAtribuicaoRecebida(usuarioId, "TAREFA", resultado.tarefa.id);
  }
  return resultado.tarefa;
}

export type DadosDuplicacao = {
  nome: string;
  prazo: Date;
  responsavelId?: string | null;
  responsavelUsuarioId?: string | null;
};

/**
 * Duplica a tarefa (e as subtarefas não canceladas) pela função do banco, que copia só o que a administração configurou e
 * nunca recorrência, datas das subtarefas, responsáveis das subtarefas nem envios. A tarefa nova nasce "A iniciar".
 */
export async function duplicarTarefaDoInterno(ctx: ContextoUsuario, tarefaId: string, dados: DadosDuplicacao) {
  exigirInterno(ctx);
  if (!dados.prazo || Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido.");
  const nome = validarNomeDaTarefa(dados.nome);
  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const [{ id }] = await tx.$queryRaw<{ id: string }[]>`
      SELECT duplicar_tarefa_pelo_interno(${tarefaId}, ${nome}, ${dados.prazo}::timestamp, ${dados.responsavelUsuarioId || null}, ${dados.responsavelId || null}) AS id`;
    const tarefa = await tx.tarefa.findUniqueOrThrow({ where: { id }, select: { id: true, projetoId: true, nome: true } });
    const contas = await tx.$queryRaw<{ usuario_id: string }[]>`SELECT usuario_id FROM sincronizar_atribuicoes_da_tarefa(${id})`;
    return { tarefa, contas: contas.map((conta) => conta.usuario_id) };
  });
  for (const usuarioId of new Set(resultado.contas)) {
    if (usuarioId !== ctx.usuarioId) void dispararNotificacaoAtribuicaoRecebida(usuarioId, "TAREFA", resultado.tarefa.id);
  }
  return resultado.tarefa;
}

export type TarefaParaSubtarefa = { id: string; nome: string; prazo: Date | null; projetoNome: string; clienteNome: string };

/** Tarefas abertas dos projetos atribuídos ao interno, para escolher onde criar a subtarefa pelo "Novo". */
export async function listarTarefasParaSubtarefa(ctx: ContextoUsuario): Promise<TarefaParaSubtarefa[]> {
  exigirInterno(ctx);
  const projetos = await listarProjetosParaCriar(ctx);
  if (projetos.length === 0) return [];
  return comContextoDeUsuario(ctx, async (tx) => {
    const tarefas = await tx.tarefa.findMany({
      where: { ativo: true, projetoId: { in: projetos.map((projeto) => projeto.id) }, status: { notIn: [StatusTarefa.CONCLUIDO, StatusTarefa.CANCELADO] } },
      select: { id: true, nome: true, prazo: true, projeto: { select: { nome: true, cliente: { select: { razaoSocial: true } } } } },
      orderBy: [{ projeto: { nome: "asc" } }, { prazo: { sort: "asc", nulls: "last" } }, { nome: "asc" }],
    });
    return tarefas.map((tarefa) => ({ id: tarefa.id, nome: tarefa.nome, prazo: tarefa.prazo, projetoNome: tarefa.projeto.nome, clienteNome: tarefa.projeto.cliente.razaoSocial }));
  });
}

/** O que o formulário de edição manda: tudo o que o interno pode mudar na tarefa (status tem ação própria). */
export type DadosEdicaoDaTarefa = {
  nome: string;
  descricao?: string | null;
  prazo: Date;
  horaVisitaMinutos?: number | null;
  responsavelId?: string | null;
  responsavelUsuarioId?: string | null;
};

/**
 * O banco devolve a regra violada como exceção (`RAISE EXCEPTION`); o Prisma a embrulha numa mensagem longa. Aqui sobra só o texto
 * da regra, que é o que o colaborador precisa ler. Erro que não vem de uma regra do banco segue como estava.
 */
export function mensagemDaRegra(erro: unknown): Error {
  const texto = erro instanceof Error ? erro.message : String(erro);
  const regra = /ERROR:\s*([^\n`]+)/.exec(texto)?.[1]?.trim();
  return new Error(regra ?? texto);
}

async function avisarNovosResponsaveis(ctx: ContextoUsuario, tipo: "TAREFA" | "SUBTAREFA", itemId: string, contas: { usuario_id: string }[]) {
  for (const usuarioId of new Set(contas.map((conta) => conta.usuario_id))) {
    if (usuarioId !== ctx.usuarioId) void dispararNotificacaoAtribuicaoRecebida(usuarioId, tipo, itemId);
  }
}

/** Edita nome, descrição, prazo, responsável e, em visita avulsa, horário. As regras e o histórico estão no banco. */
export async function editarTarefaDoInterno(ctx: ContextoUsuario, tarefaId: string, dados: DadosEdicaoDaTarefa) {
  exigirInterno(ctx);
  if (!dados.prazo || Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido.");
  const horaVisitaMinutos = dados.horaVisitaMinutos;
  validarHoraVisita(horaVisitaMinutos);
  const nome = validarNomeDaTarefa(dados.nome);
  const contas = await comContextoDeUsuario(ctx, async (tx) => {
    const responsaveis = await tx.$queryRaw<{ usuario_id: string }[]>`
      SELECT usuario_id FROM editar_tarefa_pelo_interno(${tarefaId}, ${nome}, ${dados.descricao?.trim() || null}, ${dados.prazo}::timestamp, ${dados.responsavelUsuarioId || null}, ${dados.responsavelId || null})`;
    if (horaVisitaMinutos !== undefined) {
      await tx.$executeRaw`SELECT definir_hora_visita_pelo_interno(${tarefaId}, ${horaVisitaMinutos}::integer)`;
    }
    return responsaveis;
  }).catch((erro) => { throw mensagemDaRegra(erro); });
  await avisarNovosResponsaveis(ctx, "TAREFA", tarefaId, contas);
}

/** Troca o status entre os sete intermediários. Concluir e cancelar têm fluxo próprio. */
export async function alterarStatusDoInterno(ctx: ContextoUsuario, tarefaId: string, status: string) {
  exigirInterno(ctx);
  if (!status) throw new Error("Escolha um status válido para a tarefa.");
  const valido = statusIntermediario(status);
  await comContextoDeUsuario(ctx, (tx) => tx.$executeRaw`SELECT alterar_status_da_tarefa_pelo_interno(${tarefaId}, ${valido})`)
    .catch((erro) => { throw mensagemDaRegra(erro); });
}

export type DadosEdicaoDaSubtarefa = {
  titulo: string;
  descricao?: string | null;
  prazo?: Date | null;
  atribuidoAId?: string | null;
  atribuidoAUsuarioId?: string | null;
};

/** Edita título, descrição, prazo e responsável de uma subtarefa em andamento. */
export async function editarSubtarefaDoInterno(ctx: ContextoUsuario, subtarefaId: string, dados: DadosEdicaoDaSubtarefa) {
  exigirInterno(ctx);
  if (dados.prazo && Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido para a subtarefa.");
  const titulo = dados.titulo.trim();
  if (!titulo) throw new Error("Informe o título da subtarefa.");
  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const contas = await tx.$queryRaw<{ usuario_id: string }[]>`
      SELECT usuario_id FROM editar_subtarefa_pelo_interno(${subtarefaId}, ${titulo}, ${dados.descricao?.trim() || null}, ${dados.prazo ?? null}::timestamp, ${dados.atribuidoAUsuarioId || null}, ${dados.atribuidoAId || null})`;
    const subtarefa = await tx.subtarefa.findUniqueOrThrow({ where: { id: subtarefaId }, select: { tarefaId: true } });
    return { contas, tarefaId: subtarefa.tarefaId };
  }).catch((erro) => { throw mensagemDaRegra(erro); });
  await avisarNovosResponsaveis(ctx, "SUBTAREFA", subtarefaId, resultado.contas);
  return { tarefaId: resultado.tarefaId };
}

export type EventoDoHistorico = {
  id: string;
  evento: string;
  autorNome: string;
  antes: string | null;
  depois: string | null;
  motivo: string | null;
  criadoEm: Date;
  /** Título da subtarefa, quando o evento é de uma subtarefa da tarefa. */
  subtarefaTitulo: string | null;
};

/** Histórico da tarefa e das subtarefas dela, do mais novo para o mais antigo. A RLS decide quem lê (administração e interno do projeto). */
export async function listarHistoricoDaTarefa(ctx: ContextoUsuario, tarefaId: string): Promise<EventoDoHistorico[]> {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO") return [];
  return comContextoDeUsuario(ctx, async (tx) => {
    const subtarefas = await tx.subtarefa.findMany({ where: { tarefaId }, select: { id: true, titulo: true } });
    return lerHistoricoDaTarefa(tx, tarefaId, subtarefas);
  });
}

/** Leitura de `listarHistoricoDaTarefa` numa transação já aberta, com as subtarefas da tarefa já lidas por quem chama. */
export async function lerHistoricoDaTarefa(
  tx: Prisma.TransactionClient, tarefaId: string, subtarefas: { id: string; titulo: string }[],
): Promise<EventoDoHistorico[]> {
  const eventos = await tx.historicoItem.findMany({
    where: { OR: [{ tarefaId }, { subtarefaId: { in: subtarefas.map((subtarefa) => subtarefa.id) } }] },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: { id: true, evento: true, autorNome: true, antes: true, depois: true, motivo: true, criadoEm: true, subtarefaId: true },
    take: 100,
  });
  const titulos = new Map(subtarefas.map((subtarefa) => [subtarefa.id, subtarefa.titulo]));
  return eventos.map(({ subtarefaId, ...evento }) => ({ ...evento, subtarefaTitulo: subtarefaId ? titulos.get(subtarefaId) ?? null : null }));
}

/** Histórico do projeto (status, datas, nome, descrição, proposta e desativação), do mais novo para o mais antigo. A RLS decide quem lê. */
export async function listarHistoricoDoProjeto(ctx: ContextoUsuario, projetoId: string): Promise<EventoDoHistorico[]> {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_INTERNO") return [];
  return comContextoDeUsuario(ctx, (tx) => lerHistoricoDoProjeto(tx, projetoId));
}

/** Leitura de `listarHistoricoDoProjeto` numa transação já aberta. */
export async function lerHistoricoDoProjeto(tx: Prisma.TransactionClient, projetoId: string): Promise<EventoDoHistorico[]> {
  const eventos = await tx.historicoItem.findMany({
    where: { projetoId },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: { id: true, evento: true, autorNome: true, antes: true, depois: true, motivo: true, criadoEm: true },
    take: 100,
  });
  return eventos.map((evento) => ({ ...evento, subtarefaTitulo: null }));
}

/** Limite do motivo do cancelamento; o banco confere o mesmo intervalo. */
export const MOTIVO_DO_CANCELAMENTO = { minimo: 5, maximo: 1000 } as const;

/**
 * Cancela a tarefa (e as subtarefas em andamento dela) ou a subtarefa, com motivo obrigatório, pela função do banco, que confere
 * as regras (item aberto, sem pedido de conclusão pendente, tarefa recorrente só da administração) e grava o histórico.
 * Depois avisa a administração e quem respondia pelos itens cancelados (menos o autor), com o motivo no aviso.
 */
export async function cancelarItemDoInterno(ctx: ContextoUsuario, tipo: "TAREFA" | "SUBTAREFA", itemId: string, motivo: string) {
  exigirInterno(ctx);
  const resultado = await comContextoDeUsuario(ctx, async (tx) => {
    const contas = await tx.$queryRaw<{ usuario_id: string }[]>`SELECT usuario_id FROM cancelar_item_pelo_interno(${tipo}, ${itemId}, ${motivo})`;
    if (tipo === "TAREFA") {
      const tarefa = await tx.tarefa.findUniqueOrThrow({ where: { id: itemId }, select: { id: true, nome: true } });
      return { contas, tarefaId: tarefa.id, titulo: tarefa.nome, subtarefa: false };
    }
    const subtarefa = await tx.subtarefa.findUniqueOrThrow({ where: { id: itemId }, select: { titulo: true, tarefaId: true } });
    return { contas, tarefaId: subtarefa.tarefaId, titulo: subtarefa.titulo, subtarefa: true };
  }).catch((erro) => { throw mensagemDaRegra(erro); });

  const autor = await prisma.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { nome: true } });
  const administradores = await listarAdministradoresAtivos();
  const destinatarios = [...new Set([...administradores, ...resultado.contas.map((conta) => conta.usuario_id)])].filter((id) => id !== ctx.usuarioId);
  const objeto = resultado.subtarefa ? "a subtarefa" : "a tarefa";
  const resumo = motivo.trim().length > 300 ? `${motivo.trim().slice(0, 297)}...` : motivo.trim();
  void dispararEventoNotificacao("TAREFA_CANCELADA", {
    titulo: `${resultado.subtarefa ? "Subtarefa" : "Tarefa"} cancelada: ${resultado.titulo}`,
    mensagem: `${autor?.nome ?? "Um colaborador interno"} cancelou ${objeto} ${resultado.titulo}. Motivo: ${resumo}`,
    url: resultado.subtarefa ? `/tarefas/${resultado.tarefaId}?subtarefa=${itemId}` : `/tarefas/${resultado.tarefaId}`,
    entidadeId: itemId,
    alvo: { tipo: resultado.subtarefa ? "SUBTAREFA" : "TAREFA", id: itemId },
    usuarioIds: destinatarios,
  });
  return { tarefaId: resultado.tarefaId };
}
