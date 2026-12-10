import type { Prisma } from "@prisma/client";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { unidadeParaProjeto } from "@/lib/unidades-cliente";

const camposComprovante = {
  comprovanteExigido: true,
  comprovanteQuantidade: true,
  comprovanteInstrucoes: true,
  comprovanteExemploChave: true,
} as const;

const camposOrigem = {
  clienteId: true,
  nome: true,
  descricao: true,
  tarefas: {
    where: { ativo: true },
    orderBy: { numeroLocal: "asc" },
    select: {
      nome: true,
      descricao: true,
      diasAntecedencia: true,
      colaboradorPodeCriarSubtarefas: true,
      ...camposComprovante,
      subtarefas: {
        where: { ativo: true },
        orderBy: { numeroLocal: "asc" },
        select: { titulo: true, descricao: true, etiquetas: true, ...camposComprovante },
      },
    },
  },
} satisfies Prisma.ProjetoSelect;

type Origem = Prisma.ProjetoGetPayload<{ select: typeof camposOrigem }>;

export function nomeDoProjetoDuplicado(nomeOriginal: string) {
  return `Cópia de ${nomeOriginal}`;
}

export function prepararCopiaDoProjeto(origem: Origem, usuarioId: string) {
  return {
    projeto: {
      clienteId: origem.clienteId,
      nome: nomeDoProjetoDuplicado(origem.nome),
      descricao: origem.descricao,
    },
    tarefas: origem.tarefas.map((tarefa) => ({
      dados: {
        nome: tarefa.nome,
        descricao: tarefa.descricao,
        diasAntecedencia: tarefa.diasAntecedencia,
        colaboradorPodeCriarSubtarefas: tarefa.colaboradorPodeCriarSubtarefas,
        comprovanteExigido: tarefa.comprovanteExigido,
        comprovanteQuantidade: tarefa.comprovanteQuantidade,
        comprovanteInstrucoes: tarefa.comprovanteInstrucoes,
        comprovanteExemploChave: tarefa.comprovanteExemploChave,
        criadoPorId: usuarioId,
      },
      subtarefas: tarefa.subtarefas.map((subtarefa) => ({
        titulo: subtarefa.titulo,
        descricao: subtarefa.descricao,
        etiquetas: subtarefa.etiquetas,
        comprovanteExigido: subtarefa.comprovanteExigido,
        comprovanteQuantidade: subtarefa.comprovanteQuantidade,
        comprovanteInstrucoes: subtarefa.comprovanteInstrucoes,
        comprovanteExemploChave: subtarefa.comprovanteExemploChave,
        criadoPorId: usuarioId,
      })),
    })),
  };
}

export class ProjetoIndisponivelParaDuplicacao extends Error {
  constructor() {
    super("Projeto ativo não encontrado neste cliente.");
  }
}

export async function duplicarProjeto(ctx: ContextoUsuario, projetoId: string, clienteId: string, unidadeId?: string | null) {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  if (typeof projetoId !== "string" || !projetoId.trim() || typeof clienteId !== "string" || !clienteId.trim()) {
    throw new ProjetoIndisponivelParaDuplicacao();
  }

  return comContextoDeUsuario(ctx, async (tx) => {
    const origem = await tx.projeto.findFirst({
      where: { id: projetoId, clienteId, ativo: true, cliente: { ativo: true } },
      select: { ...camposOrigem, unidadeId: true },
    });
    if (!origem) throw new ProjetoIndisponivelParaDuplicacao();

    const destino = await unidadeParaProjeto(tx, origem.clienteId, unidadeId === undefined ? origem.unidadeId : unidadeId);
    const copia = prepararCopiaDoProjeto(origem, ctx.usuarioId);
    // O gatilho de criação lê este sinal (local à transação) e grava DUPLICADO, com o nome do original, em vez de CRIADO.
    await tx.$executeRaw`SELECT set_config('app.projeto_duplicado_de', ${projetoId}, true)`;
    const projeto = await tx.projeto.create({
      data: { ...copia.projeto, unidadeId: destino },
      select: { id: true, clienteId: true },
    });
    await tx.$executeRaw`SELECT set_config('app.projeto_duplicado_de', '', true)`;

    // Os valores padrão definem os status iniciais. O banco atribui a numeração e o nome do autor.
    for (const tarefa of copia.tarefas) {
      const { id: tarefaId } = await tx.tarefa.create({
        data: { ...tarefa.dados, projetoId: projeto.id },
        select: { id: true },
      });
      if (tarefa.subtarefas.length > 0) {
        await tx.subtarefa.createMany({
          data: tarefa.subtarefas.map((subtarefa) => ({ ...subtarefa, tarefaId })),
        });
      }
    }

    return projeto;
  });
}
