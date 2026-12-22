/**
 * Biblioteca de domínio `notificacoes`. Reúne funções reutilizáveis desta área; os comentários junto às funções explicam validações, decisões e efeitos específicos de cada operação.
 */
import { EventoNotificacao, Perfil, Prisma, type AlvoAviso, type Notificacao, type PreferenciaNotificacao } from "@prisma/client";
import { enviarEmail } from "@/lib/email";
import { renderTemplateMencaoComentario, renderTemplateNotificacao } from "@/lib/email-templates";
import { rotaDaSubtarefaNoAviso, rotaDoRegistroParaPerfil } from "@/lib/notificacoes-rotas";
import { rotaCentralNotificacoes } from "@/lib/notificacoes-toasts";
import { rotaDaConversa } from "@/lib/mensagens-item-regras";
import { rotaPedidoPrazo } from "@/lib/pedidos-prazo";
import {
  inicioDaJanelaDosAvisos, linhaDeContexto, cortarTrecho, destinoDoAviso, perfilVeTrechoDoComentario, rotuloDoBotaoDoAviso, resultadoDaConclusao,
  type ResultadoDaConclusao,
  type AlvoDoAviso, type RotuloDoBotaoDoAviso,
} from "@/lib/avisos-contexto";
import { calcularDiasRestantes, dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { SEM_CONFERENCIA_EM_ANDAMENTO } from "@/lib/prazo-em-conferencia";
import { AVISOS, avisoValeParaPerfil, avisosDoPerfil, campoDaPreferencia, perfilTemCaixaDeAvisos, PERFIS_DE_AVISO } from "@/lib/avisos-por-perfil";
import {
  chaveDoMarco, ehAvisoDeEscalada, marcosDoDia, REGUA_PADRAO, textoDoAviso, validarConfiguracaoDaRegua,
  type ConfiguracaoDaRegua, type ItemDaRegua,
} from "@/lib/regua-prazo";
import { SITUACOES_ABERTAS_SUBTAREFA, subtarefaAberta } from "@/lib/situacao-subtarefa";
import type { TipoItemCobravel } from "@/lib/cobranca-regras";
import { prisma } from "@/lib/prisma";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";

type DadosEvento = {
  titulo: string;
  mensagem: string;
  url?: string | null;
  urlCliente?: string | null;
  entidadeId?: string | null;
  /** Item a que o aviso se refere; a caixa lê cliente, projeto e trecho na hora, sob o RLS de quem abre. */
  alvo?: AlvoDoAviso | null;
  dedupeKey?: string | null;
  usuarioIds: string[];
};

type ContaDestinatario = {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
};

type Destinatario = ContaDestinatario & {
  preferenciasNotificacao: { email: boolean; inApp: boolean }[];
};

/**
 * Dados já lidos por quem dispara muitos eventos seguidos (a régua de prazo), para não repetir as mesmas consultas a cada item:
 * as preferências do evento e as contas ativas de todos os destinatários possíveis (quem não está no mapa não recebe).
 */
type DadosPreCarregados = {
  preferencias?: PreferenciaNotificacao[];
  usuarios?: Map<string, ContaDestinatario>;
};

const SELECAO_CONTA_DESTINATARIO = { id: true, nome: true, email: true, perfil: true } as const;

/** Preferências que habilitam algum canal para os eventos dados. */
function lerPreferenciasComCanal(eventos: EventoNotificacao[]) {
  return prisma.preferenciaNotificacao.findMany({
    where: { evento: { in: eventos }, OR: [{ email: true }, { inApp: true }] },
  });
}

async function listarDestinatarios(evento: EventoNotificacao, usuarioIds: string[], preCarregados: DadosPreCarregados = {}) {
  // Evita consultas quando o evento não tem destinatários possíveis.
  if (usuarioIds.length === 0) return [];
  // Preferências válidas definem quais perfis podem receber este evento por algum canal.
  const preferencias = preCarregados.preferencias ?? await lerPreferenciasComCanal([evento]);
  // Só os perfis para os quais o aviso existe (lista única da Fase 6.3): fora dela, nem a preferência ligada faz o aviso sair.
  const perfis = preferencias.map((preferencia) => preferencia.perfil).filter((perfil) => avisoValeParaPerfil(evento, perfil));
  // Deduplica ids e limita a contas ativas dos perfis com preferência configurada.
  const ids = [...new Set(usuarioIds)];
  const contas = preCarregados.usuarios;
  const usuarios = contas
    ? ids.flatMap((id) => {
      const conta = contas.get(id);
      return conta && perfis.includes(conta.perfil) ? [conta] : [];
    })
    : await prisma.usuario.findMany({
      where: { ativo: true, id: { in: ids }, perfil: { in: perfis } },
      select: SELECAO_CONTA_DESTINATARIO,
    });
  return usuarios.map((usuario) => ({
    ...usuario,
    preferenciasNotificacao: preferencias.filter((preferencia) => preferencia.perfil === usuario.perfil),
  }));
}

/** B6 — dispara in-app e e-mail sem deixar a integração externa bloquear a ação. */
export async function dispararEventoNotificacao(evento: EventoNotificacao, dados: DadosEvento, preCarregados: DadosPreCarregados = {}) {
  // Métricas retornadas ao chamador indicam o resultado de cada canal sem interromper a ação original.
  const metricas = { emailsEnviados: 0, inAppCriadas: 0, falhas: 0 };
  // O resumo tem conteúdo e controle de entrega próprios no agendador.
  if (evento === "RESUMO_MENSAL") return metricas;
  try {
    // Destinatários são derivados no servidor; o formulário não controla canais ou perfis.
    const destinatarios = await listarDestinatarios(evento, dados.usuarioIds, preCarregados);
    await Promise.all(destinatarios.map(async (destinatario: Destinatario) => {
      const preferencia = destinatario.preferenciasNotificacao[0];
      if (!preferencia) return;
      // Colaboradores e clientes recebem rotas compatíveis com seu escopo de acesso.
      const url = rotaDoRegistroParaPerfil(
        destinatario.perfil === "CLIENTE" ? dados.urlCliente ?? null : dados.url,
        destinatario.perfil,
      );

      const reservaEnvio = evento === EventoNotificacao.PRAZO_PROXIMO || evento === EventoNotificacao.PRAZO_VENCIDO || evento === EventoNotificacao.ATRASO_NA_EQUIPE ||
        evento === EventoNotificacao.PEDIDO_PRAZO_RECEBIDO || evento === EventoNotificacao.PEDIDO_PRAZO_RESPONDIDO ||
        evento === EventoNotificacao.MENSAGEM_ITEM;
      if (dados.dedupeKey && reservaEnvio) {
        try {
          // A chave por destinatário é única mesmo quando a preferência habilita só o e-mail.
          await prisma.registroEnvioPrazo.create({ data: { chave: `${dados.dedupeKey}:${destinatario.id}` } });
        } catch (erro) {
          if ((erro as { code?: string }).code === "P2002") return;
          throw erro;
        }
      }

      if (preferencia.inApp) {
        // P2002 indica que uma notificação idempotente já foi criada, não falha de entrega.
        await prisma.notificacao.create({
          data: {
            usuarioId: destinatario.id,
            evento,
            titulo: dados.titulo,
            mensagem: dados.mensagem,
            url,
            entidadeId: dados.entidadeId ?? null,
            alvoTipo: dados.alvo?.tipo ?? null,
            alvoId: dados.alvo?.id ?? null,
            dedupeKey: dados.dedupeKey ? `${dados.dedupeKey}:${destinatario.id}` : null,
          },
        }).then(() => { metricas.inAppCriadas += 1; }).catch((erro: unknown) => {
          if ((erro as { code?: string }).code !== "P2002") throw erro;
        });
      }

      if (preferencia.email) {
        // A falha de e-mail é contabilizada, mas não impede a entrega in-app nem outros destinatários.
        await enviarEmail({
          to: destinatario.email,
          subject: dados.titulo,
          html: renderTemplateNotificacao(evento, {
            nome: destinatario.nome,
            titulo: dados.titulo,
            mensagem: dados.mensagem,
            url,
          }),
        }).then(() => { metricas.emailsEnviados += 1; }).catch((erro: unknown) => {
          metricas.falhas += 1;
          console.error(`[notificacao] falha ao enviar para ${destinatario.email}:`, erro);
        });
      }
    }));
  } catch (erro) {
    metricas.falhas += 1;
    console.error(`[notificacao] falha no evento ${evento}:`, erro);
  }
  return metricas;
}

/** Menções são direcionadas, mas respeitam os canais de NOVO_COMENTARIO do perfil. */
export async function dispararNotificacoesMencaoComentario(dados: { destinatarioIds: string[]; autorId: string; comentario: string; url: string; entidadeId: string; alvo?: AlvoDoAviso | null }) {
  try {
    const destinatarios = await listarDestinatarios(EventoNotificacao.NOVO_COMENTARIO, dados.destinatarioIds);
    if (destinatarios.length === 0) return;
    const autor = await prisma.usuario.findUnique({ where: { id: dados.autorId }, select: { nome: true } });
    await Promise.all(destinatarios.map(async (usuario) => {
      const preferencia = usuario.preferenciasNotificacao[0];
      if (!preferencia) return;
      // A menção também confirma ao autor que o comentário foi publicado.
      const eAutor = usuario.id === dados.autorId;
      const titulo = eAutor ? "Menção enviada em comentário" : "Você foi mencionado em um comentário";
      const mensagem = eAutor ? "Esta confirmação registra a publicação da menção no comentário." : `${autor?.nome ?? "Alguém"} mencionou você em um comentário.`;
      const url = rotaDoRegistroParaPerfil(dados.url, usuario.perfil);
      if (preferencia.inApp) {
        await prisma.notificacao.create({
          data: {
            usuarioId: usuario.id,
            evento: EventoNotificacao.NOVO_COMENTARIO,
            titulo,
            mensagem,
            url,
            entidadeId: dados.entidadeId,
            alvoTipo: dados.alvo?.tipo ?? null,
            alvoId: dados.alvo?.id ?? null,
            dedupeKey: `mencao:${dados.entidadeId}:${usuario.id}`,
          },
        }).catch((erro: unknown) => {
          if ((erro as { code?: string }).code !== "P2002") throw erro;
        });
      }
      if (preferencia.email) {
        await enviarEmail({
          to: usuario.email,
          subject: titulo,
          html: renderTemplateMencaoComentario({ nome: usuario.nome, titulo, mensagem, autor: autor?.nome ?? "Usuário", comentario: dados.comentario, url }),
        }).catch((erro: unknown) => console.error(`[mencao] falha ao enviar para ${usuario.email}:`, erro));
      }
    }));
  } catch (erro) {
    console.error("[mencao] falha ao preparar e-mails de comentário:", erro);
  }
}

/** O perfil ADMIN representa a conta da Talita, destinatária dos avisos de conclusão. */
export async function listarAdministradoresAtivos(): Promise<string[]> {
  const administradores = await prisma.usuario.findMany({
    where: { ativo: true, perfil: "ADMIN" },
    select: { id: true },
  });
  return administradores.map(({ id }) => id);
}

/** Colaboradores internos ativos atribuídos ao projeto: quem confere o envio de um colaborador externo. */
export async function listarInternosAtribuidosAoProjeto(projetoId: string): Promise<string[]> {
  const atribuicoes = await prisma.atribuicao.findMany({
    where: { entidadeTipo: "PROJETO", entidadeId: projetoId, usuario: { ativo: true, perfil: "ADMIN_INTERNO" } },
    select: { usuarioId: true },
  });
  return atribuicoes.map(({ usuarioId }) => usuarioId);
}

/** RF-022 — resolve clientes ativos vinculados ao projeto sem aceitar IDs de destinatário do formulário. */
export async function listarClientesAtivosDoProjeto(projetoId: string): Promise<string[]> {
  // Não aceita destinatários enviados pela tela: resolve cliente a partir do projeto ativo.
  const projeto = await prisma.projeto.findFirst({
    where: { id: projetoId, ativo: true, cliente: { ativo: true } },
    select: { clienteId: true },
  });
  // Projeto ou cliente inativo não gera notificações para contas do portal.
  if (!projeto) return [];
  const usuarios = await prisma.usuario.findMany({
    where: { perfil: Perfil.CLIENTE, ativo: true, clienteId: projeto.clienteId, cliente: { ativo: true } },
    select: { id: true },
  });
  return usuarios.map(({ id }) => id);
}

export async function buscarProjetoAtivoDaTarefa(tarefaId: string): Promise<string | null> {
  // A cadeia tarefa → projeto → cliente deve estar ativa para produzir um link/notificação.
  const tarefa = await prisma.tarefa.findFirst({
    where: { id: tarefaId, ativo: true, projeto: { ativo: true, cliente: { ativo: true } } },
    select: { projetoId: true },
  });
  return tarefa?.projetoId ?? null;
}

/** Dispara ATRIBUICAO_RECEBIDA conforme a preferência do usuário atribuído. */
export async function dispararNotificacaoAtribuicaoRecebida(usuarioId: string, entidadeTipo: "PROJETO" | "TAREFA" | "SUBTAREFA", entidadeId: string) {
  try {
    // Busca o rótulo apropriado sem carregar dados que não entram na notificação.
    const registro = entidadeTipo === "PROJETO"
      ? await prisma.projeto.findUnique({ where: { id: entidadeId }, select: { nome: true } })
      : entidadeTipo === "TAREFA"
      ? await prisma.tarefa.findUnique({ where: { id: entidadeId }, select: { nome: true } })
      : await prisma.subtarefa.findUnique({ where: { id: entidadeId }, select: { titulo: true, tarefaId: true } });
    if (!registro) return;
    const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { perfil: true } });
    if (!usuario) return;
    // Projetos/tarefas usam `nome`; subtarefas usam `titulo`.
    const nome = "nome" in registro ? registro.nome : registro.titulo;
    let url: string;
    if (entidadeTipo === "PROJETO") {
      url = usuario.perfil === "ADMIN" ? `/projetos/${entidadeId}` : usuario.perfil === "ADMIN_EXTERNO" ? "/minhas-tarefas" : `/meus-projetos/${entidadeId}`;
    } else if (entidadeTipo === "TAREFA") {
      url = `${usuario.perfil === "ADMIN" ? "/tarefas" : "/minhas-tarefas"}/${entidadeId}`;
    } else {
      if (!("tarefaId" in registro)) return;
      url = usuario.perfil === "ADMIN_INTERNO" ? `/minhas-tarefas/${registro.tarefaId}`
        : rotaDaSubtarefaNoAviso(registro.tarefaId, entidadeId, usuario.perfil === "ADMIN" ? "/tarefas" : "/minhas-tarefas");
    }
    await dispararEventoNotificacao(EventoNotificacao.ATRIBUICAO_RECEBIDA, {
      titulo: `Nova atribuição: ${nome}`,
      mensagem: entidadeTipo === "PROJETO" ? "Você recebeu acesso a um projeto." : entidadeTipo === "TAREFA" ? "Você recebeu uma tarefa." : "Você recebeu uma subtarefa.",
      url,
      entidadeId,
      alvo: { tipo: entidadeTipo, id: entidadeId },
      usuarioIds: [usuarioId],
    });
  } catch (erro) {
    console.error(`[notificacao] falha ao preparar atribuição ${entidadeTipo}:${entidadeId}:`, erro);
  }
}

