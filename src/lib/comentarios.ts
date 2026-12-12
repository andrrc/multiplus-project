/**
 * Biblioteca de domínio `comentarios`. Reúne funções reutilizáveis desta área; os comentários junto às funções explicam validações, decisões e efeitos específicos de cada operação.
 */
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { prisma } from "@/lib/prisma";
import { armazenarImagemComentario, removerImagemComentario } from "@/lib/storage";
import { Perfil, type Prisma } from "@prisma/client";
import { validarUrlHttp } from "@/lib/validacao-url";
import { buscarProjetoAtivoDaTarefa, listarClientesAtivosDoProjeto } from "@/lib/notificacoes";

export type AlvoComentario =
  | { projetoId: string; tarefaId?: never; subtarefaId?: never }
  | { tarefaId: string; projetoId?: never; subtarefaId?: never }
  | { subtarefaId: string; projetoId?: never; tarefaId?: never };

export type UsuarioMencionavel = { id: string; nome: string; perfil: Perfil };

async function obterEscopoDoAlvo(ctx: ContextoUsuario, alvo: AlvoComentario) {
  // A consulta respeita o contexto RLS e retorna apenas o projeto/cliente ao qual o comentário se vincula.
  return comContextoDeUsuario(ctx, async (tx) => {
    if ("projetoId" in alvo) {
      const projeto = await tx.projeto.findFirst({
        where: { id: alvo.projetoId, ativo: true },
        select: { id: true, clienteId: true, cliente: { select: { ativo: true } }, tarefas: { where: { ativo: true }, select: { id: true } } },
      });
      return projeto ? { projetoId: projeto.id, clienteId: projeto.clienteId, clienteAtivo: projeto.cliente.ativo, tarefaIds: projeto.tarefas.map((t) => t.id) } : null;
    }
    if ("tarefaId" in alvo) {
      const tarefa = await tx.tarefa.findFirst({
        where: { id: alvo.tarefaId, ativo: true, projeto: { ativo: true } },
        select: { id: true, projeto: { select: { id: true, clienteId: true, cliente: { select: { ativo: true } } } } },
      });
      return tarefa ? { projetoId: tarefa.projeto.id, clienteId: tarefa.projeto.clienteId, clienteAtivo: tarefa.projeto.cliente.ativo, tarefaIds: [tarefa.id] } : null;
    }
    const subtarefa = await tx.subtarefa.findFirst({
      where: { id: alvo.subtarefaId, ativo: true, tarefa: { ativo: true, projeto: { ativo: true } } },
      select: { tarefa: { select: { id: true, projeto: { select: { id: true, clienteId: true, cliente: { select: { ativo: true } } } } } } },
    });
    return subtarefa ? { projetoId: subtarefa.tarefa.projeto.id, clienteId: subtarefa.tarefa.projeto.clienteId, clienteAtivo: subtarefa.tarefa.projeto.cliente.ativo, tarefaIds: [subtarefa.tarefa.id] } : null;
  });
}

/** Retorna apenas usuários ativos que também têm acesso ao registro comentado. */
export async function listarUsuariosMencionaveis(ctx: ContextoUsuario, alvo: AlvoComentario): Promise<UsuarioMencionavel[]> {
  // Primeiro resolve o alvo e seus vínculos ativos para montar a mesma fronteira de acesso do registro.
  const escopo = await obterEscopoDoAlvo(ctx, alvo);
  if (!escopo) return [];
  // A consulta usa a role de serviço para listar nomes, mas restringe cada perfil ao vínculo do alvo.
  const usuarios = await prisma.usuario.findMany({
    where: {
      ativo: true,
      OR: [
        { perfil: Perfil.ADMIN },
        ...(escopo.clienteAtivo ? [
          { perfil: Perfil.ADMIN_INTERNO, atribuicoes: { some: { entidadeTipo: "PROJETO" as const, entidadeId: escopo.projetoId } } },
          // O colaborador externo não lê comentários (a conversa dele são as mensagens do item), então não é mencionável.
          // O cliente também não (Fase 5.3b, decisão 8a): ele só lê, no portal, o comentário marcado "Visível ao cliente".
        ] : []),
      ],
    },
    select: { id: true, nome: true, perfil: true },
    orderBy: { nome: "asc" },
  });
  // O autor não aparece como destinatário possível de uma menção a si mesmo.
  return usuarios.filter((usuario) => usuario.id !== ctx.usuarioId);
}

export async function listarComentarios(ctx: ContextoUsuario, alvo: AlvoComentario) {
  return (await carregarComentarios(ctx, alvo)).comentarios;
}

