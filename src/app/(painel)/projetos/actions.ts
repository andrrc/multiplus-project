"use server";
/**
 * Actions do módulo `src/app/(painel)/projetos`. Recebem dados enviados pela interface, obtêm o contexto autenticado, validam as entradas no servidor e encaminham operações às funções de domínio; a interface não é a barreira de autorização.
 */

import { revalidatePath } from "next/cache";
import { horaVisitaDoFormulario } from "@/lib/horario-visita";
import { revalidarTrabalhoDoInterno } from "../minhas-tarefas/revalidar-trabalho";
import { EventoNotificacao, Periodicidade, Prisma, StatusProjeto, StatusSubtarefa, StatusTarefa } from "@prisma/client";
import { redirect } from "next/navigation";
import { obterContexto } from "@/server/auth/contexto";
import {
  atualizarProjeto,
  atualizarStatusProjeto,
  atualizarStatusTarefa,
  atualizarSubtarefa,
  atualizarResponsavelSubtarefa,
  atualizarStatusSubtarefa,
  atualizarTarefa,
  buscarSolicitacaoConclusaoPendente,
  cancelarSolicitacaoConclusao,
  concluirTarefa,
  adicionarDocumentoOperacional,
  criarDocumentoProjeto,
  criarProjeto,
  criarSubtarefa,
  criarTarefa,
  desativarOuReativar,
  decidirSolicitacaoConclusao,
  duplicarTarefa,
  solicitarConclusao,
} from "@/lib/projetos-tarefas";
import { criarComentario, destinatariosDoAvisoDeComentario, retirarComentarioDoPortal } from "@/lib/comentarios";
import { dispararNotificacoesMencaoComentario, dispararEventoNotificacao, listarAdministradoresAtivos, listarClientesAtivosDoProjeto, listarInternosAtribuidosAoProjeto } from "@/lib/notificacoes";
import type { AlvoDoAviso } from "@/lib/avisos-contexto";
import { rotaDaSubtarefaNoAviso } from "@/lib/notificacoes-rotas";
import { lerExigenciaDoComprovante } from "@/lib/comprovantes-arquivos";
import { armazenarFotoExemplo } from "@/lib/storage";
import { montarNumeroProposta } from "@/lib/numero-proposta";
import { interpretarQuantidadeParcelas } from "@/lib/projeto-detalhe-regras";
import type { EtiquetaSelecionada } from "@/lib/etiqueta-colors";

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim();
}

/**
 * Campos de comprovante do formulário de tarefa e subtarefa (só a administração os envia). O campo oculto `comprovanteCampos`
 * marca que o formulário trouxe os campos: sem ele nada muda no item (um formulário antigo não apaga a exigência).
 */
function comprovanteDoFormulario(formData: FormData) {
  if (texto(formData, "comprovanteCampos") !== "1") return {};
  return lerExigenciaDoComprovante(formData.get("comprovanteExigido") === "on", texto(formData, "comprovanteQuantidade"), String(formData.get("comprovanteInstrucoes") ?? ""));
}

/** Só a administração pode anexar ou remover a foto. Sem comprovante ativo, os campos da foto são ignorados. */
async function fotoDeExemploDoFormulario(ctx: Awaited<ReturnType<typeof obterContexto>>, formData: FormData) {
  if (texto(formData, "comprovanteCampos") !== "1") return {};
  const foto = formData.get("comprovanteExemplo");
  const remover = texto(formData, "comprovanteExemploRemover") === "1";
  const enviada = foto instanceof File && foto.size > 0;
  if ((enviada || remover) && ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  if (formData.get("comprovanteExigido") !== "on") return {};
  if (remover) return { comprovanteExemploChave: null };
  if (enviada) return { comprovanteExemploChave: await armazenarFotoExemplo(foto) };
  return {};
}

function dataOpcional(valor: string): Date | null {
  return valor ? new Date(`${valor}T00:00:00.000Z`) : null;
}

function statusProjeto(valor: string): StatusProjeto | undefined {
  return Object.values(StatusProjeto).includes(valor as StatusProjeto) ? (valor as StatusProjeto) : undefined;
}

function statusTarefa(valor: string): StatusTarefa | undefined {
  return Object.values(StatusTarefa).includes(valor as StatusTarefa) ? (valor as StatusTarefa) : undefined;
}

function statusSubtarefa(valor: string): StatusSubtarefa | undefined {
  return Object.values(StatusSubtarefa).includes(valor as StatusSubtarefa) ? (valor as StatusSubtarefa) : undefined;
}

function periodicidade(valor: string): Periodicidade | null {
  return Object.values(Periodicidade).includes(valor as Periodicidade) ? (valor as Periodicidade) : null;
}

function responsavel(valor: string): { responsavelId: string | null; responsavelUsuarioId: string | null } {
  if (valor.startsWith("usuario:")) return { responsavelId: null, responsavelUsuarioId: valor.slice("usuario:".length) || null };
  return { responsavelId: valor || null, responsavelUsuarioId: null };
}

function responsavelSubtarefa(valor: string): { atribuidoAId: string | null; atribuidoAUsuarioId: string | null } {
  if (valor.startsWith("usuario:")) return { atribuidoAId: null, atribuidoAUsuarioId: valor.slice("usuario:".length) || null };
  return { atribuidoAId: valor || null, atribuidoAUsuarioId: null };
}

function lerNovasEtiquetas(formData: FormData): EtiquetaSelecionada[] {
  const valor = texto(formData, "novasEtiquetas");
  if (!valor) return [];
  try {
    const dados: unknown = JSON.parse(valor);
    if (!Array.isArray(dados) || dados.some((item) => !item || typeof item.nome !== "string" || typeof item.cor !== "string")) {
      throw new Error();
    }
    return dados as EtiquetaSelecionada[];
  } catch {
    throw new Error("Não foi possível ler as novas etiquetas. Tente novamente.");
  }
}

/** Aceita a saída do campo monetário (`1234.56`) e também vírgula em chamadas diretas. */
function valorContratado(valor: string): Prisma.Decimal {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(valor)) {
    throw new Error("Informe o valor contratado com até duas casas decimais.");
  }
  return new Prisma.Decimal(valor.replace(",", "."));
}

