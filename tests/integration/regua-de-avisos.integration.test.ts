/**
 * Fase 6.1 (docs/analises/fase6-avisos-e-preferencias.md, decisões 1a, 2a, 3a e 5a): régua de avisos de prazo. Primeiro aviso e
 * véspera sem repetir, para tarefa e subtarefa; atraso no 1º dia e a cada N dias; uma escalada à administração com "Cobrar
 * responsável"; o que fica fora da régua; a primeira execução agregada; a configuração só pela administração.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EventoNotificacao } from "@prisma/client";

vi.mock("@/lib/email", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/email")>();
  return { ...mod, enviarEmail: vi.fn(async () => {}) };
});

import { enviarEmail } from "@/lib/email";
import { avisarCobranca, cobrarResponsavel, cobrarResponsavelPorAviso } from "@/lib/cobranca";
import {
  abrirNotificacao, atualizarConfiguracaoDaRegua, buscarConfiguracaoDaRegua, dispararEventoNotificacao, dispararReguaDePrazo, listarNotificacoes,
} from "@/lib/notificacoes";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

let admin: ContextoUsuario;
let interno: ContextoUsuario;
let externo: ContextoUsuario;
let cliente: ContextoUsuario;
let pessoaExterno = "";
let projetoId = "";

/** 09:00 em Brasília do dia dado. */
const dia = (iso: string) => new Date(`${iso}T12:00:00.000Z`);
const data = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** Roda a régua em cada dia do intervalo, como o cron diário faria. */
async function rodarDiariamente(de: string, ate: string) {
  for (let d = data(de); d <= data(ate); d = new Date(d.getTime() + 86_400_000)) {
    await dispararReguaDePrazo(dia(d.toISOString().slice(0, 10)));
  }
}
const avisosDe = (usuarioId: string, evento?: EventoNotificacao) => ownerDb.notificacao.findMany({
  where: { usuarioId, ...(evento ? { evento } : {}) },
  orderBy: { criadaEm: "asc" },
  select: { evento: true, titulo: true, mensagem: true, url: true, alvoTipo: true, alvoId: true, dedupeKey: true },
});
const tarefa = async (nome: string, extra: Record<string, unknown> = {}) =>
  (await ownerDb.tarefa.create({ data: { projetoId, nome, status: "EM_ANDAMENTO", responsavelId: pessoaExterno, ...extra } as never })).id;
const subtarefa = async (tarefaId: string, titulo: string, extra: Record<string, unknown> = {}) =>
  (await ownerDb.subtarefa.create({ data: { tarefaId, titulo, status: "EM_ANDAMENTO", atribuidoAId: pessoaExterno, ...extra } as never })).id;
async function usuario(nome: string, perfil: ContextoUsuario["perfil"], extra: Record<string, unknown> = {}) {
  const { id } = await ownerDb.usuario.create({ data: { nome, perfil, email: `${nome.toLowerCase().replace(/\s+/g, ".")}@regua.teste`, ...extra } });
  return { usuarioId: id, perfil };
}

beforeEach(async () => {
  await ownerDb.registroEnvioPrazo.deleteMany();
  await ownerDb.notificacao.deleteMany();
  await limparFixtures();
  vi.clearAllMocks();
  await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: {
    diasAntecedenciaPadrao: 7, lembreteVespera: true, avisoAtrasoACadaDias: 3, escalarAdminAposDias: 3, horarioEnvio: 8,
    reguaIniciadaEm: new Date("2026-01-01T00:00:00.000Z"),
  } });
  // Só o canal do sistema, para contar os avisos pela tabela.
  await ownerDb.preferenciaNotificacao.updateMany({ where: { evento: { in: ["PRAZO_PROXIMO", "PRAZO_VENCIDO"] }, perfil: { not: "CLIENTE" } }, data: { email: false, inApp: true } });
  await ownerDb.preferenciaNotificacao.updateMany({ where: { evento: { in: ["PRAZO_PROXIMO", "PRAZO_VENCIDO"] }, perfil: "CLIENTE" }, data: { email: false, inApp: false } });

  const empresa = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa da régua", segmento: "Teste", origemContato: "Teste" } });
  projetoId = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto da régua" } })).id;
  pessoaExterno = (await ownerDb.pessoaEnvolvida.create({ data: { clienteId: empresa.id, nome: "Externo da régua", temAcesso: true } })).id;
  [admin, interno, externo, cliente] = await Promise.all([
    usuario("Admin da régua", "ADMIN"),
    usuario("Interno da régua", "ADMIN_INTERNO"),
    usuario("Externo da régua", "ADMIN_EXTERNO", { pessoaEnvolvidaId: pessoaExterno }),
    usuario("Cliente da régua", "CLIENTE", { clienteId: empresa.id }),
  ]);
});

