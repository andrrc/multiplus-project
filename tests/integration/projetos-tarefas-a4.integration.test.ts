/** A4 — ações de servidor/domínio do núcleo Projeto/Tarefa/Subtarefa. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Periodicidade, Prisma, StatusProjeto, StatusSubtarefa, StatusTarefa } from "@prisma/client";
import {
  atualizarProjeto,
  concluirSubtarefa,
  concluirTarefa,
  solicitarConclusao,
  decidirSolicitacaoConclusao,
  criarDocumentoProjeto,
  criarProjeto,
  criarSubtarefa,
  criarTarefa,
  desativarOuReativar,
  atualizarSubtarefa,
  buscarTarefa,
  buscarTarefaParaColaborador,
  buscarProjetoAtribuido,
  listarProjetosAtribuidos,
  listarProjetos,
  listarTarefasAtribuidas,
} from "@/lib/projetos-tarefas";
import { buscarClienteContextual, buscarClienteDetalheSeguro, listarClientesContextuais } from "@/lib/clientes";
import { atualizarEtiquetaGerenciada, criarEtiquetaGerenciada, excluirEtiquetaGerenciada, listarEtiquetasGerenciadas } from "@/lib/etiquetas";
import { comoUsuario, ownerDb, limparFixtures, fecharConexoes } from "./setup/helpers";

const data = (valor: string) => new Date(`${valor}T00:00:00.000Z`);

let admin: { id: string };
let interno: { id: string };
let externo: { id: string };
let cliente: { id: string; razaoSocial: string };
let pessoa: { id: string };
let projeto: { id: string; clienteId: string; status: StatusProjeto };
let tarefa: { id: string; projetoId: string; serieId: string | null; periodicidade: Periodicidade | null; prazoOriginal: Date | null };
const etiquetasGerenciadasNoTeste: string[] = [];

const projetoUnidadeId = () => `principal-${cliente.id}`;
const ctxAdmin = () => ({ usuarioId: admin.id, perfil: "ADMIN" as const });
const ctxInterno = () => ({ usuarioId: interno.id, perfil: "ADMIN_INTERNO" as const });
const ctxExterno = () => ({ usuarioId: externo.id, perfil: "ADMIN_EXTERNO" as const });

beforeAll(async () => {
  await limparFixtures();

  admin = await ownerDb.usuario.create({
    data: { nome: "Talita A4", email: "talita.a4@teste.local", perfil: "ADMIN" },
  });
  interno = await ownerDb.usuario.create({
    data: { nome: "Interno A4", email: "interno.a4@teste.local", perfil: "ADMIN_INTERNO" },
  });
  cliente = await ownerDb.cliente.create({
    data: {
      razaoSocial: "Cliente A4 Ltda",
      cnpj: "44555566000155",
      segmento: "Industrial",
      origemContato: "Indicação",
    },
  });
  pessoa = await ownerDb.pessoaEnvolvida.create({
    data: { clienteId: cliente.id, nome: "Responsável A4", email: "responsavel.a4@teste.local", temAcesso: true },
  });
  externo = await ownerDb.usuario.create({
    data: {
      nome: "Externo A4",
      email: "externo.a4@teste.local",
      perfil: "ADMIN_EXTERNO",
      pessoaEnvolvidaId: pessoa.id,
    },
  });
});

afterAll(async () => {
  await limparFixtures();
  await ownerDb.etiqueta.deleteMany({ where: { id: { in: etiquetasGerenciadasNoTeste } } });
  await fecharConexoes();
});

describe("CRUD protegido no servidor", () => {
  it("Administrador cria projeto e tarefa recorrente com responsável", async () => {
    projeto = await criarProjeto(ctxAdmin(), {
      clienteId: cliente.id,
      unidadeId: projetoUnidadeId(),
      nome: "Projeto A4",
      numeroProposta: "109/2026",
      descricao: "Projeto criado no teste da A4",
      valorContratado: new Prisma.Decimal("12500.50"),
      dataInicio: data("2026-01-01"),
      dataPrevistaConclusao: data("2026-12-31"),
      status: StatusProjeto.A_INICIAR,
    });

    tarefa = await criarTarefa(ctxAdmin(), {
      projetoId: projeto.id,
      nome: "Renovação mensal",
      prazo: data("2026-01-31"),
      periodicidade: Periodicidade.MENSAL,
      responsavelId: pessoa.id,
    });

    expect(projeto.status).toBe(StatusProjeto.A_INICIAR);
    const projetosPesquisados = await listarProjetos(ctxAdmin(), false, "109/2026");
    expect(projetosPesquisados.some((item) => item.id === projeto.id && item.numeroProposta === "109/2026")).toBe(true);
    expect(projetosPesquisados.find((item) => item.id === projeto.id)?.conclusao).toEqual({ total: 1, concluidas: 0, percentual: 0 });
    expect(tarefa.periodicidade).toBe(Periodicidade.MENSAL);
    expect(tarefa.prazoOriginal).toEqual(data("2026-01-31"));

    const valor = await ownerDb.valorProjeto.findUniqueOrThrow({ where: { projetoId: projeto.id } });
    expect(valor.valorContratado.toString()).toBe("12500.5");
    const detalheCliente = await buscarClienteDetalheSeguro(ctxAdmin(), cliente.id);
    expect(detalheCliente?.valorTotalProjetos?.toString()).toBe("12500.5");

    const atribuicao = await ownerDb.atribuicao.findFirst({
      where: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefa.id },
    });
    expect(atribuicao).not.toBeNull();
  });

  it("mantém o valor contratado inacessível a colaboradores no banco", async () => {
    const valores = await comoUsuario(ctxExterno(), (tx) => tx.valorProjeto.findMany());
    expect(valores).toEqual([]);
  });

  it("Administrador cria subtarefa e documento vinculado ao projeto", async () => {
    const subtarefa = await criarSubtarefa(ctxAdmin(), {
      tarefaId: tarefa.id,
      titulo: "Enviar relatório",
      etiquetas: ["urgente", "cliente"],
      atribuidoAId: pessoa.id,
    });
    const documento = await criarDocumentoProjeto(ctxAdmin(), {
      clienteId: cliente.id,
      projetoId: projeto.id,
      nome: "Relatório no Drive",
      link: "https://drive.google.com/documento-a4",
    });

    expect(subtarefa.etiquetas).toEqual(["urgente", "cliente"]);
    expect(documento.projetoId).toBe(projeto.id);
  });

  it("Talita renomeia e exclui etiqueta com propagação para todas as subtarefas", async () => {
    const nomeOriginal = `Etiqueta A4 ${Date.now()}`;
    const criada = await criarEtiquetaGerenciada(ctxAdmin(), { nome: nomeOriginal, cor: "#DBEAFE" });
    etiquetasGerenciadasNoTeste.push(criada.id);
    const subtarefa1 = await criarSubtarefa(ctxAdmin(), { tarefaId: tarefa.id, titulo: "Primeira etiqueta compartilhada", etiquetas: [criada.nome], atribuidoAId: pessoa.id });
    const subtarefa2 = await criarSubtarefa(ctxAdmin(), { tarefaId: tarefa.id, titulo: "Segunda etiqueta compartilhada", etiquetas: [criada.nome], atribuidoAId: pessoa.id });

    await expect(criarEtiquetaGerenciada(ctxInterno(), { nome: "Edição bloqueada", cor: "#DCFCE7" })).rejects.toThrow("exclusiva do Administrador");
    await expect(atualizarEtiquetaGerenciada(ctxInterno(), criada.id, { nome: "Edição bloqueada", cor: "#DCFCE7" })).rejects.toThrow("exclusiva do Administrador");
    await expect(excluirEtiquetaGerenciada(ctxInterno(), criada.id)).rejects.toThrow("exclusiva do Administrador");

    const nomeAtualizado = `${nomeOriginal} revisada`;
    await atualizarEtiquetaGerenciada(ctxAdmin(), criada.id, { nome: nomeAtualizado, cor: "#DCFCE7" });
    const subtarefasAtualizadas = await ownerDb.subtarefa.findMany({ where: { id: { in: [subtarefa1.id, subtarefa2.id] } }, select: { etiquetas: true } });
    expect(subtarefasAtualizadas.every((item) => item.etiquetas.includes(nomeAtualizado))).toBe(true);
    expect((await listarEtiquetasGerenciadas(ctxAdmin())).find((item) => item.id === criada.id)).toMatchObject({ nome: nomeAtualizado, cor: "#DCFCE7", quantidadeSubtarefas: 2 });

    await expect(comoUsuario(ctxInterno(), (tx) => tx.etiqueta.update({ where: { id: criada.id }, data: { cor: "#F3E8FF" } }))).rejects.toMatchObject({ code: "P2025" });
    const excluida = await excluirEtiquetaGerenciada(ctxAdmin(), criada.id);
    expect(excluida).toMatchObject({ nome: nomeAtualizado, quantidadeSubtarefas: 2 });
    const subtarefasSemEtiqueta = await ownerDb.subtarefa.findMany({ where: { id: { in: [subtarefa1.id, subtarefa2.id] } }, select: { etiquetas: true } });
    expect(subtarefasSemEtiqueta.every((item) => !item.etiquetas.includes(nomeAtualizado))).toBe(true);
    expect(await ownerDb.etiqueta.findUnique({ where: { id: criada.id } })).toBeNull();
  });

  it("contagem de uso usa a mesma normalização de caixa do catálogo, inclusive sigma final", async () => {
    const criada = await criarEtiquetaGerenciada(ctxAdmin(), { nome: `A4 ${Date.now()} ΟΣ`, cor: "#DBEAFE" });
    etiquetasGerenciadasNoTeste.push(criada.id);
    await criarSubtarefa(ctxAdmin(), { tarefaId: tarefa.id, titulo: "Etiqueta com sigma final", etiquetas: [criada.nome], atribuidoAId: pessoa.id });

    expect((await listarEtiquetasGerenciadas(ctxAdmin())).find((item) => item.id === criada.id)).toMatchObject({ quantidadeSubtarefas: 1 });
    expect(await excluirEtiquetaGerenciada(ctxAdmin(), criada.id)).toMatchObject({ quantidadeSubtarefas: 1 });
  });

  it("Administrador pode atribuir uma subtarefa à Talita ou a integrante ativa da equipe", async () => {
    const subtarefa = await criarSubtarefa(ctxAdmin(), {
      tarefaId: tarefa.id,
      titulo: "Validar documentação",
      atribuidoAUsuarioId: admin.id,
    });

    expect(subtarefa.atribuidoAUsuarioId).toBe(admin.id);
    expect(subtarefa.atribuidoAId).toBeNull();
  });

  it("ao trocar o responsável, a subtarefa passa a exibir o integrante salvo", async () => {
    const subtarefa = await criarSubtarefa(ctxAdmin(), {
      tarefaId: tarefa.id,
      titulo: "Conferir licença",
      atribuidoAUsuarioId: admin.id,
    });

    await atualizarSubtarefa(ctxAdmin(), subtarefa.id, {
      titulo: subtarefa.titulo,
      etiquetas: subtarefa.etiquetas,
      atribuidoAUsuarioId: interno.id,
    });

    const detalhe = await buscarTarefa(ctxAdmin(), tarefa.id);
    const atualizada = detalhe?.subtarefas.find((item) => item.id === subtarefa.id);
    expect(atualizada).toMatchObject({ atribuidoAUsuarioId: interno.id, atribuidoAId: null });
  });

  it("responsável por subtarefa vê o cliente e projeto relacionados, mas somente a tarefa em que foi mencionado", async () => {
    const minha = await criarSubtarefa(ctxAdmin(), {
      tarefaId: tarefa.id,
      titulo: "Item do colaborador interno",
      atribuidoAUsuarioId: interno.id,
    });
    await criarSubtarefa(ctxAdmin(), {
      tarefaId: tarefa.id,
      titulo: "Item de outra pessoa",
      atribuidoAUsuarioId: admin.id,
    });

    const tarefas = await listarTarefasAtribuidas(ctxInterno());
    expect(tarefas.map((item) => item.id)).toContain(tarefa.id);

    const detalhe = await buscarTarefaParaColaborador(ctxInterno(), tarefa.id);
    expect(detalhe?.subtarefas.map((item) => item.id)).toContain(minha.id);
    expect(detalhe?.subtarefas.every((item) => item.atribuidoAUsuarioId === interno.id)).toBe(true);
    expect(detalhe?.podeConcluirTarefa).toBe(false);
    const projetoVisivel = await buscarProjetoAtribuido(ctxInterno(), projeto.id);
    expect(projetoVisivel?.cliente.razaoSocial).toBe(cliente.razaoSocial);
    expect(projetoVisivel?.tarefas.map((item) => item.id)).toEqual([tarefa.id]);
    const outroProjeto = await criarProjeto(ctxAdmin(), { clienteId: cliente.id, unidadeId: projetoUnidadeId(), nome: "Projeto sem menção" });
    await criarTarefa(ctxAdmin(), { projetoId: outroProjeto.id, nome: "Tarefa de outra equipe", prazo: data("2026-07-01") });
    const projetos = await listarProjetosAtribuidos(ctxInterno());
    expect(projetos.map((item) => item.id)).toContain(projeto.id);
    expect(projetos.map((item) => item.id)).not.toContain(outroProjeto.id);
    await expect(buscarProjetoAtribuido(ctxInterno(), outroProjeto.id)).resolves.toBeNull();
    const clientes = await listarClientesContextuais(ctxInterno());
    expect(clientes).toContainEqual(expect.objectContaining({ id: cliente.id, razaoSocial: cliente.razaoSocial }));
    expect(clientes[0]).not.toHaveProperty("email");
    expect(clientes[0]).not.toHaveProperty("valorContratado");
    const clienteContextual = await buscarClienteContextual(ctxInterno(), cliente.id);
    expect(clienteContextual).toMatchObject({ id: cliente.id, razaoSocial: cliente.razaoSocial });
    expect(clienteContextual).not.toHaveProperty("email");
    expect(await ownerDb.usuario.findUnique({ where: { id: interno.id }, select: { pessoaEnvolvidaId: true } })).toEqual({ pessoaEnvolvidaId: null });
    expect(await ownerDb.atribuicao.findMany({ where: { usuarioId: interno.id } })).toEqual([]);
    await expect(concluirSubtarefa(ctxInterno(), minha.id)).rejects.toThrow(/Administrador/);
    await expect(concluirTarefa(ctxInterno(), tarefa.id)).rejects.toThrow(/Ação restrita ao Administrador/);
  });

  it("responsável direto da tarefa vê apenas o projeto e a tarefa relacionados", async () => {
    const projetoDireto = await criarProjeto(ctxAdmin(), { clienteId: cliente.id, unidadeId: projetoUnidadeId(), nome: "Projeto de responsabilidade direta" });
    const minhaTarefa = await criarTarefa(ctxAdmin(), {
      projetoId: projetoDireto.id,
      nome: "Tarefa do colaborador interno",
      prazo: data("2026-08-10"),
      responsavelUsuarioId: interno.id,
    });
    await criarTarefa(ctxAdmin(), { projetoId: projetoDireto.id, nome: "Tarefa não atribuída", prazo: data("2026-08-11") });

    const detalhe = await buscarProjetoAtribuido(ctxInterno(), projetoDireto.id);
    expect(detalhe?.cliente.razaoSocial).toBe(cliente.razaoSocial);
    expect(detalhe?.tarefas.map((item) => item.id)).toEqual([minhaTarefa.id]);
    expect(detalhe?.tarefas[0].responsaveis).toEqual([expect.objectContaining({ voce: true, nome: "Interno A4" })]);
    expect(detalhe?.minhas.pendencias).toBe(1);
    expect(detalhe).not.toHaveProperty("numeroProposta");
    expect((await buscarTarefaParaColaborador(ctxInterno(), minhaTarefa.id))?.podeConcluirTarefa).toBe(true);
    await expect(concluirTarefa(ctxInterno(), minhaTarefa.id)).rejects.toThrow(/Administrador/);
  });

  it("colaborador externo responsável só por subtarefa vê o mesmo contexto restrito", async () => {
    const externoDireto = await ownerDb.usuario.create({
      data: { nome: "Externo de subtarefa", email: "externo-subtarefa@teste.local", perfil: "ADMIN_EXTERNO", pessoaEnvolvida: { create: { clienteId: cliente.id, nome: "Externo de subtarefa" } } },
    });
    const projetoExterno = await criarProjeto(ctxAdmin(), { clienteId: cliente.id, unidadeId: projetoUnidadeId(), nome: "Projeto de subtarefa externa" });
    const minhaTarefa = await criarTarefa(ctxAdmin(), { projetoId: projetoExterno.id, nome: "Tarefa visível ao externo", prazo: data("2026-09-10") });
    await criarTarefa(ctxAdmin(), { projetoId: projetoExterno.id, nome: "Tarefa invisível ao externo", prazo: data("2026-09-11") });
    await criarSubtarefa(ctxAdmin(), { tarefaId: minhaTarefa.id, titulo: "Item externo", atribuidoAUsuarioId: externoDireto.id });

    const projetoVisivel = await buscarProjetoAtribuido({ usuarioId: externoDireto.id, perfil: "ADMIN_EXTERNO" }, projetoExterno.id);
    expect(projetoVisivel?.cliente.razaoSocial).toBe(cliente.razaoSocial);
    expect(projetoVisivel?.tarefas.map((item) => item.id)).toEqual([minhaTarefa.id]);
  });

  it("divide as pendências entre os responsáveis visíveis e recalcula o quadro quando o acesso é só por item", async () => {
    const projeto = await criarProjeto(ctxAdmin(), { clienteId: cliente.id, unidadeId: projetoUnidadeId(), nome: "Quadro de pendências" });
    const prazo = data("2000-01-01");
    const minha = await criarTarefa(ctxAdmin(), { projetoId: projeto.id, nome: "Preparar parecer", prazo, responsavelUsuarioId: interno.id });
    await criarTarefa(ctxAdmin(), { projetoId: projeto.id, nome: "Conferir parecer", prazo, responsavelUsuarioId: admin.id });
    await criarSubtarefa(ctxAdmin(), { tarefaId: minha.id, titulo: "Enviar anexo", prazo, atribuidoAId: pessoa.id });
    await ownerDb.atribuicao.create({ data: { entidadeTipo: "TAREFA", entidadeId: minha.id, usuarioId: externo.id } });

    const atribuicao = await ownerDb.atribuicao.create({ data: { entidadeTipo: "PROJETO", entidadeId: projeto.id, usuarioId: interno.id } });
    expect((await buscarProjetoAtribuido(ctxInterno(), projeto.id))?.pendencias).toEqual({ suas: 1, externas: 1, outras: 1, total: 3 });
    await ownerDb.atribuicao.delete({ where: { id: atribuicao.id } });
    const parcial = await buscarProjetoAtribuido(ctxInterno(), projeto.id);
    expect(parcial?.tarefas.map(t => t.id)).toEqual([minha.id]);
    expect(parcial?.tarefas[0].subtarefas).toEqual([]);
    expect(parcial?.pendencias).toEqual({ suas: 1, externas: 0, outras: 0, total: 1 });
  });

  it("recusa responsável de subtarefa ausente ou que não pertence ao cliente", async () => {
    await expect(
      criarSubtarefa(ctxAdmin(), { tarefaId: tarefa.id, titulo: "Sem responsável", atribuidoAId: "" }),
    ).rejects.toThrow(/Selecione o responsável/);
    await expect(
      criarSubtarefa(ctxAdmin(), { tarefaId: tarefa.id, titulo: "Pessoa incorreta", atribuidoAId: "pessoa-inexistente" }),
    ).rejects.toThrow(/pessoa ativa deste cliente/);
    await expect(
      criarSubtarefa(ctxAdmin(), {
        tarefaId: tarefa.id,
        titulo: "Dois responsáveis",
        atribuidoAId: pessoa.id,
        atribuidoAUsuarioId: admin.id,
      }),
    ).rejects.toThrow(/apenas um responsável/);
  });

  it("colaborador não acessa CRUD administrativo", async () => {
    await expect(atualizarProjeto(ctxInterno(), projeto.id, { nome: "Tentativa" })).rejects.toThrow(/Administrador/);
    await expect(
      criarProjeto(ctxExterno(), { clienteId: cliente.id, nome: "Projeto proibido" }),
    ).rejects.toThrow(/Administrador/);
    await expect(
      criarSubtarefa(ctxExterno(), { tarefaId: tarefa.id, titulo: "Subtarefa proibida", atribuidoAId: pessoa.id }),
    ).rejects.toThrow(/não tem permissão para criar subtarefas/);
  });
});

describe("conclusão transacional", () => {
  it("colaborador solicita conclusão e a próxima ocorrência só é materializada após aprovação", async () => {
    const pedido = await solicitarConclusao(ctxExterno(), "TAREFA", tarefa.id);
    expect((await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } })).status).toBe(StatusTarefa.A_INICIAR);
    const antesDaAprovacao = await ownerDb.tarefa.count({ where: { serieId: tarefa.serieId } });
    await expect(solicitarConclusao(ctxExterno(), "TAREFA", tarefa.id)).rejects.toThrow(/pendente/);
    const resultado = await decidirSolicitacaoConclusao(ctxAdmin(), pedido.solicitacao.id, true);

    expect(resultado.aprovada).toBe(true);
    expect(resultado.proximaId).not.toBeNull();
    expect(await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } })).toMatchObject({ status: StatusTarefa.CONCLUIDO });
    const proxima = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: resultado.proximaId! } });
    expect(proxima.prazo).toEqual(data("2026-02-28"));
    expect(proxima.status).toBe(StatusTarefa.A_INICIAR);
    expect(proxima.prazoOriginal).toEqual(data("2026-01-31"));

    const quantidadeAntes = await ownerDb.tarefa.count({ where: { serieId: tarefa.serieId } });
    await expect(decidirSolicitacaoConclusao(ctxAdmin(), pedido.solicitacao.id, true)).rejects.toThrow(/já foi decidida/);
    const quantidadeDepois = await ownerDb.tarefa.count({ where: { serieId: tarefa.serieId } });
    expect(quantidadeAntes).toBe(antesDaAprovacao + 1);
    expect(quantidadeDepois).toBe(quantidadeAntes);
  });

  it("persiste e aplica o dia semanal escolhido na próxima ocorrência", async () => {
    const semanal = await criarTarefa(ctxAdmin(), {
      projetoId: projeto.id,
      nome: "Rotina toda terça",
      prazo: data("2026-09-10"),
      periodicidade: Periodicidade.SEMANAL,
      diaSemana: 2,
      responsavelId: pessoa.id,
    });

    expect(semanal.diaSemana).toBe(2);
    const pedido = await solicitarConclusao(ctxExterno(), "TAREFA", semanal.id);
    const resultado = await decidirSolicitacaoConclusao(ctxAdmin(), pedido.solicitacao.id, true);
    const proxima = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: resultado.proximaId! } });
    expect(proxima.prazo).toEqual(data("2026-09-15"));
    expect(proxima.diaSemana).toBe(2);
  });

  it("responsável conclui subtarefa, mas colaborador sem atribuição específica não consegue", async () => {
    const atribuida = await ownerDb.subtarefa.findFirstOrThrow({ where: { tarefaId: tarefa.id, atribuidoAId: pessoa.id } });
    const pedido = await solicitarConclusao(ctxExterno(), "SUBTAREFA", atribuida.id);
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: atribuida.id } })).status).toBe(StatusSubtarefa.EM_ANDAMENTO);
    await decidirSolicitacaoConclusao(ctxAdmin(), pedido.solicitacao.id, true);
    expect((await ownerDb.subtarefa.findUniqueOrThrow({ where: { id: atribuida.id } })).status).toBe(StatusSubtarefa.CONCLUIDO);

    const outra = await criarSubtarefa(ctxAdmin(), { tarefaId: tarefa.id, titulo: "Outra subtarefa", atribuidoAId: pessoa.id });
    const colega = await ownerDb.usuario.create({
      data: { nome: "Colega A4", email: "colega.a4@teste.local", perfil: "ADMIN_EXTERNO" },
    });
    await ownerDb.atribuicao.create({
      data: { usuarioId: colega.id, entidadeTipo: "TAREFA", entidadeId: tarefa.id },
    });
    await expect(concluirSubtarefa({ usuarioId: colega.id, perfil: "ADMIN_EXTERNO" }, outra.id)).rejects.toThrow(/Ação restrita ao Administrador/);
  });
});

describe("soft delete do núcleo", () => {
  it("desativa e reativa projeto sem marcar seus filhos", async () => {
    expect(await desativarOuReativar(ctxAdmin(), "projeto", projeto.id, false)).toEqual({ sucesso: true });
    const depoisDeDesativar = await ownerDb.projeto.findUniqueOrThrow({ where: { id: projeto.id } });
    const tarefaDepois = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } });
    expect(depoisDeDesativar.ativo).toBe(false);
    expect(tarefaDepois.ativo).toBe(true);

    expect(await desativarOuReativar(ctxAdmin(), "projeto", projeto.id, true)).toEqual({ sucesso: true });
    const depoisDeReativar = await ownerDb.projeto.findUniqueOrThrow({ where: { id: projeto.id } });
    expect(depoisDeReativar.ativo).toBe(true);
    expect(depoisDeReativar.desativadoEm).toBeNull();
    expect(depoisDeReativar.desativadoPor).toBeNull();
  });

  it("Administrador exclui tarefa apenas de forma lógica e pode restaurá-la", async () => {
    expect(await desativarOuReativar(ctxAdmin(), "tarefa", tarefa.id, false)).toEqual({ sucesso: true });
    const desativada = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } });
    expect(desativada.ativo).toBe(false);
    expect(desativada.desativadoPor).toBe(admin.id);
    expect(desativada.desativadoEm).not.toBeNull();

    await expect(desativarOuReativar(ctxExterno(), "tarefa", tarefa.id, true)).rejects.toThrow(/Administrador/);
    expect(await desativarOuReativar(ctxAdmin(), "tarefa", tarefa.id, true)).toEqual({ sucesso: true });
    const reativada = await ownerDb.tarefa.findUniqueOrThrow({ where: { id: tarefa.id } });
    expect(reativada.ativo).toBe(true);
    expect(reativada.desativadoEm).toBeNull();
    expect(reativada.desativadoPor).toBeNull();
  });
});