export async function criarProjetoAction(formData: FormData) {
  const ctx = await obterContexto();
  const projeto = await criarProjeto(ctx, {
    clienteId: texto(formData, "clienteId"),
    unidadeId: texto(formData, "unidadeId") || null,
    nome: texto(formData, "nome"),
    numeroProposta: montarNumeroProposta(texto(formData, "propostaNumero"), texto(formData, "propostaAno")),
    descricao: texto(formData, "descricao") || null,
    valorContratado: valorContratado(texto(formData, "valorContratado")),
    quantidadeParcelas: interpretarQuantidadeParcelas(texto(formData, "quantidadeParcelas")),
    dataInicio: dataOpcional(texto(formData, "dataInicio")),
    dataPrevistaConclusao: dataOpcional(texto(formData, "dataPrevistaConclusao")),
    status: statusProjeto(texto(formData, "status")),
  });
  revalidatePath("/projetos");
  revalidatePath(`/clientes/${projeto.clienteId}`);
  return projeto;
}

export async function criarProjetoERedirecionarAction(formData: FormData) {
  const projeto = await criarProjetoAction(formData);
  redirect(`/projetos/${projeto.id}`);
}

export async function atualizarProjetoAction(projetoId: string, formData: FormData) {
  const ctx = await obterContexto();
  const projeto = await atualizarProjeto(ctx, projetoId, {
    unidadeId: formData.has("unidadeId") ? texto(formData, "unidadeId") || null : undefined,
    nome: texto(formData, "nome"),
    numeroProposta: montarNumeroProposta(texto(formData, "propostaNumero"), texto(formData, "propostaAno")),
    descricao: texto(formData, "descricao") || null,
    valorContratado: valorContratado(texto(formData, "valorContratado")),
    quantidadeParcelas: interpretarQuantidadeParcelas(texto(formData, "quantidadeParcelas")),
    dataInicio: dataOpcional(texto(formData, "dataInicio")),
    dataPrevistaConclusao: dataOpcional(texto(formData, "dataPrevistaConclusao")),
    status: statusProjeto(texto(formData, "status")),
  });
  if (projeto.status === "CONCLUIDO") void dispararEventoNotificacao(EventoNotificacao.PROJETO_CONCLUIDO, {
    titulo: `Projeto concluído: ${projeto.nome}`,
    mensagem: `O projeto ${projeto.nome} foi marcado como concluído.`,
    url: `/projetos/${projeto.id}`,
    entidadeId: projeto.id,
    alvo: { tipo: "PROJETO", id: projeto.id },
    dedupeKey: `projeto-concluido:${projeto.id}:${projeto.atualizadoEm.toISOString()}`,
    usuarioIds: [...(await listarAdministradoresAtivos()).filter((usuarioId) => usuarioId !== ctx.usuarioId), ...await listarClientesAtivosDoProjeto(projeto.id)],
    urlCliente: `/portal/${projeto.id}`,
  });
  revalidatePath(`/projetos/${projetoId}`);
  revalidatePath("/projetos");
  revalidatePath(`/clientes/${projeto.clienteId}`);
  return projeto;
}