afterAll(async () => {
  await ownerDb.registroEnvioPrazo.deleteMany();
  await ownerDb.notificacao.deleteMany();
  await limparFixtures();
  await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { diasAntecedenciaPadrao: 7, lembreteVespera: true, avisoAtrasoACadaDias: 3, escalarAdminAposDias: 3, horarioEnvio: 8 } });
  await fecharConexoes();
});

describe("atraso na equipe", () => {
  const dataRelativa = (dias: number) => {
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    return new Date(data(hoje).getTime() + dias * 86_400_000);
  };

  it("avisa os internos elegíveis no marco, uma vez por prazo, e revalida o acesso e a cobrança", async () => {
    const coordenador = await usuario("Segundo coordenador", "ADMIN_INTERNO");
    const parcial = await usuario("Interno parcial", "ADMIN_INTERNO");
    const deFora = await usuario("Interno de fora", "ADMIN_INTERNO");
    const responsavel = await usuario("Interno responsável", "ADMIN_INTERNO");
    const anterior = await ownerDb.configuracaoNotificacao.findUniqueOrThrow({ where: { id: 1 } });
    await ownerDb.atribuicao.createMany({ data: [interno, coordenador, responsavel].map((conta) => ({
      usuarioId: conta.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId,
    })) });
    const prazo = dataRelativa(-4);
    const venceAntes = await tarefa("Atraso de antes da ativação", { prazo: dataRelativa(-8) });
    const semConta = await tarefa("Sem conta para receber cobrança", { prazo, responsavelId: null });
    const emConferencia = await tarefa("Em conferência", { prazo });
    const pedido = await ownerDb.solicitacaoConclusao.create({ data: {
      tarefaId: emConferencia, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "Externo",
      statusAnterior: "EM_ANDAMENTO",
    } });
    await ownerDb.arquivoComprovante.create({ data: {
      tarefaId: emConferencia, solicitacaoId: pedido.id, chave: `comprovantes/${pedido.id}/0.jpg`, nomeOriginal: "foto.jpg",
      tipo: "image/jpeg", tamanhoBytes: 1000, enviadoPorId: externo.usuarioId, enviadoPorNome: "Externo",
    } });
    const tarefaId = await tarefa("Entrega em atraso", { prazo, responsavelUsuarioId: responsavel.usuarioId, responsavelId: null });
    const subtarefaId = await subtarefa(tarefaId, "Etapa em atraso", { prazo });
    const atribuicaoParcial = await subtarefa(tarefaId, "Etapa do interno parcial", {
      atribuidoAId: null, atribuidoAUsuarioId: parcial.usuarioId,
    });
    expect(await comoUsuario(parcial, (tx) => tx.subtarefa.findUnique({ where: { id: atribuicaoParcial } }))).not.toBeNull();
    const avisosEquipe = (ctx: ContextoUsuario) => ownerDb.notificacao.findMany({
      where: { usuarioId: ctx.usuarioId, evento: "ATRASO_NA_EQUIPE" },
    });
    const hoje = dia(dataRelativa(0).toISOString().slice(0, 10));
    const ontem = dia(dataRelativa(-1).toISOString().slice(0, 10));
    await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { avisosEquipeDisponiveisDesde: dataRelativa(-1) } });
    try {
      await dispararReguaDePrazo(ontem);
      expect(await avisosEquipe(interno)).toHaveLength(0);
      await dispararReguaDePrazo(hoje);
      await dispararReguaDePrazo(hoje);
      for (const ctx of [interno, coordenador]) {
        expect((await avisosEquipe(ctx)).map((aviso) => aviso.alvoId).sort()).toEqual([tarefaId, subtarefaId].sort());
      }
      expect((await avisosEquipe(responsavel)).map((aviso) => aviso.alvoId)).toEqual([subtarefaId]);
      for (const ctx of [admin, externo, cliente, parcial, deFora]) expect(await avisosEquipe(ctx)).toHaveLength(0);
      expect((await avisosDe(admin.usuarioId, "PRAZO_VENCIDO")).map((aviso) => aviso.alvoId)).toEqual(
        expect.arrayContaining([venceAntes, tarefaId, subtarefaId]),
      );
      expect(await ownerDb.notificacao.count({ where: { evento: "ATRASO_NA_EQUIPE", alvoId: { in: [venceAntes, semConta, emConferencia] } } })).toBe(0);

      const [avisoTarefa] = (await avisosEquipe(interno)).filter((aviso) => aviso.alvoId === tarefaId);
      const [avisoSubtarefa] = (await avisosEquipe(interno)).filter((aviso) => aviso.alvoId === subtarefaId);
      expect(avisoTarefa).toMatchObject({ titulo: "Atraso na equipe", url: "/minhas-notificacoes", lida: false });
      const urlSubtarefa = `/minhas-tarefas/${tarefaId}?subtarefa=${subtarefaId}#subtarefa-${subtarefaId}`;
      expect((await listarNotificacoes(interno)).itens.find((aviso) => aviso.id === avisoSubtarefa.id)).toMatchObject({
        titulo: "Atraso na equipe · Etapa em atraso", url: urlSubtarefa, cobrar: { avisoId: avisoSubtarefa.id, itemId: subtarefaId },
      });
      await expect(abrirNotificacao(coordenador, avisoSubtarefa.id)).resolves.toBeNull();
      await expect(abrirNotificacao(interno, avisoSubtarefa.id)).resolves.toBe(urlSubtarefa);
      await expect(cobrarResponsavelPorAviso(coordenador, avisoTarefa.id)).rejects.toThrow("Este aviso não permite cobrar o responsável.");

      const cobrados = await cobrarResponsavelPorAviso(interno, avisoTarefa.id);
      expect(cobrados).toMatchObject([{ destinatario_id: responsavel.usuarioId }]);
      await avisarCobranca(cobrados, tarefaId);
      expect(await ownerDb.notificacao.findUnique({ where: { id: avisoTarefa.id } })).toMatchObject({ lida: true });
      expect(await avisosDe(responsavel.usuarioId, "COBRANCA")).toHaveLength(1);
      const [avisoDoCoordenador] = (await avisosEquipe(coordenador)).filter((aviso) => aviso.alvoId === tarefaId);
      await expect(cobrarResponsavelPorAviso(coordenador, avisoDoCoordenador.id)).rejects.toThrow(/24 horas/);
      await expect(cobrarResponsavel(admin, "TAREFA", tarefaId)).rejects.toThrow(/24 horas/);
      expect(await ownerDb.notificacao.findUnique({ where: { id: avisoDoCoordenador.id } })).toMatchObject({ lida: false });

      await ownerDb.subtarefa.update({ where: { id: subtarefaId }, data: { prazo: ontem, atribuidoAUsuarioId: interno.usuarioId, atribuidoAId: null } });
      expect((await listarNotificacoes(interno)).itens.find((aviso) => aviso.id === avisoSubtarefa.id)?.cobrar).toBeNull();
      await expect(cobrarResponsavelPorAviso(interno, avisoSubtarefa.id)).rejects.toThrow("Este aviso não permite cobrar o responsável.");
      await ownerDb.atribuicao.deleteMany({ where: { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoId } });
      expect((await listarNotificacoes(interno)).itens.find((aviso) => aviso.id === avisoTarefa.id)).toMatchObject({
        titulo: "Atraso na equipe", url: null, contexto: null, cobrar: null,
      });
      await expect(abrirNotificacao(interno, avisoTarefa.id)).resolves.toBeNull();
    } finally {
      await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { avisosEquipeDisponiveisDesde: anterior.avisosEquipeDisponiveisDesde } });
    }
  });
});