type ContaDoItem = { id: string; nome: string; perfil: Perfil; ativo: boolean } | null | undefined;

/** Quem responde pelo item com conta ativa: o usuário escolhido direto ou a conta ligada à pessoa envolvida. */
function responsavelComConta(direto: ContaDoItem, daPessoa: ContaDoItem) {
  if (direto?.ativo) return direto;
  if (daPessoa?.ativo) return daPessoa;
  return null;
}

type ItemNaRegua = ItemDaRegua & {
  tarefaId: string;
  nome: string;
  prazo: Date;
  antecedencia: number;
  url: string;
  responsavel: { id: string; nome: string; perfil: Perfil } | null;
};

const CONTA_DO_RESPONSAVEL = { select: { id: true, nome: true, perfil: true, ativo: true } } as const;

/** Quantos itens da régua são avisados ao mesmo tempo: corta o tempo do job sem esgotar o pool do Prisma nem a cota do Resend. */
const CONCORRENCIA_DA_REGUA = 5;

/** Executa `tarefa` para cada item com no máximo `limite` execuções simultâneas. */
async function paraCadaComConcorrencia<T>(itens: T[], limite: number, tarefa: (item: T) => Promise<void>) {
  let proximo = 0;
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, async () => {
    while (proximo < itens.length) await tarefa(itens[proximo++]);
  }));
}