export async function alterarStatusProjetoAction(projetoId: string, formData: FormData) {
  const ctx = await obterContexto();
  const status = statusProjeto(texto(formData, "status"));
  if (!status) throw new Error("Status de projeto inválido.");
  const projeto = await atualizarStatusProjeto(ctx, projetoId, status);
  if (projeto.status === "CONCLUIDO") void dispararEventoNotificacao(EventoNotificacao.PROJETO_CONCLUIDO, {
    titulo: `Projeto concluído: ${projeto.nome}`,
    mensagem: `O projeto ${projeto.nome} foi marcado como concluído.`,
    url: `/projetos/${projeto.id}`,
    entidadeId: projeto.id,
    alvo: { tipo: "PROJETO", id: projeto.id },
    dedupeKey: `projeto-concluido:${projeto.id}:${projeto.atualizadoEm.toISOString()}`,
    usuarioIds: [...(await listarAdministradoresAtivos()).filter((usuarioId) => usuarioId !== ctx.usuarioId), ...await listarClientesAtivosDoProjeto(projeto.id)],
    urlCliente: `/portal/${projeto.id}`,
  });
  revalidatePath(`/projetos/${projetoId}`);
  revalidatePath("/projetos");
  revalidatePath(`/clientes/${projeto.clienteId}`);
}

export async function atualizarProjetoERedirecionarAction(projetoId: string, formData: FormData) {
  await atualizarProjetoAction(projetoId, formData);
  redirect(`/projetos/${projetoId}`);
}

export async function criarTarefaAction(formData: FormData) {
  const ctx = await obterContexto();
  const camposComprovante = comprovanteDoFormulario(formData);
  const fotoDeExemplo = await fotoDeExemploDoFormulario(ctx, formData);
  const dadosResponsavel = responsavel(texto(formData, "responsavelId"));
  const tarefa = await criarTarefa(ctx, {
    projetoId: texto(formData, "projetoId"),
    nome: texto(formData, "nome"),
    descricao: texto(formData, "descricao") || null,
    prazo: dataOpcional(texto(formData, "prazo")) ?? new Date(NaN),
      ...dadosResponsavel,
      periodicidade: periodicidade(texto(formData, "periodicidade")),
      diaSemana: texto(formData, "diaSemana") ? Number(texto(formData, "diaSemana")) : null,
    diasAntecedencia: texto(formData, "diasAntecedencia") ? Number(texto(formData, "diasAntecedencia")) : null,
    status: statusTarefa(texto(formData, "status")),
    horaVisitaMinutos: horaVisitaDoFormulario(formData.get("horaVisita")),
    ...camposComprovante,
    ...fotoDeExemplo,
  });
  revalidatePath(`/projetos/${tarefa.projetoId}`);
  revalidatePath("/subtarefas");
  revalidatePath("/minha-agenda");
  return tarefa;
}

export async function criarTarefaERedirecionarAction(formData: FormData) {
  const tarefa = await criarTarefaAction(formData);
  redirect(`/tarefas/${tarefa.id}`);
}

export async function atualizarTarefaAction(tarefaId: string, formData: FormData) {
  const ctx = await obterContexto();
  const camposComprovante = comprovanteDoFormulario(formData);
  const fotoDeExemplo = await fotoDeExemploDoFormulario(ctx, formData);
  const dadosResponsavel = responsavel(texto(formData, "responsavelId"));
  const statusSolicitado = statusTarefa(texto(formData, "status"));
  const pedidoPendente = statusSolicitado === StatusTarefa.CONCLUIDO
    ? await buscarSolicitacaoConclusaoPendente(ctx, "TAREFA", tarefaId)
    : null;
  const tarefa = await atualizarTarefa(ctx, tarefaId, {
    nome: texto(formData, "nome"),
    descricao: texto(formData, "descricao") || null,
    prazo: dataOpcional(texto(formData, "prazo")) ?? new Date(NaN),
      ...dadosResponsavel,
      periodicidade: periodicidade(texto(formData, "periodicidade")),
      diaSemana: texto(formData, "diaSemana") ? Number(texto(formData, "diaSemana")) : null,
    diasAntecedencia: texto(formData, "diasAntecedencia") ? Number(texto(formData, "diasAntecedencia")) : null,
    status: pedidoPendente ? undefined : statusSolicitado,
    horaVisitaMinutos: horaVisitaDoFormulario(formData.get("horaVisita")),
    ...camposComprovante,
    ...fotoDeExemplo,
  });
  if (pedidoPendente) {
    const decisao = await decidirSolicitacaoConclusao(ctx, pedidoPendente.id, true);
    await avisarResultadoConclusao(decisao, true);
    revalidatePath("/subtarefas");
    revalidatePath("/notificacoes");
  }
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath(`/projetos/${tarefa.projetoId}`);
  revalidatePath("/minha-agenda");
  return tarefa;
}