describe("prazo próximo: primeiro aviso e véspera", () => {
  it("tarefa e subtarefa recebem cada aviso uma vez, com a antecedência da tarefa", async () => {
    const tarefaId = await tarefa("Licença de operação", { prazo: data("2026-10-10"), diasAntecedencia: 5 });
    const subtarefaId = await subtarefa(tarefaId, "Coletar amostras", { prazo: data("2026-10-09") });

    // Até 09/10: no dia do prazo a subtarefa não recebe nada, e ainda não há atraso.
    await rodarDiariamente("2026-10-01", "2026-10-09");

    expect(await avisosDe(externo.usuarioId)).toEqual([
      expect.objectContaining({ titulo: "Prazo próximo: Coletar amostras", mensagem: "A subtarefa vence em 09/10/2026.", alvoTipo: "SUBTAREFA", alvoId: subtarefaId }),
      expect.objectContaining({ titulo: "Prazo próximo: Licença de operação", mensagem: "A tarefa vence em 10/10/2026.", alvoTipo: "TAREFA", alvoId: tarefaId }),
      expect.objectContaining({ titulo: "Vence amanhã: Coletar amostras", mensagem: "A subtarefa vence amanhã, 09/10/2026." }),
      expect.objectContaining({ titulo: "Vence amanhã: Licença de operação", mensagem: "A tarefa vence amanhã, 10/10/2026." }),
    ]);
    // O externo abre o item pela rota dele; a administração não recebe nada enquanto há responsável com conta.
    const [daSubtarefa] = await avisosDe(externo.usuarioId);
    expect(daSubtarefa.url).toBe(`/minhas-tarefas/${tarefaId}?subtarefa=${subtarefaId}#subtarefa-${subtarefaId}`);
    expect(await avisosDe(admin.usuarioId)).toEqual([]);
  });

  it("subtarefa sem antecedência própria usa a padrão; sem lembrete, a véspera vira o primeiro aviso", async () => {
    await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { diasAntecedenciaPadrao: 3, lembreteVespera: false } });
    const tarefaId = await tarefa("Relatório anual", { prazo: data("2026-12-31") });
    await subtarefa(tarefaId, "Separar notas", { prazo: data("2026-10-05") });
    await subtarefa(tarefaId, "Assinar", { prazo: data("2026-10-02") });

    await rodarDiariamente("2026-10-01", "2026-10-05");

    expect((await avisosDe(externo.usuarioId, "PRAZO_PROXIMO")).map((a) => a.titulo)).toEqual([
      "Prazo próximo: Assinar", // entrou na janela já na véspera
      "Prazo próximo: Separar notas", // 3 dias antes, em 02/10
    ]);
  });

  it("sem responsável com conta, o aviso vai à administração", async () => {
    await tarefa("Sem responsável", { prazo: data("2026-10-03"), responsavelId: null });
    await dispararReguaDePrazo(dia("2026-10-01"));
    expect((await avisosDe(admin.usuarioId)).map((a) => a.titulo)).toEqual(["Prazo próximo: Sem responsável"]);
  });
});