/** Configuração da régua lida do banco, com os padrões quando a linha ainda não existe. */
export async function lerConfiguracaoDaRegua() {
  const configuracao = await prisma.configuracaoNotificacao.findUnique({ where: { id: 1 } });
  const regua: ConfiguracaoDaRegua = {
    antecedenciaPadrao: configuracao?.diasAntecedenciaPadrao ?? REGUA_PADRAO.antecedenciaPadrao,
    lembreteVespera: configuracao?.lembreteVespera ?? REGUA_PADRAO.lembreteVespera,
    avisoAtrasoACadaDias: configuracao?.avisoAtrasoACadaDias ?? REGUA_PADRAO.avisoAtrasoACadaDias,
    escalarAdminAposDias: configuracao?.escalarAdminAposDias ?? REGUA_PADRAO.escalarAdminAposDias,
  };
  return {
    regua,
    horarioEnvio: configuracao?.horarioEnvio ?? 8,
    reguaIniciadaEm: configuracao?.reguaIniciadaEm ?? null,
    avisosEquipeDisponiveisDesde: configuracao?.avisosEquipeDisponiveisDesde ?? null,
    ultimoSucessoPrazoEm: configuracao?.ultimoSucessoPrazoEm ?? null,
    ultimoSucessoResumoMensalEm: configuracao?.ultimoSucessoResumoMensalEm ?? null,
  };
}

/** A rotina do sistema compara as atribuições com a mesma lista de destinatários da cobrança. */
async function destinatariosDoAtrasoNaEquipe(itens: readonly ItemNaRegua[]) {
  const porItem = new Map<string, string[]>();
  if (itens.length === 0) return porItem;
  const tarefas = [...new Set(itens.map((item) => item.tarefaId))];
  const linhas = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.perfil', 'ADMIN', true)`;
    return tx.$queryRaw<{ tipo: string; item_id: string; usuario_id: string }[]>`
      WITH responsaveis AS (SELECT tipo, item_id, usuario_id FROM responsaveis_da_equipe(${tarefas}::text[]))
      SELECT DISTINCT r.tipo, r.item_id, a."usuarioId" AS usuario_id
      FROM responsaveis r
      LEFT JOIN "subtarefas" s ON r.tipo = 'SUBTAREFA' AND s."id" = r.item_id
      JOIN "tarefas" t ON t."id" = CASE WHEN r.tipo = 'TAREFA' THEN r.item_id ELSE s."tarefaId" END
      JOIN "atribuicoes" a ON a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = t."projetoId"
      JOIN "usuarios" u ON u."id" = a."usuarioId" AND u."ativo" AND u."perfil" = 'ADMIN_INTERNO'
      WHERE NOT EXISTS (
        SELECT 1 FROM responsaveis proprio
        WHERE proprio.tipo = r.tipo AND proprio.item_id = r.item_id AND proprio.usuario_id = a."usuarioId"
      )
    `;
  });
  const chaves = new Set(itens.map((item) => `${item.tipo}:${item.id}`));
  for (const linha of linhas) {
    const chave = `${linha.tipo}:${linha.item_id}`;
    if (!chaves.has(chave)) continue;
    const destinatarios = porItem.get(chave);
    if (destinatarios) destinatarios.push(linha.usuario_id);
    else porItem.set(chave, [linha.usuario_id]);
  }
  return porItem;
}

/**
 * Régua de avisos de prazo (Fase 6.1). Para cada tarefa e subtarefa aberta com prazo: primeiro aviso ao entrar na janela de
 * antecedência, lembrete na véspera, aviso de atraso a cada N dias e uma escalada à administração quando o atraso passa de N dias.
 * Cada aviso tem chave própria (`chaveDoMarco`), então rodar de novo no mesmo dia, ou em dias seguintes, não repete nada.
 * Fica fora quem está em conferência, fechado, desativado, de projeto ou cliente desativado, e a subtarefa de tarefa fechada.
 */