export async function alterarStatusTarefaAction(tarefaId: string, formData: FormData) {
  const ctx = await obterContexto();
  const status = statusTarefa(texto(formData, "status"));
  if (!status) throw new Error("Status de tarefa inválido.");
  let tarefa;
  let aprovouPedidoPendente = false;
  if (status === StatusTarefa.CONCLUIDO) {
    const pendente = await buscarSolicitacaoConclusaoPendente(ctx, "TAREFA", tarefaId);
    if (pendente) {
      const decisao = await decidirSolicitacaoConclusao(ctx, pendente.id, true);
      tarefa = { id: tarefaId, nome: decisao.titulo, projetoId: decisao.projetoId, status: StatusTarefa.CONCLUIDO, atualizadoEm: decisao.solicitacao.decididoEm ?? new Date() };
      aprovouPedidoPendente = true;
      await avisarResultadoConclusao(decisao, true);
    } else {
      tarefa = (await concluirTarefa(ctx, tarefaId)).tarefa;
    }
  } else {
    tarefa = await atualizarStatusTarefa(ctx, tarefaId, status);
  }
  if (tarefa.status === "CONCLUIDO" && !aprovouPedidoPendente) void dispararEventoNotificacao(EventoNotificacao.TAREFA_CONCLUIDA, {
    titulo: `Tarefa concluída: ${tarefa.nome}`,
    mensagem: `A tarefa ${tarefa.nome} foi marcada como concluída.`,
    url: `/tarefas/${tarefa.id}`,
    entidadeId: tarefa.id,
    alvo: { tipo: "TAREFA", id: tarefa.id },
    dedupeKey: `tarefa-concluida:${tarefa.id}:${tarefa.atualizadoEm.toISOString()}`,
    usuarioIds: [...(await listarAdministradoresAtivos()).filter((usuarioId) => usuarioId !== ctx.usuarioId), ...await listarClientesAtivosDoProjeto(tarefa.projetoId)],
    urlCliente: `/portal/${tarefa.projetoId}`,
  });
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath(`/projetos/${tarefa.projetoId}`);
  revalidatePath("/tarefas");
  revalidatePath("/subtarefas");
  revalidarTrabalhoDoInterno();
}

export async function atualizarTarefaERedirecionarAction(tarefaId: string, formData: FormData) {
  await atualizarTarefaAction(tarefaId, formData);
  redirect(`/tarefas/${tarefaId}`);
}

export async function criarSubtarefaAction(formData: FormData) {
  const ctx = await obterContexto();
  const camposComprovante = comprovanteDoFormulario(formData);
  const fotoDeExemplo = await fotoDeExemploDoFormulario(ctx, formData);
  const dadosResponsavel = responsavelSubtarefa(texto(formData, "responsavelId"));
  const subtarefa = await criarSubtarefa(ctx, {
    tarefaId: texto(formData, "tarefaId"),
    titulo: texto(formData, "titulo"),
    descricao: texto(formData, "descricao") || null,
    prazo: dataOpcional(texto(formData, "prazo")),
    status: statusSubtarefa(texto(formData, "status")),
    etiquetas: formData.getAll("etiquetaNome").map(String),
    novasEtiquetas: lerNovasEtiquetas(formData),
    ...dadosResponsavel,
    ...camposComprovante,
    ...fotoDeExemplo,
  });
  revalidatePath(`/tarefas/${subtarefa.tarefaId}`);
  revalidatePath(`/minhas-tarefas/${subtarefa.tarefaId}`);
  revalidatePath("/subtarefas");
  revalidarTrabalhoDoInterno();
  return subtarefa;
}

export async function criarSubtarefaFormAction(formData: FormData): Promise<void> {
  await criarSubtarefaAction(formData);
}

export async function criarSubtarefaERedirecionarAction(formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const subtarefa = await criarSubtarefaAction(formData);
  if (subtarefa) redirect(ctx.perfil === "ADMIN" ? `/tarefas/${subtarefa.tarefaId}?subtarefa=${subtarefa.id}` : `/minhas-tarefas/${subtarefa.tarefaId}`);
}

