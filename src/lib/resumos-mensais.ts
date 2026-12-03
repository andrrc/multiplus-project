import type { Prisma, ResumoMensal } from "@prisma/client";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { enviarEmail } from "@/lib/email";
import { renderTemplateResumoMensal, tituloResumoMensal } from "@/lib/email-templates";
import { projetosAtivosDoCliente } from "@/lib/portal-cliente";
import { prisma } from "@/lib/prisma";
import { comContextoDeUsuario } from "@/lib/prisma-app";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import type { DadosResumoMensal, JanelaResumoMensal } from "@/lib/resumo-mensal-regras";

const dataCivil = (data: Date) => data.toISOString().slice(0, 10);

async function montarResumo(clienteId: string, usuarioId: string, janela: JanelaResumoMensal, agora: Date): Promise<DadosResumoMensal | null> {
  // Projetos, tarefas e nome da empresa são consultados com o mesmo escopo e RLS do portal.
  const visao = await comContextoDeUsuario({ usuarioId, perfil: "CLIENTE" }, async (tx) => {
    const cliente = await tx.cliente.findFirst({
      where: { id: clienteId, ativo: true, usuarios: { some: { id: usuarioId, ativo: true, perfil: "CLIENTE" } } },
      select: { razaoSocial: true },
    });
    if (!cliente) return null;
    const projetos = await tx.projeto.findMany({
      where: projetosAtivosDoCliente(clienteId),
      select: {
        nome: true, status: true, dataPrevistaConclusao: true,
        tarefas: {
          where: { ativo: true },
          select: { id: true, nome: true, status: true, prazo: true, ativo: true },
          orderBy: [{ nome: "asc" }, { id: "asc" }],
        },
      },
      orderBy: [{ nome: "asc" }, { id: "asc" }],
    });
    return { empresa: cliente.razaoSocial, projetos };
  });
  if (!visao) return null;

  // O histórico é interno. O job consulta somente a data de conclusão dos IDs já visíveis ao cliente.
  const ids = visao.projetos.flatMap(({ tarefas }) => tarefas.filter((tarefa) => tarefa.status === "CONCLUIDO").map(({ id }) => id));
  const datas = new Map<string, Date>();
  if (ids.length > 0) {
    const intervalo = { gte: janela.limiteInferiorDosEventos, lte: agora };
    const [historico, aprovacoes] = await Promise.all([
      prisma.historicoItem.groupBy({
        by: ["tarefaId"],
        where: { tarefaId: { in: ids }, evento: "STATUS", depois: "Concluído", criadoEm: intervalo },
        _max: { criadoEm: true },
      }),
      prisma.solicitacaoConclusao.groupBy({
        by: ["tarefaId"],
        where: { tarefaId: { in: ids }, status: "APROVADA", decididoEm: intervalo },
        _max: { decididoEm: true },
      }),
    ]);
    // A aprovação fornece a data de entregas anteriores à implantação do histórico automático.
    for (const { tarefaId, _max } of historico) {
      if (tarefaId && _max.criadoEm) datas.set(tarefaId, _max.criadoEm);
    }
    for (const { tarefaId, _max } of aprovacoes) {
      if (tarefaId && _max.decididoEm && !datas.has(tarefaId)) datas.set(tarefaId, _max.decididoEm);
    }
  }

  const dados: DadosResumoMensal = {
    empresa: visao.empresa,
    mes: dataCivil(janela.mes),
    projetos: [],
    entregas: [],
    vencimentos: [],
  };
  const vencimento = (projeto: string, tarefa: string | null, data: Date | null) => {
    if (data && data >= janela.diaDoEnvio && data < janela.fimDaJanelaDePrazos) {
      dados.vencimentos.push({ projeto, tarefa, data: dataCivil(data) });
    }
  };
  for (const projeto of visao.projetos) {
    const { concluidas, total } = calcularPercentualConclusao(projeto.tarefas);
    dados.projetos.push({ nome: projeto.nome, status: projeto.status, concluidas, total });
    const projetoAberto = projeto.status === "A_INICIAR" || projeto.status === "EM_ANDAMENTO";
    if (projetoAberto) vencimento(projeto.nome, null, projeto.dataPrevistaConclusao);
    for (const tarefa of projeto.tarefas) {
      const concluidaEm = datas.get(tarefa.id);
      if (concluidaEm) {
        const dia = new Date(dataDeHojeEmSaoPaulo(concluidaEm));
        if (dia >= janela.mes && dia < janela.inicioDoMesAtual) {
          dados.entregas.push({ projeto: projeto.nome, tarefa: tarefa.nome, data: dataCivil(dia) });
        }
      }
      if (projetoAberto && tarefa.status !== "CONCLUIDO" && tarefa.status !== "CANCELADO") {
        vencimento(projeto.nome, tarefa.nome, tarefa.prazo);
      }
    }
  }
  dados.entregas.sort((a, b) => a.data.localeCompare(b.data));
  dados.vencimentos.sort((a, b) => a.data.localeCompare(b.data));
  return dados;
}