export async function dispararReguaDePrazo(hoje = new Date()) {
  const { regua, reguaIniciadaEm, avisosEquipeDisponiveisDesde } = await lerConfiguracaoDaRegua();
  // Usa o início do dia de São Paulo para que avisos e semáforo mudem de data juntos.
  const inicio = new Date(dataDeHojeEmSaoPaulo(hoje));
  const tarefaAberta: Prisma.TarefaWhereInput = {
    ativo: true, status: { notIn: ["CONCLUIDO", "CANCELADO"] }, projeto: { ativo: true, cliente: { ativo: true } },
  };
  // A janela cobre também as tarefas com antecedência maior que o padrão; atrasados não têm limite inferior.
  const maiorAntecedencia = await prisma.tarefa.aggregate({ where: { ...tarefaAberta, prazo: { not: null } }, _max: { diasAntecedencia: true } });
  const fim = new Date(inicio);
  fim.setUTCDate(fim.getUTCDate() + Math.max(regua.antecedenciaPadrao, maiorAntecedencia._max?.diasAntecedencia ?? 0));
  fim.setUTCHours(23, 59, 59, 999);

  const [tarefas, subtarefas, administradores] = await Promise.all([
    prisma.tarefa.findMany({
      where: { ...tarefaAberta, ...SEM_CONFERENCIA_EM_ANDAMENTO, prazo: { lte: fim } },
      select: {
        id: true, nome: true, prazo: true, diasAntecedencia: true,
        responsavel: { select: { usuario: CONTA_DO_RESPONSAVEL } },
        responsavelUsuario: CONTA_DO_RESPONSAVEL,
      },
      orderBy: { prazo: "asc" },
    }),
    // Decisão 2a: a subtarefa entra na régua com a antecedência da tarefa dela, ou a padrão.
    prisma.subtarefa.findMany({
      where: { ativo: true, status: { in: [...SITUACOES_ABERTAS_SUBTAREFA] }, prazo: { lte: fim }, tarefa: tarefaAberta, ...SEM_CONFERENCIA_EM_ANDAMENTO },
      select: {
        id: true, titulo: true, prazo: true, tarefaId: true,
        tarefa: { select: { diasAntecedencia: true } },
        atribuidoA: { select: { usuario: CONTA_DO_RESPONSAVEL } },
        atribuidoAUsuario: CONTA_DO_RESPONSAVEL,
      },
      orderBy: { prazo: "asc" },
    }),
    listarAdministradoresAtivos(),
  ]);

  const itens: ItemNaRegua[] = [
    ...tarefas.filter((t) => t.prazo).map((t) => ({
      tipo: "TAREFA" as const, id: t.id, tarefaId: t.id, nome: t.nome, prazo: t.prazo as Date,
      antecedencia: t.diasAntecedencia ?? regua.antecedenciaPadrao,
      url: `/tarefas/${t.id}`,
      responsavel: responsavelComConta(t.responsavelUsuario, t.responsavel?.usuario),
    })),
    ...subtarefas.filter((s) => s.prazo).map((s) => ({
      tipo: "SUBTAREFA" as const, id: s.id, tarefaId: s.tarefaId, nome: s.titulo, prazo: s.prazo as Date,
      antecedencia: s.tarefa.diasAntecedencia ?? regua.antecedenciaPadrao,
      url: rotaDaSubtarefaNoAviso(s.tarefaId, s.id, "/tarefas"),
      responsavel: responsavelComConta(s.atribuidoAUsuario, s.atribuidoA?.usuario),
    })),
  ];

  // Na primeira execução, os itens já atrasados além do limite viram um aviso só, em vez de um por item (seção 7 da análise).
  const primeiraExecucao = !reguaIniciadaEm;
  const escaladasIniciais: string[] = [];
  const totais = { encontradas: 0, processadas: 0, emailsEnviados: 0, inAppCriadas: 0, falhas: 0 };

  // Preferências e contas não mudam durante o job: são lidas uma vez (uma consulta cada) e repassadas a cada aviso.
  const itensComMarcos = itens
    .map((item) => ({ item, marcos: marcosDoDia(calcularDiasRestantes(item.prazo, hoje), item.antecedencia, regua) }))
    .filter(({ marcos }) => marcos.length > 0);
  const inicioDaEquipe = avisosEquipeDisponiveisDesde && dataDeHojeEmSaoPaulo(avisosEquipeDisponiveisDesde);
  const itensDaEquipe = inicioDaEquipe === null ? [] : itensComMarcos.flatMap(({ item, marcos }) => {
    const marco = new Date(item.prazo);
    marco.setUTCDate(marco.getUTCDate() + regua.escalarAdminAposDias + 1);
    return marco.getTime() >= inicioDaEquipe && marcos.some((m) => m.tipo === "escalada") ? [item] : [];
  });
  const equipePorItem = await destinatariosDoAtrasoNaEquipe(itensDaEquipe);
  const idsEnvolvidos = [...new Set([
    ...administradores,
    ...[...equipePorItem.values()].flat(),
    ...itensComMarcos.flatMap(({ item }) => (item.responsavel ? [item.responsavel.id] : [])),
  ])];
  const [preferenciasDosPrazos, contas] = itensComMarcos.length === 0 && !primeiraExecucao
    ? [[], []]
    : await Promise.all([
      lerPreferenciasComCanal([EventoNotificacao.PRAZO_PROXIMO, EventoNotificacao.PRAZO_VENCIDO, EventoNotificacao.ATRASO_NA_EQUIPE]),
      idsEnvolvidos.length === 0 ? [] : prisma.usuario.findMany({
        where: { ativo: true, id: { in: idsEnvolvidos } },
        select: SELECAO_CONTA_DESTINATARIO,
      }),
    ]);
  const usuarios = new Map(contas.map((conta) => [conta.id, conta]));
  const preCarregadosPorEvento = (evento: EventoNotificacao): DadosPreCarregados => ({
    preferencias: preferenciasDosPrazos.filter((preferencia) => preferencia.evento === evento),
    usuarios,
  });
  const preCarregados = {
    [EventoNotificacao.PRAZO_PROXIMO]: preCarregadosPorEvento(EventoNotificacao.PRAZO_PROXIMO),
    [EventoNotificacao.PRAZO_VENCIDO]: preCarregadosPorEvento(EventoNotificacao.PRAZO_VENCIDO),
    [EventoNotificacao.ATRASO_NA_EQUIPE]: preCarregadosPorEvento(EventoNotificacao.ATRASO_NA_EQUIPE),
  };

  // Itens são independentes (cada marco tem chave própria); os marcos de um mesmo item seguem em ordem.
  await paraCadaComConcorrencia(itensComMarcos, CONCORRENCIA_DA_REGUA, async ({ item, marcos }) => {
    totais.encontradas += 1;
    let enviouAlgo = false;
    for (const marco of marcos) {
      const chave = chaveDoMarco(item, item.prazo, marco);
      let destinatarios: string[];
      if (marco.tipo === "escalada") {
        const equipe = equipePorItem.get(`${item.tipo}:${item.id}`);
        if (equipe?.length) {
          const avisos = await dispararEventoNotificacao(EventoNotificacao.ATRASO_NA_EQUIPE, {
            titulo: "Atraso na equipe",
            mensagem: "Há um item atrasado em um projeto atribuído a você. Consulte seus avisos no sistema.",
            url: "/minhas-notificacoes",
            alvo: { tipo: item.tipo, id: item.id },
            dedupeKey: `equipe:${item.tipo}:${item.id}:${item.prazo.toISOString().slice(0, 10)}`,
            usuarioIds: equipe,
          }, preCarregados[EventoNotificacao.ATRASO_NA_EQUIPE]);
          totais.emailsEnviados += avisos.emailsEnviados;
          totais.inAppCriadas += avisos.inAppCriadas;
          totais.falhas += avisos.falhas;
          if (avisos.emailsEnviados + avisos.inAppCriadas > 0) enviouAlgo = true;
        }
        // A escalada só faz sentido quando alguém fora da administração responde pelo item: sem responsável com conta, o
        // próprio aviso de atraso já foi à administração; com a administração responsável, não há a quem escalar.
        if (!item.responsavel || item.responsavel.perfil === "ADMIN" || administradores.length === 0) continue;
        if (primeiraExecucao) { escaladasIniciais.push(chave); continue; }
        destinatarios = administradores;
      } else {
        // O aviso vai ao responsável com conta ativa; sem ele, vai à administração.
        destinatarios = item.responsavel ? [item.responsavel.id] : administradores;
      }
      const evento = marco.tipo === "atraso" || marco.tipo === "escalada" ? EventoNotificacao.PRAZO_VENCIDO : EventoNotificacao.PRAZO_PROXIMO;
      const metricas = await dispararEventoNotificacao(
        evento,
        {
          ...textoDoAviso({ tipo: item.tipo, nome: item.nome, prazo: item.prazo, marco, responsavel: item.responsavel?.nome }),
          url: item.url,
          entidadeId: item.id,
          alvo: { tipo: item.tipo, id: item.id },
          dedupeKey: chave,
          usuarioIds: destinatarios,
        },
        preCarregados[evento],
      );
      totais.emailsEnviados += metricas.emailsEnviados;
      totais.inAppCriadas += metricas.inAppCriadas;
      totais.falhas += metricas.falhas;
      if (metricas.emailsEnviados + metricas.inAppCriadas > 0) enviouAlgo = true;
    }
    if (enviouAlgo) totais.processadas += 1;
  });

  if (primeiraExecucao) {
    if (escaladasIniciais.length > 0) {
      // Reserva as escaladas de cada item, para que não saiam de novo amanhã, e manda um aviso só com o total.
      await prisma.registroEnvioPrazo.createMany({
        data: escaladasIniciais.flatMap((chave) => administradores.map((id) => ({ chave: `${chave}:${id}` }))),
        skipDuplicates: true,
      });
      const total = escaladasIniciais.length;
      const metricas = await dispararEventoNotificacao(EventoNotificacao.PRAZO_VENCIDO, {
        titulo: `${total} ${total === 1 ? "item atrasado" : "itens atrasados"} há mais de ${regua.escalarAdminAposDias} ${regua.escalarAdminAposDias === 1 ? "dia" : "dias"}`,
        mensagem: "Os avisos de atraso começaram hoje. Os itens que já estavam atrasados foram reunidos neste aviso; daqui em diante, cada item que passar do limite gera um aviso próprio.",
        url: "/tarefas?situacao=atrasado",
        dedupeKey: `escalada-inicial:${inicio.toISOString().slice(0, 10)}`,
        usuarioIds: administradores,
      }, preCarregados[EventoNotificacao.PRAZO_VENCIDO]);
      totais.emailsEnviados += metricas.emailsEnviados;
      totais.inAppCriadas += metricas.inAppCriadas;
      totais.falhas += metricas.falhas;
    }
    await prisma.configuracaoNotificacao.upsert({
      where: { id: 1 }, create: { id: 1, reguaIniciadaEm: new Date() }, update: { reguaIniciadaEm: new Date() },
    });
  }
  return totais;
}