export async function criarComentarioAction(formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const nivel = texto(formData, "nivel");
  const id = texto(formData, "entidadeId");
  const alvo = nivel === "projeto" ? { projetoId: id } : nivel === "tarefa" ? { tarefaId: id } : { subtarefaId: id };
  const alvoDoAviso: AlvoDoAviso = nivel === "projeto" ? { tipo: "PROJETO", id } : nivel === "tarefa" ? { tipo: "TAREFA", id } : { tipo: "SUBTAREFA", id };
  const imagem = formData.get("imagem");
  const mencoesUsuarioIds = formData.getAll("mencaoUsuarioId").map(String);
  const visivelCliente = formData.get("visivelCliente") === "on";
  const comentario = await criarComentario(ctx, alvo, texto(formData, "texto"), texto(formData, "link"), imagem instanceof File ? imagem : null, mencoesUsuarioIds, visivelCliente);
  const rotaRegistro = nivel === "projeto"
    ? `${ctx.perfil === "ADMIN" ? "/projetos" : "/meus-projetos"}/${id}`
    : `${ctx.perfil === "ADMIN" ? "/tarefas" : "/minhas-tarefas"}/${nivel === "tarefa" ? id : texto(formData, "tarefaId")}`;
  // O cliente só recebe o aviso do comentário que pode ler no portal (Fase 5.3b, decisão 8a).
  const { usuarioIds: destinatariosDeAviso, urlCliente } = await destinatariosDoAvisoDeComentario(ctx, alvo, comentario);
  if (mencoesUsuarioIds.length) {
    void dispararNotificacoesMencaoComentario({ destinatarioIds: [ctx.usuarioId, ...mencoesUsuarioIds], autorId: ctx.usuarioId, comentario: comentario.texto, url: rotaRegistro, entidadeId: comentario.id, alvo: alvoDoAviso });
    void dispararEventoNotificacao(EventoNotificacao.NOVO_COMENTARIO, {
      titulo: "Novo comentário",
      mensagem: "Um novo comentário foi publicado em um registro que você acompanha.",
      url: rotaRegistro,
      entidadeId: comentario.id,
      alvo: alvoDoAviso,
      dedupeKey: `comentario:${comentario.id}`,
      usuarioIds: destinatariosDeAviso.filter((usuarioId) => usuarioId !== ctx.usuarioId && !mencoesUsuarioIds.includes(usuarioId)),
      urlCliente,
    });
  } else void dispararEventoNotificacao(EventoNotificacao.NOVO_COMENTARIO, {
    titulo: "Novo comentário",
    mensagem: "Um novo comentário foi publicado em um registro que você acompanha.",
    url: rotaRegistro,
    entidadeId: comentario.id,
    alvo: alvoDoAviso,
    dedupeKey: `comentario:${comentario.id}`,
    usuarioIds: destinatariosDeAviso.filter((usuarioId) => usuarioId !== ctx.usuarioId),
    urlCliente,
  });
  // A administração e o colaborador interno abrem o mesmo registro por rotas diferentes: atualiza as duas.
  if (nivel === "projeto") { revalidatePath(`/projetos/${id}`); revalidatePath(`/meus-projetos/${id}`); }
  if (nivel === "tarefa") { revalidatePath(`/tarefas/${id}`); revalidatePath(`/minhas-tarefas/${id}`); }
  if (nivel === "subtarefa") { revalidatePath(`/tarefas/${texto(formData, "tarefaId")}`); revalidatePath(`/minhas-tarefas/${texto(formData, "tarefaId")}`); }
  if (visivelCliente) revalidatePath("/portal", "layout");
}

/** Fase 5.3 — a administração retira do portal um comentário marcado "Visível ao cliente", sem apagá-lo. */
export async function retirarComentarioDoPortalAction(comentarioId: string): Promise<void> {
  const ctx = await obterContexto();
  await retirarComentarioDoPortal(ctx, comentarioId);
  revalidatePath("/projetos", "layout");
  revalidatePath("/tarefas", "layout");
  revalidatePath("/portal", "layout");
}

export async function atualizarSubtarefaAction(subtarefaId: string, formData: FormData) {
  const ctx = await obterContexto();
  const camposComprovante = comprovanteDoFormulario(formData);
  const fotoDeExemplo = await fotoDeExemploDoFormulario(ctx, formData);
  const dadosResponsavel = responsavelSubtarefa(texto(formData, "responsavelId"));
  const statusSolicitado = statusSubtarefa(texto(formData, "status"));
  const pedidoPendente = statusSolicitado === StatusSubtarefa.CONCLUIDO
    ? await buscarSolicitacaoConclusaoPendente(ctx, "SUBTAREFA", subtarefaId)
    : null;
  const subtarefa = await atualizarSubtarefa(ctx, subtarefaId, {
    titulo: texto(formData, "titulo"),
    descricao: texto(formData, "descricao") || null,
    prazo: dataOpcional(texto(formData, "prazo")),
    status: pedidoPendente ? undefined : statusSolicitado,
    etiquetas: formData.getAll("etiquetaNome").map(String),
    novasEtiquetas: lerNovasEtiquetas(formData),
    ...dadosResponsavel,
    ...camposComprovante,
    ...fotoDeExemplo,
  });
  if (pedidoPendente) {
    const decisao = await decidirSolicitacaoConclusao(ctx, pedidoPendente.id, true);
    await avisarResultadoConclusao(decisao, true);
  }
  revalidatePath(`/tarefas/${subtarefa.tarefaId}`);
  revalidatePath(`/minhas-tarefas/${subtarefa.tarefaId}`);
  revalidatePath("/minhas-tarefas");
  revalidatePath("/subtarefas");
  return subtarefa;
}

export async function atualizarSubtarefaFormAction(subtarefaId: string, formData: FormData): Promise<void> {
  await atualizarSubtarefaAction(subtarefaId, formData);
}

export async function atualizarSubtarefaERedirecionarAction(subtarefaId: string, formData: FormData): Promise<void> {
  const subtarefa = await atualizarSubtarefaAction(subtarefaId, formData);
  redirect(`/tarefas/${subtarefa.tarefaId}?subtarefa=${subtarefa.id}#subtarefa-${subtarefa.id}`);
}

