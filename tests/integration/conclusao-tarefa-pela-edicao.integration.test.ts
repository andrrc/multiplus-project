import { afterAll, beforeAll, expect, it } from "vitest";
import {
  atualizarStatusTarefa, atualizarTarefa, cancelarSolicitacaoConclusao, concluirTarefa, criarTarefa, listarItensAgenda, salvarEdicaoTarefa, solicitarConclusao,
} from "@/lib/projetos-tarefas";
import { fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";

const data = (dia: string) => new Date(`${dia}T00:00:00.000Z`);
let admin: { usuarioId: string; perfil: "ADMIN" };
let externo: { usuarioId: string; perfil: "ADMIN_EXTERNO" };
let clienteId: string;
let projetoId: string;

beforeAll(async () => {
  await limparFixtures();
  const usuario = await ownerDb.usuario.create({ data: { nome: "Admin da recorrência", email: "admin.recorrencia@teste.local", perfil: "ADMIN" } });
  admin = { usuarioId: usuario.id, perfil: "ADMIN" };
  const colaborador = await ownerDb.usuario.create({ data: { nome: "Externo da recorrência", email: "externo.recorrencia@teste.local", perfil: "ADMIN_EXTERNO" } });
  externo = { usuarioId: colaborador.id, perfil: "ADMIN_EXTERNO" };
  const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Cliente da recorrência", segmento: "Teste", origemContato: "Teste" } });
  clienteId = cliente.id;
  const projeto = await ownerDb.projeto.create({ data: { clienteId, nome: "Projeto da recorrência", status: "EM_ANDAMENTO" } });
  projetoId = projeto.id;
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("concluir na edição atualiza a tarefa e materializa a próxima ocorrência", async () => {
  const tarefa = await criarTarefa(admin, { projetoId, nome: "Inspeção mensal", prazo: data("2027-01-31"), periodicidade: "MENSAL" });

  const concluida = await atualizarTarefa(admin, tarefa.id, {
    nome: "Inspeção mensal revisada", status: "CONCLUIDO", prazo: data("2027-02-01"), periodicidade: "MENSAL",
  });

  expect(concluida).toMatchObject({ status: "CONCLUIDO", nome: "Inspeção mensal revisada", prazo: data("2027-02-01") });
  const ocorrencias = await ownerDb.tarefa.findMany({ where: { serieId: tarefa.serieId ?? tarefa.id, id: { not: tarefa.id } } });
  expect(ocorrencias).toMatchObject([
    { status: "A_INICIAR", nome: "Inspeção mensal revisada", prazo: data("2027-02-28"), prazoOriginal: data("2027-01-31") },
  ]);
  const agenda = await listarItensAgenda(admin, data("2027-02-01"), data("2027-02-28"), { projetoId });
  expect(agenda.filter((item) => item.prazo.getTime() === data("2027-02-28").getTime())).toMatchObject([
    { id: ocorrencias[0].id, projetada: false },
  ]);
});

it("mudar o dia semanal e o prazo ao concluir preserva a distância da subtarefa no ciclo anterior", async () => {
  const tarefa = await criarTarefa(admin, {
    projetoId, nome: "Coleta semanal", prazo: data("2027-01-11"), periodicidade: "SEMANAL", diaSemana: 1,
  });
  await ownerDb.subtarefa.create({ data: { tarefaId: tarefa.id, titulo: "Preparar a coleta", prazo: data("2027-01-08") } });

  await atualizarTarefa(admin, tarefa.id, {
    nome: tarefa.nome, status: "CONCLUIDO", prazo: data("2027-01-12"), periodicidade: "SEMANAL", diaSemana: 3,
  });

  const proxima = await ownerDb.tarefa.findFirstOrThrow({
    where: { serieId: tarefa.serieId ?? tarefa.id, id: { not: tarefa.id } }, include: { subtarefas: true },
  });
  expect(proxima).toMatchObject({
    prazo: data("2027-01-13"), diaSemana: 3, subtarefas: [{ titulo: "Preparar a coleta", prazo: data("2027-01-10") }],
  });
});

it("concluir pela edição decide o pedido com comprovante e gera a recorrência com os dados editados", async () => {
  const tarefa = await ownerDb.tarefa.create({ data: {
    projetoId, nome: "Relatório mensal", prazo: data("2027-01-10"), prazoOriginal: data("2027-01-10"),
    periodicidade: "MENSAL", responsavelUsuarioId: externo.usuarioId, comprovanteExigido: true, comprovanteQuantidade: 1,
  } });
  const arquivo = await ownerDb.arquivoComprovante.create({ data: {
    tarefaId: tarefa.id, chave: "teste/conclusao-pela-edicao.pdf", nomeOriginal: "laudo.pdf", tipo: "application/pdf",
    tamanhoBytes: 10, enviadoPorId: externo.usuarioId, enviadoPorNome: "Externo da recorrência",
  } });
  const { solicitacao } = await solicitarConclusao(externo, "TAREFA", tarefa.id);
  const resultado = await salvarEdicaoTarefa(admin, tarefa.id, {
    nome: tarefa.nome, status: "CONCLUIDO", prazo: data("2027-01-20"), periodicidade: "TRIMESTRAL", responsavelUsuarioId: externo.usuarioId,
  }, solicitacao.id);

  expect(resultado.conclusao?.decisao?.solicitacao).toMatchObject({ id: solicitacao.id, status: "APROVADA", decididoPorId: admin.usuarioId });
  expect(await ownerDb.tarefa.findUniqueOrThrow({ where: { id: resultado.conclusao!.proximaId! } })).toMatchObject({
    prazo: data("2027-04-10"), periodicidade: "TRIMESTRAL", comprovanteExigido: true, responsavelUsuarioId: externo.usuarioId,
  });
  expect(await ownerDb.arquivoComprovante.findUniqueOrThrow({ where: { id: arquivo.id } })).toMatchObject({ tarefaId: tarefa.id, solicitacaoId: solicitacao.id });
});

it("reverte toda a edição se a aprovação não puder concluir a tarefa", async () => {
  const projeto = await ownerDb.projeto.create({ data: { clienteId, nome: "Projeto desativado durante a conferência" } });
  const tarefa = await ownerDb.tarefa.create({ data: {
    projetoId: projeto.id, nome: "Relatório pendente", prazo: data("2027-02-10"), periodicidade: "MENSAL", responsavelUsuarioId: externo.usuarioId,
  } });
  const { solicitacao } = await solicitarConclusao(externo, "TAREFA", tarefa.id);
  await ownerDb.projeto.update({ where: { id: projeto.id }, data: { ativo: false } });

  await expect(salvarEdicaoTarefa(admin, tarefa.id, {
    nome: "Edição que deve ser revertida", status: "CONCLUIDO", prazo: data("2027-02-20"), periodicidade: "ANUAL",
  }, solicitacao.id)).rejects.toThrow("não pode ser aprovado");

  expect(await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } })).toMatchObject({
    nome: tarefa.nome, status: tarefa.status, prazo: tarefa.prazo, periodicidade: tarefa.periodicidade, responsavelUsuarioId: externo.usuarioId,
  });
  expect(await ownerDb.solicitacaoConclusao.findUniqueOrThrow({ where: { id: solicitacao.id } })).toMatchObject({ status: "PENDENTE", decididoPorId: null });
  expect(await ownerDb.tarefa.count({ where: { projetoId: projeto.id } })).toBe(1);
});

