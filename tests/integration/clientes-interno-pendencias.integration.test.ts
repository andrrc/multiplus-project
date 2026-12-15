import { afterAll, beforeAll, expect, it } from "vitest";
import { listarClientesContextuais } from "@/lib/clientes";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { buscarResumoClienteDoInterno } from "@/lib/pendencias-clientes-interno";
import { fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";

const agora = new Date();
const dia = 86_400_000;
const hoje = new Date(dataDeHojeEmSaoPaulo(agora));
const ontem = new Date(hoje.getTime() - dia);
const amanha = new Date(hoje.getTime() + dia);

async function montarPendencias() {
  const cliente = (razaoSocial: string) => ownerDb.cliente.create({ data: { razaoSocial, segmento: "Indústria", origemContato: "Indicação" } });
  const [empresa, equipe, fora] = await Promise.all([cliente("Com trabalho próprio"), cliente("Só atraso da equipe"), cliente("Fora do escopo")]);
  const interno = (nome: string) => ownerDb.usuario.create({ data: { nome, email: `${nome}@teste.local`, perfil: "ADMIN_INTERNO" } });
  const [eu, colega, parcial] = await Promise.all([interno("interno"), interno("colega"), interno("parcial")]);
  const externo = await ownerDb.usuario.create({ data: { nome: "Externo", email: "externo@teste.local", perfil: "ADMIN_EXTERNO" } });
  const principal = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Principal", dataPrevistaConclusao: ontem } });
  const seguinte = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Seguinte", status: "EM_ANDAMENTO" } });
  const encerrado = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Histórico", status: "CONCLUIDO" } });
  const desativado = await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Desativado", ativo: false } });
  const projetoEquipe = await ownerDb.projeto.create({ data: { clienteId: equipe.id, nome: "Equipe", dataPrevistaConclusao: ontem } });
  await ownerDb.atribuicao.createMany({ data: [principal, seguinte, encerrado, desativado, projetoEquipe].map((p) => ({
    usuarioId: eu.id, entidadeTipo: "PROJETO", entidadeId: p.id,
  })) });
  const vencida = await ownerDb.tarefa.create({ data: { projetoId: principal.id, nome: "Minha vencida", prazo: ontem, responsavelUsuarioId: eu.id } });
  // Dois vínculos no mesmo item. A prioridade é para o interno dono da tarefa.
  await ownerDb.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: vencida.id } });
  await ownerDb.subtarefa.create({ data: { tarefaId: vencida.id, titulo: "Vencida externa", prazo: ontem, atribuidoAUsuarioId: externo.id } });
  const doDia = await ownerDb.tarefa.create({ data: { projetoId: seguinte.id, nome: "Entrega de hoje", prazo: hoje, responsavelUsuarioId: eu.id } });
  const tarefaParcial = await ownerDb.tarefa.create({ data: { projetoId: seguinte.id, nome: "Amanhã", prazo: amanha, responsavelUsuarioId: colega.id } });
  await ownerDb.subtarefa.createMany({ data: [
    { tarefaId: tarefaParcial.id, titulo: "Vencida de colega", prazo: ontem, atribuidoAUsuarioId: colega.id },
    { tarefaId: tarefaParcial.id, titulo: "Minha no acesso parcial", prazo: ontem, atribuidoAUsuarioId: parcial.id },
  ] });
  const fechada = await ownerDb.tarefa.create({ data: { projetoId: principal.id, nome: "Encerrada", prazo: ontem, status: "CONCLUIDO", responsavelUsuarioId: eu.id } });
  await ownerDb.subtarefa.create({ data: { tarefaId: fechada.id, titulo: "Aberta sob tarefa fechada", prazo: ontem, atribuidoAUsuarioId: eu.id } });
  await ownerDb.tarefa.createMany({ data: [
    { projetoId: principal.id, nome: "Inativa", prazo: ontem, ativo: false, responsavelUsuarioId: eu.id },
    { projetoId: encerrado.id, nome: "Aberta em projeto encerrado", prazo: ontem, responsavelUsuarioId: eu.id },
    { projetoId: desativado.id, nome: "Aberta em projeto desativado", prazo: ontem, responsavelUsuarioId: eu.id },
    { projetoId: projetoEquipe.id, nome: "Só o colega está atrasado", prazo: ontem, responsavelUsuarioId: colega.id },
    { projetoId: projetoEquipe.id, nome: "Em dia no projeto vencido", prazo: amanha, responsavelUsuarioId: eu.id },
  ] });
  return { empresa, equipe, fora, eu, parcial, doDia, principal };
}