/**
 * Os `limite` comentários mais novos do alvo (do mais novo para o mais antigo) e o total que a RLS deixa ler, para a linha do
 * tempo: ela mostra no máximo `limite` itens, então os comentários mais antigos que esses nunca chegam à tela.
 */
export async function listarComentariosRecentes(ctx: ContextoUsuario, alvo: AlvoComentario, limite: number) {
  return carregarComentarios(ctx, alvo, limite);
}

export type ComentarioListado = Awaited<ReturnType<typeof listarComentarios>>[number];

/** Comentários de várias subtarefas numa só leitura, agrupados por subtarefa (cada lista em ordem de criação). */
export async function listarComentariosDasSubtarefas(ctx: ContextoUsuario, subtarefaIds: string[]): Promise<Map<string, ComentarioListado[]>> {
  const porSubtarefa = new Map<string, ComentarioListado[]>(subtarefaIds.map((id) => [id, []]));
  if (!subtarefaIds.length) return porSubtarefa;
  for (const comentario of (await carregarComentarios(ctx, { subtarefaId: { in: subtarefaIds } })).comentarios) {
    if (comentario.subtarefaId) porSubtarefa.get(comentario.subtarefaId)?.push(comentario);
  }
  return porSubtarefa;
}

/**
 * Comentários e mencionáveis das subtarefas de uma mesma tarefa, para a página que as lista. Os mencionáveis dependem só
 * do projeto da subtarefa, então são iguais para todas as subtarefas ativas da tarefa e são calculados uma vez.
 */
export async function carregarComentariosDasSubtarefas(ctx: ContextoUsuario, subtarefaIds: string[]) {
  const [porSubtarefa, usuariosMencionaveis] = await Promise.all([
    listarComentariosDasSubtarefas(ctx, subtarefaIds),
    subtarefaIds.length ? listarUsuariosMencionaveis(ctx, { subtarefaId: subtarefaIds[0] }) : Promise.resolve([]),
  ]);
  return { porSubtarefa, usuariosMencionaveis };
}

/** Sem `limite`, lê todos em ordem de criação; com ele, só os `limite` mais novos, e conta o total no banco. */
async function carregarComentarios(ctx: ContextoUsuario, where: Prisma.ComentarioWhereInput, limite?: number) {
  // A RLS decide quais comentários do alvo o usuário atual pode consultar. O nome do autor vem de uma função do banco,
  // porque quem não é administrador só lê a própria linha de usuários e a relação voltaria nula.
  const { comentarios, total, nomesDosAutores } = await comContextoDeUsuario(ctx, async (tx) => {
    const lidos = limite === undefined
      ? await tx.comentario.findMany({ where, orderBy: { criadoEm: "asc" } })
      : await tx.comentario.findMany({ where, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: limite });
    // Se a página não encheu, as linhas lidas já são todas.
    const total = limite === undefined || lidos.length < limite ? lidos.length : await tx.comentario.count({ where });
    const autores = lidos.length
      ? await tx.$queryRaw<{ comentario_id: string; nome: string }[]>`SELECT comentario_id, nome FROM nomes_dos_autores_de_comentarios(${lidos.map((c) => c.id)}::text[])`
      : [];
    return { comentarios: lidos, total, nomesDosAutores: new Map(autores.map((a) => [a.comentario_id, a.nome])) };
  });
  // Busca nomes apenas para os ids citados e remove repetições antes da consulta.
  const usuarioIds = [...new Set(comentarios.flatMap((comentario) => comentario.mencoesUsuarioIds))];
  const usuarios = usuarioIds.length
    ? await prisma.usuario.findMany({ where: { id: { in: usuarioIds } }, select: { id: true, nome: true } })
    : [];
  const nomesPorId = new Map(usuarios.map((usuario) => [usuario.id, usuario.nome]));
  // Converte os ids salvos em nomes atuais e omite usuários que já não existem.
  return {
    comentarios: comentarios.map((comentario) => ({
      ...comentario,
      autor: { nome: nomesDosAutores.get(comentario.id) ?? "Colaborador" },
      nomesMencionados: comentario.mencoesUsuarioIds.map((id) => nomesPorId.get(id)).filter((nome): nome is string => Boolean(nome)),
    })),
    total,
  };
}

/**
 * Destinatários do aviso "Novo comentário": quem lê o registro (administração e interno do projeto, sem o autor) e,
 * só quando o comentário foi marcado "Visível ao cliente", os clientes ativos do projeto, com o link do portal
 * (Fase 5.3b, decisão 8a). Comentário de subtarefa nunca é marcado, então nunca avisa o cliente.
 */