export async function executarJobPrazo(hoje = new Date()) {
  // Marca o início antes do processamento para que a tela de observabilidade mostre execução atual.
  const inicio = new Date();
  await prisma.configuracaoNotificacao.upsert({ where: { id: 1 }, create: { id: 1, ultimaExecucaoPrazoEm: inicio, ultimaExecucaoPrazoStatus: "EM_EXECUCAO" }, update: { ultimaExecucaoPrazoEm: inicio, ultimaExecucaoPrazoStatus: "EM_EXECUCAO" } });
  try {
    const resultado = await dispararReguaDePrazo(hoje);
    const sucesso = resultado.falhas === 0;
    // O último sucesso só é substituído quando todos os envios terminaram sem falhas.
    await prisma.configuracaoNotificacao.update({ where: { id: 1 }, data: {
      ultimaExecucaoPrazoStatus: sucesso ? "SUCESSO" : "FALHA",
      ...(sucesso ? { ultimoSucessoPrazoEm: new Date(), ultimoSucessoPrazoTarefas: resultado.processadas, ultimoSucessoPrazoEmailsEnviados: resultado.emailsEnviados, ultimoSucessoPrazoInAppCriados: resultado.inAppCriadas } : {}),
    } });
    console.info(JSON.stringify({ evento: "job_notificacoes_prazo", status: sucesso ? "SUCESSO" : "FALHA", ...resultado }));
    return { ...resultado, status: sucesso ? "SUCESSO" : "FALHA" };
  } catch (erro) {
    await prisma.configuracaoNotificacao.update({ where: { id: 1 }, data: { ultimaExecucaoPrazoStatus: "FALHA" } }).catch(() => undefined);
    console.error(JSON.stringify({ evento: "job_notificacoes_prazo", status: "FALHA" }), erro);
    throw erro;
  }
}

export async function buscarStatusJobPrazo() {
  // Retorna somente os campos de execução necessários ao painel de observabilidade.
  return prisma.configuracaoNotificacao.findUnique({ where: { id: 1 }, select: {
    ultimaExecucaoPrazoEm: true, ultimaExecucaoPrazoStatus: true, ultimoSucessoPrazoEm: true,
    ultimoSucessoPrazoTarefas: true, ultimoSucessoPrazoEmailsEnviados: true, ultimoSucessoPrazoInAppCriados: true,
  } });
}

/** Aviso da caixa com o contexto lido na hora: "Cliente · Projeto", trecho do comentário e rótulo do botão. */
export type AvisoComContexto = Notificacao & {
  contexto: string | null;
  trecho: string | null;
  rotuloAcao: RotuloDoBotaoDoAviso;
  /** Escalada de item atrasado, para a administração, com o item ainda aberto: o aviso mostra "Cobrar responsável". */
  cobrar: { tarefaId: string; tipo: TipoItemCobravel; itemId: string; avisoId?: string } | null;
  /** Resposta ao pedido de conclusão de quem lê: confirmada ou não, com o motivo lido do pedido (sob o RLS, só o de quem pediu). */
  resultado: ResultadoDaConclusao | null;
  motivo: string | null;
};

/**
 * Junta o contexto aos avisos **na transação de quem lê**, então tudo o que o RLS dessa pessoa esconde (o projeto de que perdeu o
 * acesso, o comentário que não é dela) simplesmente não aparece. Cada nível é uma consulta em lote e uma linha ausente é ignorada,
 * nunca um erro: um item invisível não derruba a caixa.
 */