it("recusa o salvamento com um pedido retirado e preserva a permissão administrativa", async () => {
  const tarefa = await ownerDb.tarefa.create({ data: {
    projetoId, nome: "Vistoria pendente", prazo: data("2027-01-10"), periodicidade: "MENSAL", responsavelUsuarioId: externo.usuarioId,
  } });
  const { solicitacao } = await solicitarConclusao(externo, "TAREFA", tarefa.id);
  const dados = { nome: "Vistoria revisada", status: "CONCLUIDO" as const, prazo: data("2027-01-10"), periodicidade: "MENSAL" as const };
  await expect(salvarEdicaoTarefa(externo, tarefa.id, dados, solicitacao.id)).rejects.toThrow("Ação restrita ao Administrador");
  await cancelarSolicitacaoConclusao(externo, solicitacao.id);

  await expect(salvarEdicaoTarefa(admin, tarefa.id, dados, solicitacao.id)).rejects.toThrow("O pedido de conclusão mudou");
  expect(await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } })).toMatchObject({ nome: tarefa.nome, status: tarefa.status });
  expect(await ownerDb.tarefa.count({ where: { serieId: tarefa.id } })).toBe(0);
});

it("concluir em paralelo pela edição e pelo detalhe gera uma ocorrência e preserva a ocorrência já criada", async () => {
  const tarefa = await criarTarefa(admin, { projetoId, nome: "Inspeção concorrente", prazo: data("2027-01-10"), periodicidade: "MENSAL" });
  const dados = { nome: tarefa.nome, prazo: tarefa.prazo!, periodicidade: tarefa.periodicidade, status: "CONCLUIDO" as const };
  const [edicao, detalhe] = await Promise.all([salvarEdicaoTarefa(admin, tarefa.id, dados), concluirTarefa(admin, tarefa.id)]);
  expect([edicao.conclusao?.concluiu, detalhe.concluiu].sort()).toEqual([false, true]);

  const where = { serieId: tarefa.serieId ?? tarefa.id, id: { not: tarefa.id } };
  const [proxima] = await ownerDb.tarefa.findMany({ where });
  expect(await ownerDb.tarefa.count({ where })).toBe(1);
  expect((await salvarEdicaoTarefa(admin, tarefa.id, dados)).conclusao?.concluiu).toBe(false);
  expect(await ownerDb.historicoItem.count({ where: { tarefaId: tarefa.id, evento: "STATUS", depois: "Concluído", autorId: admin.usuarioId } })).toBe(1);

  await ownerDb.tarefa.update({ where: { id: proxima.id }, data: { nome: "Próxima já editada" } });
  await atualizarStatusTarefa(admin, tarefa.id, "EM_ANDAMENTO");
  expect((await salvarEdicaoTarefa(admin, tarefa.id, dados)).conclusao?.proximaId).toBe(proxima.id);
  expect(await ownerDb.tarefa.findMany({ where })).toMatchObject([{ id: proxima.id, nome: "Próxima já editada" }]);
});

it("concluir com Sem recorrência não gera outra ocorrência da série", async () => {
  const tarefa = await criarTarefa(admin, { projetoId, nome: "Última inspeção", prazo: data("2027-01-10"), periodicidade: "MENSAL" });
  const resultado = await salvarEdicaoTarefa(admin, tarefa.id, {
    nome: tarefa.nome, prazo: data("2027-01-10"), status: "CONCLUIDO", periodicidade: null,
  });
  expect(resultado.tarefa).toMatchObject({ status: "CONCLUIDO", periodicidade: null });
  expect(resultado.conclusao?.proximaId).toBeNull();
  expect(await ownerDb.tarefa.count({ where: { serieId: tarefa.serieId ?? tarefa.id, id: { not: tarefa.id } } })).toBe(0);
});