describe("prazo vencido: atraso e escalada", () => {
  it("avisa o responsável no 1º dia de atraso e a cada 3 dias, e escala à administração uma vez, depois de 3 dias", async () => {
    const tarefaId = await tarefa("Outorga", { prazo: data("2026-10-01") });

    await rodarDiariamente("2026-10-01", "2026-10-12");

    expect((await avisosDe(externo.usuarioId, "PRAZO_VENCIDO")).map((a) => a.mensagem)).toEqual([
      "A tarefa venceu em 01/10/2026 e está atrasada há 1 dia.",
      "A tarefa venceu em 01/10/2026 e está atrasada há 4 dias.",
      "A tarefa venceu em 01/10/2026 e está atrasada há 7 dias.",
      "A tarefa venceu em 01/10/2026 e está atrasada há 10 dias.",
    ]);
    expect(await avisosDe(admin.usuarioId)).toEqual([expect.objectContaining({
      evento: "PRAZO_VENCIDO",
      titulo: "Atrasada há 4 dias: Outorga",
      mensagem: "A tarefa venceu em 01/10/2026. Responsável: Externo da régua.",
      url: `/tarefas/${tarefaId}`,
    })]);
    // Nem o interno nem o cliente recebem atraso ou escalada.
    expect(await avisosDe(interno.usuarioId)).toEqual([]);
    expect(await avisosDe(cliente.usuarioId)).toEqual([]);
  });

  it("prorrogar o prazo recomeça a régua do item", async () => {
    const tarefaId = await tarefa("Prorrogada", { prazo: data("2026-10-01") });
    await dispararReguaDePrazo(dia("2026-10-03"));
    await ownerDb.tarefa.update({ where: { id: tarefaId }, data: { prazo: data("2026-10-04") } });
    await dispararReguaDePrazo(dia("2026-10-03"));
    expect((await avisosDe(externo.usuarioId)).map((a) => a.titulo)).toEqual(["Prazo vencido: Prorrogada", "Vence amanhã: Prorrogada"]);
  });

  it("não escala quando a própria administração responde ou não há responsável com conta", async () => {
    await tarefa("Da administração", { prazo: data("2026-10-01"), responsavelId: null, responsavelUsuarioId: admin.usuarioId });
    await tarefa("De ninguém", { prazo: data("2026-10-01"), responsavelId: null });
    await dispararReguaDePrazo(dia("2026-10-06"));
    const recebidos = await avisosDe(admin.usuarioId);
    expect(recebidos.map((a) => a.titulo).sort()).toEqual(["Prazo vencido: Da administração", "Prazo vencido: De ninguém"]);
    expect(recebidos.filter((a) => a.dedupeKey?.startsWith("escalada"))).toEqual([]);
  });

  it("fica fora: em conferência, fechado, desativado, de projeto desativado e subtarefa de tarefa fechada", async () => {
    const emConferencia = await tarefa("Em conferência", { prazo: data("2026-10-01"), comprovanteExigido: true, comprovanteQuantidade: 1 });
    const pedido = await ownerDb.solicitacaoConclusao.create({ data: { tarefaId: emConferencia, solicitadoPorId: externo.usuarioId, solicitadoPorNome: "Externo da régua", statusAnterior: "EM_ANDAMENTO" } });
    await ownerDb.arquivoComprovante.create({ data: { tarefaId: emConferencia, solicitacaoId: pedido.id, chave: `comprovantes/${pedido.id}/0.jpg`, nomeOriginal: "foto.jpg", tipo: "image/jpeg", tamanhoBytes: 1000, enviadoPorId: externo.usuarioId, enviadoPorNome: "Externo da régua" } });
    await tarefa("Concluída", { prazo: data("2026-10-01"), status: "CONCLUIDO" });
    await tarefa("Desativada", { prazo: data("2026-10-01"), ativo: false });
    const fechada = await tarefa("Fechada", { prazo: data("2026-12-31"), status: "CANCELADO" });
    await subtarefa(fechada, "Aberta em tarefa fechada", { prazo: data("2026-10-01") });
    const aberta = await tarefa("Aberta sem prazo");
    await subtarefa(aberta, "Subtarefa concluída", { prazo: data("2026-10-01"), status: "CONCLUIDO" });
    await subtarefa(aberta, "Subtarefa desativada", { prazo: data("2026-10-01"), ativo: false });
    const outroProjeto = await ownerDb.projeto.create({ data: { clienteId: (await ownerDb.projeto.findUniqueOrThrow({ where: { id: projetoId } })).clienteId, nome: "Projeto desativado", ativo: false } });
    await ownerDb.tarefa.create({ data: { projetoId: outroProjeto.id, nome: "De projeto desativado", prazo: data("2026-10-01"), status: "EM_ANDAMENTO", responsavelId: pessoaExterno } });

    const resultado = await dispararReguaDePrazo(dia("2026-10-06"));

    expect(resultado.encontradas).toBe(0);
    expect(await ownerDb.notificacao.count()).toBe(0);
  });

  it("primeira execução: as escaladas viram um aviso só, e cada item não é escalado de novo depois", async () => {
    await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { reguaIniciadaEm: null } });
    await tarefa("Antiga A", { prazo: data("2026-10-01") });
    const antigaB = await tarefa("Antiga B", { prazo: data("2026-10-01") });
    await subtarefa(antigaB, "Antiga C", { prazo: data("2026-10-05") }); // 1 dia de atraso: só o aviso ao responsável

    await dispararReguaDePrazo(dia("2026-10-06"));

    expect(await avisosDe(admin.usuarioId)).toEqual([expect.objectContaining({
      evento: "PRAZO_VENCIDO", titulo: "2 itens atrasados há mais de 3 dias", url: "/tarefas?situacao=atrasado", alvoTipo: null,
    })]);
    expect(await avisosDe(externo.usuarioId, "PRAZO_VENCIDO")).toHaveLength(3);
    expect((await ownerDb.configuracaoNotificacao.findUniqueOrThrow({ where: { id: 1 } })).reguaIniciadaEm).not.toBeNull();

    // Nos dias seguintes, os dois itens antigos não geram escalada própria; o novo atraso de C escala normalmente.
    await rodarDiariamente("2026-10-07", "2026-10-10");
    expect((await avisosDe(admin.usuarioId)).map((a) => a.titulo)).toEqual([
      "2 itens atrasados há mais de 3 dias",
      "Atrasada há 4 dias: Antiga C",
    ]);
  });
});