type AvisoDaEquipeResolvido = { aviso_id: string; tarefa_id: string; subtarefa_id: string | null; titulo: string; cobravel: boolean };

async function resolverAvisosDaEquipe(tx: Prisma.TransactionClient, ids: string[]) {
  if (ids.length === 0) return [];
  return tx.$queryRaw<AvisoDaEquipeResolvido[]>`SELECT * FROM resolver_avisos_atraso_na_equipe(${ids}::text[])`;
}

function rotaDoAvisoDaEquipe(alvo: AvisoDaEquipeResolvido) {
  const caminho = `/minhas-tarefas/${alvo.tarefa_id}`;
  return alvo.subtarefa_id ? `${caminho}?subtarefa=${alvo.subtarefa_id}#subtarefa-${alvo.subtarefa_id}` : caminho;
}

async function anexarContexto(tx: Prisma.TransactionClient, perfil: Perfil, avisos: Notificacao[]): Promise<AvisoComContexto[]> {
  const ids = (tipo: AlvoAviso) => [...new Set(avisos.filter((a) => a.alvoTipo === tipo && a.alvoId).map((a) => a.alvoId as string))];
  const idsSubtarefa = ids("SUBTAREFA");
  const subtarefas = idsSubtarefa.length > 0
    ? await tx.subtarefa.findMany({ where: { id: { in: idsSubtarefa } }, select: { id: true, tarefaId: true, status: true, ativo: true } })
    : [];
  const idsTarefa = [...new Set([...ids("TAREFA"), ...subtarefas.map((s) => s.tarefaId)])];
  const tarefas = idsTarefa.length > 0
    ? await tx.tarefa.findMany({ where: { id: { in: idsTarefa } }, select: { id: true, projetoId: true, status: true, ativo: true } })
    : [];
  const idsProjeto = [...new Set([...ids("PROJETO"), ...tarefas.map((t) => t.projetoId)])];
  const projetos = idsProjeto.length > 0
    ? await tx.projeto.findMany({ where: { id: { in: idsProjeto } }, select: { id: true, nome: true, clienteId: true } })
    : [];
  const idsCliente = [...new Set(projetos.map((p) => p.clienteId))];
  const clientes = idsCliente.length > 0
    ? await tx.cliente.findMany({ where: { id: { in: idsCliente } }, select: { id: true, razaoSocial: true } })
    : [];

  const veComentario = perfilVeTrechoDoComentario(perfil);
  const idsComentario = veComentario
    ? [...new Set(avisos.filter((a) => a.evento === "NOVO_COMENTARIO" && a.entidadeId).map((a) => a.entidadeId as string))]
    : [];
  const comentarios = idsComentario.length > 0
    ? await tx.comentario.findMany({ where: { id: { in: idsComentario } }, select: { id: true, texto: true } })
    : [];
  const idsPedido = veComentario
    ? [...new Set(avisos.filter((a) => a.evento === "CONCLUSAO_SOLICITADA" && a.entidadeId).map((a) => a.entidadeId as string))]
    : [];
  const pedidosPendentes = idsPedido.length > 0
    ? await tx.solicitacaoConclusao.findMany({
      where: { id: { in: idsPedido }, status: "PENDENTE", quantidadeArquivos: { gt: 0 } },
      select: { id: true },
    })
    : [];

  // Motivo da rejeição: lido do pedido na hora, como o trecho do comentário. Quem pediu lê o próprio pedido pelo RLS.
  const idsRejeitados = [...new Set(avisos.filter((a) => resultadoDaConclusao(a.evento, a.dedupeKey) === "rejeitada" && a.entidadeId).map((a) => a.entidadeId as string))];
  const decisoes = idsRejeitados.length > 0
    ? await tx.solicitacaoConclusao.findMany({ where: { id: { in: idsRejeitados } }, select: { id: true, comentarioDecisao: true } })
    : [];
  const motivoDoPedido = new Map(decisoes.map((d) => [d.id, d.comentarioDecisao]));

  const tarefaPorId = new Map(tarefas.map((t) => [t.id, t]));
  const tarefaDaSubtarefa = new Map(subtarefas.map((s) => [s.id, s.tarefaId]));
  const subtarefaPorId = new Map(subtarefas.map((s) => [s.id, s]));
  const tarefaAberta = (id: string | undefined) => {
    const tarefa = id ? tarefaPorId.get(id) : undefined;
    return Boolean(tarefa?.ativo && tarefa.status !== "CONCLUIDO" && tarefa.status !== "CANCELADO");
  };
  /**
   * O botão só aparece na escalada, para a administração, e enquanto o item segue aberto. Quem pode cobrar, o item em conferência
   * e o limite de 24 horas continuam sendo conferidos pela função `cobrar_responsavel`, no banco, quando o botão é usado.
   */
  const cobrarDoAviso = (aviso: Notificacao): AvisoComContexto["cobrar"] => {
    if (perfil !== "ADMIN" || aviso.evento !== "PRAZO_VENCIDO" || !ehAvisoDeEscalada(aviso.dedupeKey) || !aviso.alvoId) return null;
    if (aviso.alvoTipo === "TAREFA") {
      return tarefaAberta(aviso.alvoId) ? { tarefaId: aviso.alvoId, tipo: "TAREFA", itemId: aviso.alvoId } : null;
    }
    if (aviso.alvoTipo === "SUBTAREFA") {
      const subtarefa = subtarefaPorId.get(aviso.alvoId);
      if (!subtarefa?.ativo || !subtarefaAberta(subtarefa.status) || !tarefaAberta(subtarefa.tarefaId)) return null;
      return { tarefaId: subtarefa.tarefaId, tipo: "SUBTAREFA", itemId: subtarefa.id };
    }
    return null;
  };
  const projetoPorId = new Map(projetos.map((p) => [p.id, p]));
  const clientePorId = new Map(clientes.map((c) => [c.id, c.razaoSocial]));
  const textoDoComentario = new Map(comentarios.map((c) => [c.id, c.texto]));
  const pedidosComArquivos = new Set(pedidosPendentes.map((p) => p.id));
  const avisosDaEquipe = new Map((await resolverAvisosDaEquipe(tx, avisos.filter((a) => a.evento === "ATRASO_NA_EQUIPE").map((a) => a.id)))
    .map((aviso) => [aviso.aviso_id, aviso]));

  return avisos.map((aviso) => {
    const projetoId = aviso.alvoTipo === "PROJETO" ? aviso.alvoId
      : aviso.alvoTipo === "TAREFA" ? (aviso.alvoId ? tarefaPorId.get(aviso.alvoId)?.projetoId : undefined)
      : aviso.alvoTipo === "SUBTAREFA" ? tarefaPorId.get(tarefaDaSubtarefa.get(aviso.alvoId ?? "") ?? "")?.projetoId
      : undefined;
    const projeto = projetoId ? projetoPorId.get(projetoId) : undefined;
    const texto = aviso.evento === "NOVO_COMENTARIO" && aviso.entidadeId ? textoDoComentario.get(aviso.entidadeId) : undefined;
    const resultado = resultadoDaConclusao(aviso.evento, aviso.dedupeKey);
    const daEquipe = aviso.evento === "ATRASO_NA_EQUIPE";
    const alvoDaEquipe = avisosDaEquipe.get(aviso.id);
    const cobrancaDaEquipe = alvoDaEquipe?.cobravel ? {
      tarefaId: alvoDaEquipe.tarefa_id,
      tipo: alvoDaEquipe.subtarefa_id ? "SUBTAREFA" as const : "TAREFA" as const,
      itemId: alvoDaEquipe.subtarefa_id ?? alvoDaEquipe.tarefa_id,
      avisoId: aviso.id,
    } : null;
    return {
      ...aviso,
      titulo: alvoDaEquipe ? `Atraso na equipe · ${alvoDaEquipe.titulo}` : aviso.titulo,
      url: daEquipe ? (alvoDaEquipe ? rotaDoAvisoDaEquipe(alvoDaEquipe) : null) : aviso.url,
      contexto: daEquipe && !alvoDaEquipe ? null : linhaDeContexto(projeto ? clientePorId.get(projeto.clienteId) : null, projeto?.nome),
      trecho: texto ? cortarTrecho(texto) : null,
      rotuloAcao: rotuloDoBotaoDoAviso({
        evento: aviso.evento,
        perfil,
        pedidoPendenteComArquivos: Boolean(aviso.entidadeId && pedidosComArquivos.has(aviso.entidadeId)),
      }),
      cobrar: daEquipe ? cobrancaDaEquipe : cobrarDoAviso(aviso),
      resultado,
      motivo: resultado === "rejeitada" && aviso.entidadeId ? motivoDoPedido.get(aviso.entidadeId)?.trim() || null : null,
    };
  });
}