export async function atualizarResponsavelSubtarefaFormAction(subtarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const dados = responsavelSubtarefa(texto(formData, "responsavelId"));
  const subtarefa = await atualizarResponsavelSubtarefa(ctx, subtarefaId, dados.atribuidoAId, dados.atribuidoAUsuarioId);
  revalidatePath(`/tarefas/${subtarefa.tarefaId}`);
  revalidatePath(`/minhas-tarefas/${subtarefa.tarefaId}`);
  revalidatePath("/minhas-tarefas");
}

export async function adicionarDocumentoOperacionalAction(projetoId: string, formData: FormData) {
  const ctx = await obterContexto();
  await adicionarDocumentoOperacional(ctx, projetoId, texto(formData, "nome"), texto(formData, "link"));
  revalidatePath(`/meus-projetos/${projetoId}`);
}

export async function criarDocumentoProjetoAction(formData: FormData) {
  const ctx = await obterContexto();
  const documento = await criarDocumentoProjeto(ctx, {
    classificacao: texto(formData, "classificacao") || "PENDENTE",
    clienteId: texto(formData, "clienteId"),
    projetoId: texto(formData, "projetoId") || null,
    tarefaId: texto(formData, "tarefaId") || null,
    nome: texto(formData, "nome"),
    link: texto(formData, "link"),
  });
  revalidatePath(`/projetos/${documento.projetoId ?? ""}`);
  if (documento.tarefaId) revalidatePath(`/tarefas/${documento.tarefaId}`);
  void documento;
}

export async function criarDocumentoProjetoFormAction(formData: FormData): Promise<void> {
  await criarDocumentoProjetoAction(formData);
}

/**
 * Avisa quem confere um pedido de conclusão: a administração (fila de pedidos) e, quando o pedido é de um colaborador
 * externo, o colaborador interno atribuído ao projeto, que também pode confirmar ou devolver o envio.
 */
async function avisarPedidoDeConclusao(
  ctx: { usuarioId: string; perfil: string },
  resultado: Awaited<ReturnType<typeof solicitarConclusao>>,
) {
  const tipo = resultado.tipo === "TAREFA" ? "tarefa" : "subtarefa";
  const mensagem = resultado.totalComprovantes > 0
    ? `Um colaborador enviou ${resultado.totalComprovantes} ${resultado.totalComprovantes === 1 ? "comprovante" : "comprovantes"} e pediu a conclusão da ${tipo} ${resultado.titulo}. Confira o envio.`
    : `Um colaborador solicitou a conclusão da ${tipo} ${resultado.titulo}.`;
  void dispararEventoNotificacao(EventoNotificacao.CONCLUSAO_SOLICITADA, {
    titulo: "Conclusão aguardando confirmação",
    mensagem,
    url: `/subtarefas?conclusao=${resultado.solicitacao.id}#solicitacao-${resultado.solicitacao.id}`,
    entidadeId: resultado.solicitacao.id,
    alvo: { tipo: resultado.tipo, id: resultado.itemId },
    dedupeKey: `solicitacao-conclusao:${resultado.solicitacao.id}:pendente`,
    usuarioIds: await listarAdministradoresAtivos(),
  });
  if (ctx.perfil === "ADMIN_EXTERNO") {
    const internos = (await listarInternosAtribuidosAoProjeto(resultado.projetoId)).filter((usuarioId) => usuarioId !== ctx.usuarioId);
    if (internos.length > 0) void dispararEventoNotificacao(EventoNotificacao.CONCLUSAO_SOLICITADA, {
      titulo: "Conclusão aguardando confirmação",
      mensagem,
      url: `/tarefas/${resultado.tarefaId}`,
      entidadeId: resultado.solicitacao.id,
      alvo: { tipo: resultado.tipo, id: resultado.itemId },
      dedupeKey: `solicitacao-conclusao:${resultado.solicitacao.id}:pendente:interno`,
      usuarioIds: internos,
    });
  }
}

export async function concluirTarefaAction(tarefaId: string) {
  await concluirTarefaComObservacao(tarefaId, null);
}

function anexosApoioDoFormulario(formData?: FormData): string[] {
  return (formData?.getAll("anexoApoio") ?? []).map((valor) => {
    if (typeof valor !== "string" || !/^apoio-[0-9a-f-]{36}$/.test(valor)) {
      throw new Error("ANEXO: Um anexo selecionado não está disponível neste item.");
    }
    return valor;
  });
}