describe("Cobrar responsável no aviso de escalada", () => {
  it("só a escalada, para a administração e com o item aberto, traz o botão; a cobrança segue as regras do banco", async () => {
    const tarefaId = await tarefa("Cobrável", { prazo: data("2026-10-01") });
    const subtarefaId = await subtarefa(tarefaId, "Sub cobrável", { prazo: data("2026-10-01") });
    await dispararReguaDePrazo(dia("2026-10-06"));

    const doAdmin = (await listarNotificacoes(admin)).itens;
    expect(doAdmin.map((a) => a.cobrar).sort((x, y) => (x?.tipo ?? "").localeCompare(y?.tipo ?? ""))).toEqual([
      { tarefaId, tipo: "SUBTAREFA", itemId: subtarefaId },
      { tarefaId, tipo: "TAREFA", itemId: tarefaId },
    ]);
    // O responsável recebe o aviso de atraso, sem o botão.
    const doExterno = (await listarNotificacoes(externo)).itens;
    expect(doExterno).toHaveLength(2);
    expect(doExterno.every((a) => a.cobrar === null)).toBe(true);

    // A administração cobra uma vez; a segunda, dentro de 24 horas, é recusada pelo banco. O interno sem o projeto não cobra.
    const cobrados = await cobrarResponsavel(admin, "TAREFA", tarefaId);
    expect(cobrados.map((c) => c.destinatario_id)).toEqual([externo.usuarioId]);
    await expect(cobrarResponsavel(admin, "TAREFA", tarefaId)).rejects.toThrow();
    await expect(cobrarResponsavel(interno, "SUBTAREFA", subtarefaId)).rejects.toThrow();

    // Desativada a subtarefa, o botão some do aviso dela e continua no da tarefa.
    await ownerDb.subtarefa.update({ where: { id: subtarefaId }, data: { ativo: false } });
    const depois = (await listarNotificacoes(admin)).itens.map((a) => a.cobrar).filter(Boolean);
    expect(depois).toEqual([{ tarefaId, tipo: "TAREFA", itemId: tarefaId }]);
  });

  it("o aviso de atraso que a administração recebe por ser a responsável não traz o botão", async () => {
    await tarefa("Minha", { prazo: data("2026-10-01"), responsavelId: null, responsavelUsuarioId: admin.usuarioId });
    await dispararReguaDePrazo(dia("2026-10-06"));
    const itens = (await listarNotificacoes(admin)).itens;
    expect(itens).toHaveLength(1);
    expect(itens[0].cobrar).toBeNull();
  });
});

