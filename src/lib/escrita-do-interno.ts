/**
 * Escrita do colaborador interno em tarefas (Fase 3b, análise em docs/analises/fase3b-escrita-do-colaborador-interno.md).
 * Tudo roda com o contexto dele: o RLS e os gatilhos do banco são a barreira, e as checagens daqui só dão mensagens claras.
 * O interno só atua nos projetos em que tem atribuição, só cria tarefa simples (sem recorrência nem comprovante exigido,
 * que são da administração) e só escolhe responsável entre as pessoas do projeto (função `responsavel_valido_no_projeto`).
 */
import { StatusTarefa, type Prisma } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { prisma } from "@/lib/prisma";
import { dispararNotificacaoAtribuicaoRecebida } from "@/lib/notificacoes";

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
  responsavelId?: string | null;
  responsavelUsuarioId?: string | null;
};

/** Cria a tarefa (simples) no projeto do interno, dá acesso ao responsável, registra o histórico e avisa quem recebeu. */
export async function criarTarefaDoInterno(ctx: ContextoUsuario, dados: DadosTarefaDoInterno) {
  exigirInterno(ctx);
  if (!dados.prazo || Number.isNaN(dados.prazo.getTime())) throw new Error("Informe um prazo válido.");
  const nome = validarNomeDaTarefa(dados.nome);
  const status = statusIntermediario(dados.status);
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
    return { tarefa, contas: contas.map((conta) => conta.usuario_id) };
  });
  // O aviso sai depois da transação, para não atrasar nem desfazer a gravação.
  for (const usuarioId of new Set(resultado.contas)) {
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