async function concluirTarefaComObservacao(tarefaId: string, observacao: string | null, anexosApoio: string[] = []) {
  const ctx = await obterContexto();
  if (ctx.perfil === "ADMIN") {
    const resultado = await concluirTarefa(ctx, tarefaId);
    void dispararEventoNotificacao(EventoNotificacao.TAREFA_CONCLUIDA, {
      titulo: `Tarefa concluída: ${resultado.tarefa.nome}`,
      mensagem: `A tarefa ${resultado.tarefa.nome} foi marcada como concluída.`,
      url: `/tarefas/${tarefaId}`,
      entidadeId: tarefaId,
      alvo: { tipo: "TAREFA", id: tarefaId },
      dedupeKey: `tarefa-concluida:${tarefaId}:${resultado.tarefa.atualizadoEm.toISOString()}`,
      usuarioIds: [...(await listarAdministradoresAtivos()).filter((usuarioId) => usuarioId !== ctx.usuarioId), ...await listarClientesAtivosDoProjeto(resultado.tarefa.projetoId)],
      urlCliente: `/portal/${resultado.tarefa.projetoId}`,
    });
    revalidatePath(`/tarefas/${tarefaId}`);
    revalidatePath(`/minhas-tarefas/${tarefaId}`);
    revalidatePath(`/projetos/${resultado.tarefa.projetoId}`);
    revalidatePath("/subtarefas");
    return;
  }

  const resultado = await solicitarConclusao(ctx, "TAREFA", tarefaId, observacao, anexosApoio);
  await avisarPedidoDeConclusao(ctx, resultado);
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath(`/minhas-tarefas/${tarefaId}`);
  revalidatePath("/notificacoes");
  revalidatePath("/subtarefas");
  revalidarTrabalhoDoInterno();
}

export async function concluirTarefaFormAction(tarefaId: string, formData?: FormData): Promise<void> {
  await concluirTarefaComObservacao(tarefaId, formData ? texto(formData, "observacao") : null, anexosApoioDoFormulario(formData));
}

export async function concluirSubtarefaAction(subtarefaId: string) {
  await concluirSubtarefaComObservacao(subtarefaId, null);
}

async function concluirSubtarefaComObservacao(subtarefaId: string, observacao: string | null, anexosApoio: string[] = []) {
  const ctx = await obterContexto();
  const resultado = await solicitarConclusao(ctx, "SUBTAREFA", subtarefaId, observacao, anexosApoio);
  await avisarPedidoDeConclusao(ctx, resultado);
  revalidatePath(`/tarefas/${resultado.tarefaId}`);
  revalidatePath(`/minhas-tarefas/${resultado.tarefaId}`);
  revalidatePath("/notificacoes");
  revalidatePath("/subtarefas");
  revalidarTrabalhoDoInterno();
}

export async function atualizarStatusSubtarefaAction(subtarefaId: string, formData: FormData) {
  const ctx = await obterContexto();
  const status = statusSubtarefa(texto(formData, "status"));
  if (!status) throw new Error("Status de subtarefa inválido.");
  let subtarefa;
  if (status === StatusSubtarefa.CONCLUIDO) {
    const pendente = await buscarSolicitacaoConclusaoPendente(ctx, "SUBTAREFA", subtarefaId);
    if (pendente) {
      const decisao = await decidirSolicitacaoConclusao(ctx, pendente.id, true);
      subtarefa = { tarefaId: decisao.tarefaId };
      await avisarResultadoConclusao(decisao, true);
    } else {
      subtarefa = await atualizarStatusSubtarefa(ctx, subtarefaId, status);
    }
  } else {
    subtarefa = await atualizarStatusSubtarefa(ctx, subtarefaId, status);
  }
  revalidatePath(`/tarefas/${subtarefa.tarefaId}`);
  revalidatePath(`/minhas-tarefas/${subtarefa.tarefaId}`);
  revalidatePath("/notificacoes");
  revalidatePath("/subtarefas");
  revalidarTrabalhoDoInterno();
}

async function avisarResultadoConclusao(
  decisao: Awaited<ReturnType<typeof decidirSolicitacaoConclusao>>,
  aprovada: boolean,
) {
  if (decisao.solicitanteId) void dispararEventoNotificacao(EventoNotificacao.CONCLUSAO_SOLICITADA, {
    titulo: aprovada ? "Conclusão confirmada" : "Conclusão não confirmada",
    // Quem decidiu: a administração ou o colaborador interno que coordena o item (decisão delegada), pelo nome gravado no pedido.
    mensagem: aprovada
      ? `${decisao.solicitacao.decididoPorNome ?? "A administração"} confirmou a conclusão de ${decisao.tipo === "TAREFA" ? "tarefa" : "subtarefa"} ${decisao.titulo}.`
      : `${decisao.solicitacao.decididoPorNome ?? "A administração"} não confirmou a conclusão de ${decisao.tipo === "TAREFA" ? "tarefa" : "subtarefa"} ${decisao.titulo}.${decisao.solicitacao.comentarioDecisao ? ` Comentário: ${decisao.solicitacao.comentarioDecisao}` : ""}`,
    url: decisao.tipo === "SUBTAREFA" ? rotaDaSubtarefaNoAviso(decisao.tarefaId, decisao.itemId, "/tarefas") : `/minhas-tarefas/${decisao.tarefaId}`,
    entidadeId: decisao.solicitacao.id,
    alvo: { tipo: decisao.tipo, id: decisao.itemId },
    dedupeKey: `solicitacao-conclusao:${decisao.solicitacao.id}:${aprovada ? "aprovada" : "rejeitada"}`,
    usuarioIds: [decisao.solicitanteId],
  });
  if (aprovada && decisao.tipo === "TAREFA") void dispararEventoNotificacao(EventoNotificacao.TAREFA_CONCLUIDA, {
    titulo: `Tarefa concluída: ${decisao.titulo}`,
    mensagem: `A tarefa ${decisao.titulo} foi confirmada como concluída.`,
    url: `/tarefas/${decisao.itemId}`,
    entidadeId: decisao.itemId,
    alvo: { tipo: "TAREFA", id: decisao.itemId },
    dedupeKey: `tarefa-concluida:${decisao.itemId}:${decisao.solicitacao.decididoEm?.toISOString() ?? "aprovada"}`,
    usuarioIds: [...(await listarAdministradoresAtivos()).filter((usuarioId) => usuarioId !== decisao.solicitacao.decididoPorId), ...await listarClientesAtivosDoProjeto(decisao.projetoId)],
    urlCliente: `/portal/${decisao.projetoId}`,
  });
}