/**
 * Abre um aviso próprio e marca como lido. Para o externo, o alvo do aviso de subtarefa é conferido com a atribuição atual,
 * inclusive quando um aviso antigo guardava só a rota da tarefa. Sem destino acessível, a rota volta à caixa.
 */
export async function abrirNotificacao(ctx: ContextoUsuario, id: string): Promise<string | null> {
  return comContextoDeUsuario(ctx, async (tx) => {
    const aviso = await tx.notificacao.findFirst({
      where: { id, usuarioId: ctx.usuarioId },
      select: { url: true, evento: true, alvoTipo: true, alvoId: true, entidadeId: true },
    });
    if (!aviso) return null;
    await tx.notificacao.updateMany({ where: { id, usuarioId: ctx.usuarioId }, data: { lida: true } });
    if (aviso.evento === "ATRASO_NA_EQUIPE") {
      const [alvo] = await resolverAvisosDaEquipe(tx, [id]);
      return alvo ? rotaDoAvisoDaEquipe(alvo) : null;
    }
    if (ctx.perfil === "ADMIN_EXTERNO" && aviso.alvoTipo === "SUBTAREFA" && aviso.alvoId) {
      const usuario = await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { pessoaEnvolvidaId: true } });
      const subtarefa = await tx.subtarefa.findFirst({
        where: {
          id: aviso.alvoId, ativo: true, tarefa: { ativo: true, projeto: { ativo: true, cliente: { ativo: true } } },
          OR: [{ atribuidoAUsuarioId: ctx.usuarioId }, ...(usuario?.pessoaEnvolvidaId ? [{ atribuidoAId: usuario.pessoaEnvolvidaId }] : [])],
        },
        select: { id: true, tarefaId: true },
      });
      if (!subtarefa) return null;
      if (aviso.evento === "MENSAGEM_ITEM") return rotaDaConversa(ctx.perfil, subtarefa.tarefaId, subtarefa.id);
      if (aviso.evento === "PEDIDO_PRAZO_RESPONDIDO" && aviso.entidadeId) {
        return rotaPedidoPrazo(ctx.perfil, subtarefa.tarefaId, subtarefa.id, aviso.entidadeId);
      }
      return rotaDaSubtarefaNoAviso(subtarefa.tarefaId, subtarefa.id, "/minhas-tarefas");
    }
    return aviso.url;
  });
}

/** Destino final de abertura pela caixa ou pelo aviso em tempo real. */
export async function destinoAoAbrirAviso(ctx: ContextoUsuario, id: string): Promise<string> {
  const url = await abrirNotificacao(ctx, id).catch(() => null);
  return destinoDoAviso(url, rotaCentralNotificacoes(ctx.perfil));
}

/** Os últimos 50 avisos próprios dos últimos 90 dias, com contexto. Os mais antigos não somem: só saem da caixa (RF-039). */
export async function listarNotificacoes(ctx: ContextoUsuario, agora: Date = new Date()) {
  const desde = inicioDaJanelaDosAvisos(agora);
  // A lista e o contador são consultados em paralelo e ambos ficam restritos ao usuário da sessão e à janela.
  return comContextoDeUsuario(ctx, async (tx) => {
    const [brutos, naoLidas] = await Promise.all([
      tx.notificacao.findMany({ where: { usuarioId: ctx.usuarioId, criadaEm: { gte: desde } }, orderBy: { criadaEm: "desc" }, take: 50 }),
      tx.notificacao.count({ where: { usuarioId: ctx.usuarioId, lida: false, criadaEm: { gte: desde } } }),
    ]);
    return { itens: await anexarContexto(tx, ctx.perfil, brutos), naoLidas };
  });
}

/** Retorna somente a quantidade de avisos não lidos do usuário atual (na janela de 90 dias), para o menu lateral. */
export async function contarNotificacoesNaoLidas(ctx: ContextoUsuario, agora: Date = new Date()) {
  return comContextoDeUsuario(ctx, (tx) =>
    tx.notificacao.count({ where: { usuarioId: ctx.usuarioId, lida: false, criadaEm: { gte: inicioDaJanelaDosAvisos(agora) } } }),
  );
}

/** Obtém somente os campos usados no toast de uma notificação própria ainda não lida. */
export async function buscarNotificacaoNaoLidaParaToast(ctx: ContextoUsuario, id: string) {
  return comContextoDeUsuario(ctx, (tx) => tx.notificacao.findFirst({
    where: { id, usuarioId: ctx.usuarioId, lida: false },
    select: { id: true, evento: true, titulo: true, mensagem: true, url: true, criadaEm: true },
  }));
}

/** Recupera notificações próprias não lidas criadas desde a última entrega SSE. */
export async function listarNotificacoesNaoLidasDesde(ctx: ContextoUsuario, desde: Date) {
  return comContextoDeUsuario(ctx, (tx) => tx.notificacao.findMany({
    where: { usuarioId: ctx.usuarioId, lida: false, criadaEm: { gte: desde } },
    orderBy: { criadaEm: "asc" },
    take: 50,
    select: { id: true, evento: true, titulo: true, mensagem: true, url: true, criadaEm: true },
  }));
}

export async function marcarNotificacaoLida(ctx: ContextoUsuario, id: string) {
  // O filtro composto impede marcar como lida uma notificação pertencente a outra conta.
  return comContextoDeUsuario(ctx, (tx) => tx.notificacao.updateMany({ where: { id, usuarioId: ctx.usuarioId }, data: { lida: true } }));
}