describe("cliente nunca recebe prazo vencido", () => {
  it("mesmo com a preferência do cliente ligada", async () => {
    await ownerDb.preferenciaNotificacao.update({ where: { perfil_evento: { perfil: "CLIENTE", evento: "PRAZO_VENCIDO" } }, data: { email: true, inApp: true } });
    await dispararEventoNotificacao(EventoNotificacao.PRAZO_VENCIDO, { titulo: "Atraso", mensagem: "Teste", usuarioIds: [cliente.usuarioId] });
    expect(await avisosDe(cliente.usuarioId)).toEqual([]);
    expect(enviarEmail).not.toHaveBeenCalled();
  });
});

describe("configuração da régua", () => {
  const valida = { antecedenciaPadrao: 10, lembreteVespera: false, avisoAtrasoACadaDias: 2, escalarAdminAposDias: 5, horarioEnvio: 7 };

  it("a administração lê e salva", async () => {
    await atualizarConfiguracaoDaRegua(admin, valida);
    expect(await buscarConfiguracaoDaRegua(admin)).toEqual(valida);
  });

  it("interno, externo e cliente não leem nem salvam, nem direto na tabela", async () => {
    for (const ctx of [interno, externo, cliente]) {
      await expect(buscarConfiguracaoDaRegua(ctx)).rejects.toThrow("Ação restrita ao Administrador.");
      await expect(atualizarConfiguracaoDaRegua(ctx, valida)).rejects.toThrow("Ação restrita ao Administrador.");
      expect(await comoUsuario(ctx, (tx) => tx.configuracaoNotificacao.updateMany({ where: { id: 1 }, data: { horarioEnvio: 9 } }))).toEqual({ count: 0 });
    }
    expect((await ownerDb.configuracaoNotificacao.findUniqueOrThrow({ where: { id: 1 } })).horarioEnvio).toBe(8);
  });

  it("o servidor e o banco recusam valores fora dos limites", async () => {
    await expect(atualizarConfiguracaoDaRegua(admin, { ...valida, antecedenciaPadrao: 0 })).rejects.toThrow("O primeiro aviso deve ser de 1 a 60 dias antes do prazo.");
    await expect(atualizarConfiguracaoDaRegua(admin, { ...valida, avisoAtrasoACadaDias: 31 })).rejects.toThrow("O aviso de atraso deve se repetir a cada 1 a 30 dias.");
    await expect(atualizarConfiguracaoDaRegua(admin, { ...valida, escalarAdminAposDias: 1.5 })).rejects.toThrow("A escalada deve ser depois de 1 a 60 dias de atraso.");
    await expect(atualizarConfiguracaoDaRegua(admin, { ...valida, horarioEnvio: 10 })).rejects.toThrow("Escolha o horário do envio: 07:00, 08:00 ou 09:00.");
    await expect(ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { horarioEnvio: 10 } })).rejects.toThrow();
    await expect(ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: { avisoAtrasoACadaDias: 0 } })).rejects.toThrow();
  });
});