let dados: Awaited<ReturnType<typeof montarPendencias>>;
const sessao = (usuario: { id: string }) => ({ usuarioId: usuario.id, perfil: "ADMIN_INTERNO" as const });

beforeAll(async () => {
  await limparFixtures();
  dados = await montarPendencias();
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("soma pendências próprias por cliente e mostra os atrasos gerais só no quadro da ficha", async () => {
  const { eu, empresa, equipe, fora, doDia } = dados;
  const ctx = sessao(eu);
  const lista = await listarClientesContextuais(ctx);
  expect(lista).toContainEqual(expect.objectContaining({ id: empresa.id, minhas: { pendencias: 3, atrasadas: 2 }, emAtraso: true }));
  expect(lista).toContainEqual(expect.objectContaining({ id: equipe.id, minhas: { pendencias: 1, atrasadas: 0 }, emAtraso: false }));
  expect(lista).not.toContainEqual(expect.objectContaining({ id: fora.id }));
  expect(lista.find((c) => c.id === empresa.id)?.projetos).toContainEqual(expect.objectContaining({ nome: "Histórico", status: "CONCLUIDO" }));
  expect(await buscarResumoClienteDoInterno(ctx, empresa.id, agora)).toMatchObject({
    projetosAtivos: 2, pendencias: { total: 4, suas: 1, externas: 1, outras: 2 },
    minhas: { pendencias: 3, atrasadas: 2 }, proximo: { tarefa: { id: doDia.id, prazo: hoje } },
  });
  expect(await buscarResumoClienteDoInterno(ctx, equipe.id, agora)).toMatchObject({
    projetosAtivos: 1, pendencias: { total: 1, suas: 0, externas: 0, outras: 1 }, minhas: { pendencias: 1, atrasadas: 0 },
    proximo: { tarefa: { prazo: amanha } },
  });
});

it("respeita o acesso parcial sem incorporar outros projetos ou subtarefas de colegas", async () => {
  const { parcial, empresa, fora } = dados;
  const ctx = sessao(parcial);
  expect(await listarClientesContextuais(ctx)).toEqual([expect.objectContaining({ id: empresa.id, minhas: { pendencias: 1, atrasadas: 1 } })]);
  expect(await buscarResumoClienteDoInterno(ctx, empresa.id, agora)).toMatchObject({
    projetosAtivos: 1, pendencias: { total: 1, suas: 1, externas: 0, outras: 0 }, minhas: { pendencias: 1, atrasadas: 1 },
    proximo: { tarefa: { nome: "Amanhã" } },
  });
  expect(await buscarResumoClienteDoInterno(ctx, fora.id, agora)).toMatchObject({ projetosAtivos: 0, pendencias: { total: 0 }, minhas: { pendencias: 0, atrasadas: 0 } });
});

it("mantém o item próprio em conferência nas pendências e pausa seu prazo nas duas contagens", async () => {
  const { eu, empresa, principal } = dados;
  const tarefa = await ownerDb.tarefa.create({ data: {
    projetoId: principal.id, nome: "Com arquivo em conferência", prazo: ontem, responsavelUsuarioId: eu.id,
    status: "EM_ANDAMENTO", comprovanteExigido: true, comprovanteQuantidade: 1,
  } });
  try {
    const pedido = await ownerDb.solicitacaoConclusao.create({ data: {
      tarefaId: tarefa.id, solicitadoPorId: eu.id, solicitadoPorNome: eu.nome, statusAnterior: "EM_ANDAMENTO",
    } });
    await ownerDb.arquivoComprovante.create({ data: {
      tarefaId: tarefa.id, solicitacaoId: pedido.id, chave: `comprovantes/${pedido.id}/foto.jpg`,
      nomeOriginal: "foto.jpg", tipo: "image/jpeg", tamanhoBytes: 1000, enviadoPorId: eu.id, enviadoPorNome: eu.nome,
    } });
    expect(await buscarResumoClienteDoInterno(sessao(eu), empresa.id, agora)).toMatchObject({
      pendencias: { total: 4 }, minhas: { pendencias: 4, atrasadas: 2 },
    });
    expect(await listarClientesContextuais(sessao(eu))).toContainEqual(expect.objectContaining({ id: empresa.id, minhas: { pendencias: 4, atrasadas: 2 } }));
  } finally {
    await ownerDb.tarefa.delete({ where: { id: tarefa.id } });
  }
});