export async function decidirSolicitacaoConclusaoFormAction(solicitacaoId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const decisaoForm = texto(formData, "decisao");
  if (decisaoForm !== "APROVAR" && decisaoForm !== "REJEITAR") throw new Error("Decisão de conclusão inválida.");
  const decisao = await decidirSolicitacaoConclusao(ctx, solicitacaoId, decisaoForm === "APROVAR", texto(formData, "comentario") || null);
  await avisarResultadoConclusao(decisao, decisaoForm === "APROVAR");
  revalidatePath("/subtarefas");
  revalidatePath("/notificacoes");
  revalidatePath(`/tarefas/${decisao.tarefaId}`);
  revalidatePath(`/minhas-tarefas/${decisao.tarefaId}`);
  revalidatePath("/tarefas");
  revalidatePath(`/projetos/${decisao.projetoId}`);
  revalidarTrabalhoDoInterno();
}

export async function cancelarSolicitacaoConclusaoFormAction(solicitacaoId: string): Promise<void> {
  const ctx = await obterContexto();
  const solicitacao = await cancelarSolicitacaoConclusao(ctx, solicitacaoId);
  revalidatePath("/subtarefas");
  revalidatePath("/notificacoes");
  revalidarTrabalhoDoInterno();
  if (solicitacao.tarefaId) {
    revalidatePath(`/minhas-tarefas/${solicitacao.tarefaId}`);
    revalidatePath(`/tarefas/${solicitacao.tarefaId}`);
  }
}

export async function concluirSubtarefaFormAction(subtarefaId: string, formData?: FormData): Promise<void> {
  await concluirSubtarefaComObservacao(subtarefaId, formData ? texto(formData, "observacao") : null, anexosApoioDoFormulario(formData));
}

export async function definirAtivoProjetoAction(id: string, ativo: boolean) {
  const ctx = await obterContexto();
  const resultado = await desativarOuReativar(ctx, "projeto", id, ativo);
  revalidatePath("/projetos");
  revalidatePath(`/projetos/${id}`);
  void resultado;
}

export async function definirAtivoProjetoFormAction(id: string, ativo: boolean): Promise<void> {
  await definirAtivoProjetoAction(id, ativo);
}

export async function definirAtivoTarefaAction(id: string, ativo: boolean) {
  const ctx = await obterContexto();
  const resultado = await desativarOuReativar(ctx, "tarefa", id, ativo);
  revalidatePath("/tarefas");
  revalidatePath(`/tarefas/${id}`);
  revalidatePath("/subtarefas");
  revalidatePath("/agenda");
  return resultado;
}

export async function definirAtivoTarefaFormAction(id: string, ativo: boolean): Promise<void> {
  await definirAtivoTarefaAction(id, ativo);
}

/** "Duplicar tarefa" pela administração (05-tarefa): o formulário só envia nome, prazo e responsável. */
export async function duplicarTarefaAction(tarefaId: string, formData: FormData): Promise<void> {
  const ctx = await obterContexto();
  const prazo = dataOpcional(texto(formData, "prazo"));
  const tarefa = await duplicarTarefa(ctx, tarefaId, {
    nome: texto(formData, "nome"),
    prazo: prazo ?? new Date(NaN),
    ...responsavel(texto(formData, "responsavelId")),
  });
  revalidatePath("/tarefas");
  revalidatePath(`/projetos/${tarefa.projetoId}`);
  redirect(`/tarefas/${tarefa.id}`);
}

/** RF-039 — exclusão lógica: preserva histórico, comentários e subtarefas. */
export async function excluirTarefaAction(id: string): Promise<void> {
  await definirAtivoTarefaAction(id, false);
  redirect("/tarefas");
}

export async function definirAtivoSubtarefaAction(id: string, ativo: boolean) {
  const ctx = await obterContexto();
  const resultado = await desativarOuReativar(ctx, "subtarefa", id, ativo);
  revalidatePath("/minhas-tarefas");
  return resultado;
}