export async function destinatariosDoAvisoDeComentario(
  ctx: ContextoUsuario,
  alvo: AlvoComentario,
  comentario: { visivelCliente: boolean },
): Promise<{ usuarioIds: string[]; urlCliente?: string }> {
  const comAcesso = (await listarUsuariosMencionaveis(ctx, alvo)).map(({ id }) => id);
  if (!comentario.visivelCliente) return { usuarioIds: comAcesso };
  const projetoId = "projetoId" in alvo && alvo.projetoId ? alvo.projetoId
    : "tarefaId" in alvo && alvo.tarefaId ? await buscarProjetoAtivoDaTarefa(alvo.tarefaId) : null;
  if (!projetoId) return { usuarioIds: comAcesso };
  const clientes = await listarClientesAtivosDoProjeto(projetoId);
  return { usuarioIds: [...comAcesso, ...clientes.filter((id) => id !== ctx.usuarioId)], urlCliente: `/portal/${projetoId}` };
}

/** Fase 5.3 — quem pode marcar "Visível ao cliente" e onde. O gatilho do banco repete a regra. */
export function podeMarcarVisivelAoCliente(perfil: Perfil, alvo: AlvoComentario) {
  return (perfil === Perfil.ADMIN || perfil === Perfil.ADMIN_INTERNO) && !("subtarefaId" in alvo && alvo.subtarefaId);
}

export async function criarComentario(ctx: ContextoUsuario, alvo: AlvoComentario, texto: string, link?: string | null, imagem?: File | null, mencoesUsuarioIds: string[] = [], visivelCliente = false) {
  // Remove espaços externos e exige conteúdo textual, mesmo quando há link ou imagem.
  const conteudo = texto.trim();
  if (!conteudo) throw new Error("Escreva um comentário antes de publicar.");
  if (visivelCliente && !podeMarcarVisivelAoCliente(ctx.perfil, alvo)) {
    throw new Error("Só a administração e a equipe interna marcam comentários de projeto ou tarefa como visíveis ao cliente.");
  }
  const url = link?.trim() || null;
  // Links são validados também no servidor antes de serem persistidos.
  const urlValidada = url ? validarUrlHttp(url) : null;
  // Uma mesma pessoa mencionada várias vezes gera apenas uma notificação.
  const mencoesUnicas = [...new Set(mencoesUsuarioIds)];
  if (mencoesUnicas.length) {
    // O cliente não pode forjar ids de usuários sem acesso ao projeto, tarefa ou subtarefa.
    const usuariosMencionaveis = await listarUsuariosMencionaveis(ctx, alvo);
    const porId = new Map(usuariosMencionaveis.map((usuario) => [usuario.id, usuario]));
    if (mencoesUnicas.some((id) => !porId.has(id))) throw new Error("Uma das pessoas mencionadas não tem acesso a este registro.");
    if (mencoesUnicas.some((id) => !conteudo.includes(`@${porId.get(id)!.nome}`))) throw new Error("Mantenha o nome da pessoa mencionada no comentário.");
  }
  let imagemChave: string | null = null;
  // O armazenamento externo ocorre antes da gravação e devolve uma chave, não uma URL pública.
  if (imagem && imagem.size > 0) imagemChave = (await armazenarImagemComentario(imagem)).chave;
  try {
    // O comentário e suas menções são gravados dentro da transação protegida por RLS.
    return await comContextoDeUsuario(ctx, (tx) => tx.comentario.create({
      data: { ...alvo, texto: conteudo, link: urlValidada, imagemChave, autorId: ctx.usuarioId, mencoesUsuarioIds: mencoesUnicas, visivelCliente },
    }));
  } catch (erro) {
    // Se a gravação falhar, remove a imagem órfã para manter banco e storage sincronizados.
    if (imagemChave) await removerImagemComentario(imagemChave).catch(() => undefined);
    throw erro;
  }
}

/** Fase 5.3 — a administração tira o comentário do portal sem apagá-lo. Devolve falso se já não estava marcado. */
export async function retirarComentarioDoPortal(ctx: ContextoUsuario, comentarioId: string) {
  if (ctx.perfil !== Perfil.ADMIN) throw new Error("Ação restrita ao Administrador.");
  const linhas = await comContextoDeUsuario(ctx, (tx) =>
    tx.$queryRaw<Array<{ retirado: boolean }>>`SELECT retirar_comentario_do_portal(${comentarioId}) AS retirado`);
  return linhas[0]?.retirado ?? false;
}