async function obterResumo(clienteId: string, usuarioId: string, janela: JanelaResumoMensal, agora: Date) {
  const where = { clienteId_mes: { clienteId, mes: janela.mes } };
  const existente = await prisma.resumoMensal.findUnique({ where });
  if (existente) return existente;
  const dados = await montarResumo(clienteId, usuarioId, janela, agora);
  if (!dados) return null;
  await prisma.resumoMensal.createMany({ data: { clienteId, mes: janela.mes, dados }, skipDuplicates: true });
  return prisma.resumoMensal.findUniqueOrThrow({ where });
}

async function entregarResumo(resumo: ResumoMensal, usuarioId: string, perfil: "ADMIN" | "CLIENTE") {
  const clienteId = resumo.clienteId;
  // Confere a conta e o vínculo atuais antes de cada tentativa, inclusive nas repetições do cron.
  const usuario = await prisma.usuario.findFirst({
    where: { id: usuarioId, ativo: true, perfil, ...(perfil === "CLIENTE" ? { clienteId, cliente: { ativo: true } } : {}) },
    select: { email: true },
  });
  if (!usuario) return { entregue: false, novo: false };
  const chave = { resumoId: resumo.id, usuarioId };
  const envio = await prisma.envioResumoMensal.findUnique({ where: { resumoId_usuarioId: chave } });
  if (envio?.enviadoEm) return { entregue: true, novo: false };

  await prisma.envioResumoMensal.createMany({ data: chave, skipDuplicates: true });
  const dados = resumo.dados as DadosResumoMensal;
  await enviarEmail({
    to: usuario.email,
    subject: tituloResumoMensal(dados.mes),
    html: renderTemplateResumoMensal(dados, perfil),
    // A chave vale também se dois crons correrem juntos ou se o provedor aceitar antes de o banco gravar.
    idempotencyKey: `resumo-mensal/${resumo.id}/${usuarioId}`,
  });
  const enviadoEm = new Date();
  const gravacoes: Prisma.PrismaPromise<Prisma.BatchPayload>[] = [
    prisma.envioResumoMensal.updateMany({ where: { ...chave, enviadoEm: null }, data: { enviadoEm } }),
  ];
  if (perfil === "CLIENTE") {
    gravacoes.push(prisma.resumoMensal.updateMany({ where: { id: resumo.id, enviadoEm: null }, data: { enviadoEm } }));
  }
  const [resultado] = await prisma.$transaction(gravacoes);
  return { entregue: true, novo: resultado.count === 1 };
}

/** O cron chama esta rotina no primeiro dia útil, após o horário configurado. */
export async function executarResumosMensais(janela: JanelaResumoMensal, agora: Date) {
  const metricas = { resumos: 0, emailsEnviados: 0, falhas: 0 };
  const preferencias = await prisma.preferenciaNotificacao.findMany({
    where: { evento: "RESUMO_MENSAL", email: true, perfil: { in: ["CLIENTE", "ADMIN"] } },
    select: { perfil: true },
  });
  const emailsCliente = preferencias.some(({ perfil }) => perfil === "CLIENTE");
  if (emailsCliente) {
    const [clientes, administradores] = await Promise.all([
      prisma.cliente.findMany({
        where: { ativo: true, usuarios: { some: { ativo: true, perfil: "CLIENTE" } } },
        select: { id: true, usuarios: { where: { ativo: true, perfil: "CLIENTE" }, select: { id: true }, orderBy: { id: "asc" } } },
      }),
      preferencias.some(({ perfil }) => perfil === "ADMIN")
        ? prisma.usuario.findMany({ where: { ativo: true, perfil: "ADMIN" }, select: { id: true } })
        : [],
    ]);

    async function tentarEntrega(resumo: ResumoMensal, usuarioId: string, perfil: "ADMIN" | "CLIENTE") {
      try {
        const resultado = await entregarResumo(resumo, usuarioId, perfil);
        if (resultado.novo) metricas.emailsEnviados++;
        return resultado.entregue;
      } catch (erro) {
        metricas.falhas++;
        console.error("[resumo-mensal] falha ao entregar:", erro);
        return false;
      }
    }

    for (const cliente of clientes) {
      try {
        let resumo = null;
        for (const { id } of cliente.usuarios) {
          resumo = await obterResumo(cliente.id, id, janela, agora);
          if (resumo) break;
        }
        if (!resumo) continue;
        let entregueAoCliente = resumo.enviadoEm !== null;
        for (const { id } of cliente.usuarios) {
          if (await tentarEntrega(resumo, id, "CLIENTE")) entregueAoCliente = true;
        }
        if (!entregueAoCliente) continue;
        metricas.resumos++;
        for (const { id } of administradores) await tentarEntrega(resumo, id, "ADMIN");
      } catch (erro) {
        metricas.falhas++;
        console.error("[resumo-mensal] falha ao preparar:", erro);
      }
    }
  }

  if (metricas.falhas === 0) {
    await prisma.configuracaoNotificacao.upsert({
      where: { id: 1 },
      create: { id: 1, ultimoSucessoResumoMensalEm: agora },
      update: { ultimoSucessoResumoMensalEm: agora },
    });
  }
  console.info(JSON.stringify({ evento: "job_resumo_mensal", ...metricas }));
  return metricas;
}