/** Desfaz a leitura de um aviso próprio, para a pessoa lembrar de voltar a ele. */
export async function marcarNotificacaoNaoLida(ctx: ContextoUsuario, id: string) {
  // O filtro composto impede alterar uma notificação pertencente a outra conta.
  return comContextoDeUsuario(ctx, (tx) => tx.notificacao.updateMany({ where: { id, usuarioId: ctx.usuarioId }, data: { lida: false } }));
}

export async function marcarTodasNotificacoesLidas(ctx: ContextoUsuario) {
  // Atualiza somente notificações não lidas do usuário atual.
  return comContextoDeUsuario(ctx, (tx) => tx.notificacao.updateMany({ where: { usuarioId: ctx.usuarioId, lida: false }, data: { lida: true } }));
}

export async function listarPreferenciasNotificacao(ctx: ContextoUsuario) {
  // A matriz de preferências é administrada centralmente.
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  return comContextoDeUsuario(ctx, (tx) => tx.preferenciaNotificacao.findMany({ orderBy: [{ perfil: "asc" }, { evento: "asc" }] }));
}

export async function atualizarPreferenciaNotificacao(ctx: ContextoUsuario, perfil: "ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO" | "CLIENTE", evento: EventoNotificacao, canais: { email: boolean; inApp: boolean }) {
  // O servidor repete a checagem de ADMIN e atualiza o par único perfil/evento.
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  return comContextoDeUsuario(ctx, (tx) => tx.preferenciaNotificacao.update({ where: { perfil_evento: { perfil, evento } }, data: canais }));
}

/**
 * Fase 6.3: salva a tabela única de Configurações de uma vez. Os pares perfil × aviso vêm da lista única, nunca do formulário:
 * o formulário só diz quais caixas estão marcadas (caixa desmarcada não é enviada). Par que não se aplica não é tocado.
 */
export async function atualizarPreferenciasNotificacao(ctx: ContextoUsuario, marcados: ReadonlySet<string>) {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  const pares = PERFIS_DE_AVISO.flatMap((perfil) => avisosDoPerfil(perfil)
    .map((evento) => ({
      perfil, evento,
      email: marcados.has(campoDaPreferencia("email", perfil, evento)),
      inApp: !AVISOS[evento].somenteEmail && marcados.has(campoDaPreferencia("inApp", perfil, evento)),
    })));
  return comContextoDeUsuario(ctx, async (tx) => {
    for (const { perfil, evento, email, inApp } of pares) {
      await tx.preferenciaNotificacao.update({ where: { perfil_evento: { perfil, evento } }, data: { email, inApp } });
    }
    return pares.length;
  });
}

export type AvisoQueVoceRecebe = { evento: EventoNotificacao; rotulo: string; descricao: string; email: boolean; inApp: boolean };

/**
 * "Avisos que você recebe" (Meu perfil, Fase 6.3): o que a administração configurou para o perfil da pessoa, só leitura. Lido sob
 * o RLS de quem abre, que só deixa ler as preferências do próprio perfil. Para o cliente, sem caixa de avisos, `inApp` é falso.
 */
export async function listarAvisosQueVoceRecebe(ctx: ContextoUsuario): Promise<{ avisos: AvisoQueVoceRecebe[]; mostraSistema: boolean }> {
  const preferencias = await comContextoDeUsuario(ctx, (tx) => tx.preferenciaNotificacao.findMany({ where: { perfil: ctx.perfil } }));
  const porEvento = new Map(preferencias.map((preferencia) => [preferencia.evento, preferencia]));
  const mostraSistema = perfilTemCaixaDeAvisos(ctx.perfil);
  const avisos = avisosDoPerfil(ctx.perfil).map((evento) => ({
    evento,
    rotulo: AVISOS[evento].rotulo,
    descricao: AVISOS[evento].descricao,
    email: porEvento.get(evento)?.email ?? false,
    inApp: mostraSistema && !AVISOS[evento].somenteEmail && (porEvento.get(evento)?.inApp ?? false),
  }));
  return { avisos, mostraSistema };
}

export type ConfiguracaoDaReguaNaTela = ConfiguracaoDaRegua & { horarioEnvio: number };

/** A régua de avisos como a tela de Configurações mostra, lida sob o RLS de quem abre (só a administração vê a linha). */
export async function buscarConfiguracaoDaRegua(ctx: ContextoUsuario): Promise<ConfiguracaoDaReguaNaTela> {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  const configuracao = await comContextoDeUsuario(ctx, (tx) => tx.configuracaoNotificacao.findUnique({ where: { id: 1 } }));
  return {
    antecedenciaPadrao: configuracao?.diasAntecedenciaPadrao ?? REGUA_PADRAO.antecedenciaPadrao,
    lembreteVespera: configuracao?.lembreteVespera ?? REGUA_PADRAO.lembreteVespera,
    avisoAtrasoACadaDias: configuracao?.avisoAtrasoACadaDias ?? REGUA_PADRAO.avisoAtrasoACadaDias,
    escalarAdminAposDias: configuracao?.escalarAdminAposDias ?? REGUA_PADRAO.escalarAdminAposDias,
    horarioEnvio: configuracao?.horarioEnvio ?? 8,
  };
}

/** Salva a régua (Fase 6.1). Só a administração; o servidor repete os limites da tela, e o banco, os da CHECK. */
export async function atualizarConfiguracaoDaRegua(ctx: ContextoUsuario, dados: ConfiguracaoDaReguaNaTela) {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  const erro = validarConfiguracaoDaRegua(dados);
  if (erro) throw new Error(erro);
  return comContextoDeUsuario(ctx, (tx) => tx.configuracaoNotificacao.update({
    where: { id: 1 },
    data: {
      diasAntecedenciaPadrao: dados.antecedenciaPadrao,
      lembreteVespera: dados.lembreteVespera,
      avisoAtrasoACadaDias: dados.avisoAtrasoACadaDias,
      escalarAdminAposDias: dados.escalarAdminAposDias,
      horarioEnvio: dados.horarioEnvio,
    },
  }));
}

/**
 * "Menções e comentários" do Painel do colaborador interno: os avisos de comentário (menção ou comentário novo) ainda não lidos,
 * do mais novo para o mais antigo, sem a confirmação que o próprio autor recebe ao mencionar alguém.
 */
export async function listarComentariosNaoLidos(ctx: ContextoUsuario, limite = 3, agora: Date = new Date()) {
  return comContextoDeUsuario(ctx, async (tx) => {
    const filtro = {
      usuarioId: ctx.usuarioId, lida: false, evento: EventoNotificacao.NOVO_COMENTARIO,
      criadaEm: { gte: inicioDaJanelaDosAvisos(agora) }, NOT: { titulo: "Menção enviada em comentário" },
    };
    const [brutos, total] = await Promise.all([
      tx.notificacao.findMany({ where: filtro, orderBy: { criadaEm: "desc" }, take: limite }),
      tx.notificacao.count({ where: filtro }),
    ]);
    return { itens: await anexarContexto(tx, ctx.perfil, brutos), total };
  });
}
