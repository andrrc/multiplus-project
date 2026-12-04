import { afterAll, beforeAll, expect, it } from "vitest";
import { definirAtivo } from "@/lib/desativacao";
import { duplicarProjeto } from "@/lib/duplicar-projeto";
import { buscarProjetoPortal, carregarPainelPortal, listarUnidadesDoClienteLogado } from "@/lib/portal-cliente";
import { atualizarProjeto, criarProjeto } from "@/lib/projetos-tarefas";
import { atualizarUnidadeCliente, cadastrarUnidadeCliente } from "@/lib/unidades-cliente";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";

const dadosCliente = { segmento: "Teste", origemContato: "Teste" };
let admin: ContextoUsuario;
let cliente: ContextoUsuario;
let externo: ContextoUsuario;
let interno: ContextoUsuario;
let empresaId: string;
let outraEmpresaId: string;
let principalId: string;
let filialId: string;
let unidadeAlheia: string;
let legadoId: string;

beforeAll(async () => {
  await limparFixtures();
  // O projeto legado nasce antes da unidade principal, como os projetos anteriores à 5.1.
  const empresa = await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Empresa de unidades" } });
  legadoId = (await ownerDb.projeto.create({ data: { clienteId: empresa.id, nome: "Projeto legado" } })).id;
  await ownerDb.cliente.update({ where: { id: empresa.id }, data: { cnpj: "13MULTI5000448" } });
  const outra = await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Outra empresa", cnpj: "13MULTI5000529" } });
  empresaId = empresa.id;
  outraEmpresaId = outra.id;
  principalId = (await ownerDb.unidadeCliente.findFirstOrThrow({ where: { clienteId: empresaId, principal: true } })).id;
  unidadeAlheia = (await ownerDb.unidadeCliente.findFirstOrThrow({ where: { clienteId: outraEmpresaId, principal: true } })).id;

  const [usuarioAdmin, usuarioCliente, usuarioExterno, usuarioInterno] = await Promise.all([
    ownerDb.usuario.create({ data: { nome: "Admin Unidades", email: "admin.unidades@teste.local", perfil: "ADMIN" } }),
    ownerDb.usuario.create({ data: { nome: "Cliente Unidades", email: "cliente.unidades@teste.local", perfil: "CLIENTE", clienteId: empresaId } }),
    ownerDb.usuario.create({ data: { nome: "Externo Unidades", email: "externo.unidades@teste.local", perfil: "ADMIN_EXTERNO", clienteId: empresaId } }),
    ownerDb.usuario.create({ data: { nome: "Interno Unidades", email: "interno.unidades@teste.local", perfil: "ADMIN_INTERNO" } }),
  ]);
  admin = { usuarioId: usuarioAdmin.id, perfil: usuarioAdmin.perfil };
  cliente = { usuarioId: usuarioCliente.id, perfil: usuarioCliente.perfil };
  externo = { usuarioId: usuarioExterno.id, perfil: usuarioExterno.perfil };
  interno = { usuarioId: usuarioInterno.id, perfil: usuarioInterno.perfil };
  filialId = (await cadastrarUnidadeCliente(admin, empresaId, { nome: "Filial", cnpj: "12.abc.345/01de-35" })).id;
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

it("cria a unidade principal no mesmo cadastro e preserva o CNPJ canônico", async () => {
  const principal = await ownerDb.unidadeCliente.findUniqueOrThrow({ where: { id: principalId } });
  expect(principal).toMatchObject({ clienteId: empresaId, cnpj: "13MULTI5000448", principal: true, ativo: true });
  expect(await ownerDb.unidadeCliente.findUniqueOrThrow({ where: { id: filialId } })).toMatchObject({ cnpj: "12ABC34501DE35" });
  await expect(atualizarUnidadeCliente(admin, empresaId, principalId, { ativo: false })).rejects.toThrow("A unidade principal não pode ser desativada.");
  await expect(comoUsuario(admin, (tx) => tx.cliente.update({ where: { id: empresaId }, data: { cnpj: "13MULTI5000600" } })))
    .rejects.toThrow(/CNPJ de um cliente com unidades/);
});

it("reserva o CNPJ entre matrizes e filiais e trata cadastros concorrentes", async () => {
  const cnpj = "13MULTI5000790";
  const tentativas = await Promise.allSettled([
    cadastrarUnidadeCliente(admin, empresaId, { nome: "Filial repetida", cnpj }),
    cadastrarUnidadeCliente(admin, outraEmpresaId, { nome: "Filial concorrente", cnpj: cnpj.toLowerCase() }),
  ]);
  expect(tentativas.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(tentativas.find(({ status }) => status === "rejected")).toMatchObject({ reason: { message: "Este CNPJ já está cadastrado." } });
  expect(await ownerDb.unidadeCliente.count({ where: { cnpj } })).toBe(1);
  await expect(cadastrarUnidadeCliente(admin, empresaId, { nome: "Já cadastrada", cnpj: "13MULTI5000529" })).rejects.toThrow("Este CNPJ já está cadastrado.");
  await expect(comoUsuario(admin, (tx) => tx.cliente.create({ data: { ...dadosCliente, razaoSocial: "Duplicado", cnpj } }))).rejects.toThrow();
  expect(await ownerDb.cliente.count({ where: { cnpj } })).toBe(0);
});

it("limita a leitura de unidades ao cliente ativo e reserva a escrita à administração", async () => {
  const unidades = await comoUsuario(cliente, (tx) => tx.unidadeCliente.findMany({ select: { id: true } }));
  expect(unidades.map(({ id }) => id)).toEqual(expect.arrayContaining([principalId, filialId]));
  expect(unidades.map(({ id }) => id)).not.toContain(unidadeAlheia);
  for (const ctx of [cliente, interno, externo]) {
    await expect(cadastrarUnidadeCliente(ctx, empresaId, { nome: "Indevida", cnpj: "13MULTI5000871" })).rejects.toThrow(/Administrador/);
    await expect(comoUsuario(ctx, (tx) => tx.unidadeCliente.create({
      data: { clienteId: empresaId, nome: "Indevida", cnpj: "13MULTI5000871" },
    }))).rejects.toThrow(ctx === cliente ? /row-level security policy/i : /pessoa jurídica ativa/);
    expect(await comoUsuario(ctx, (tx) => tx.unidadeCliente.updateMany({ where: { id: filialId }, data: { nome: "Indevida" } }))).toEqual({ count: 0 });
  }
  for (const ctx of [interno, externo]) {
    expect(await comoUsuario(ctx, (tx) => tx.unidadeCliente.count())).toBe(0);
  }
  // Meu perfil do cliente (Fase 5.2) lista só as unidades ativas da própria empresa.
  const doPerfil = (await listarUnidadesDoClienteLogado(cliente)).map(({ id }) => id);
  expect(doPerfil).toEqual(expect.arrayContaining([principalId, filialId]));
  expect(doPerfil).not.toContain(unidadeAlheia);
  await expect(listarUnidadesDoClienteLogado(interno)).rejects.toThrow("Visão exclusiva do cliente.");
});

it("exige unidade na criação de PJ e impede vínculo cruzado e mudança de empresa da unidade", async () => {
  const dados = { clienteId: empresaId, nome: "Novo projeto" };
  await expect(criarProjeto(admin, dados)).rejects.toThrow("Escolha uma unidade ativa deste cliente.");
  await expect(criarProjeto(admin, { ...dados, unidadeId: unidadeAlheia })).rejects.toThrow("Escolha uma unidade ativa deste cliente.");
  await expect(comoUsuario(admin, (tx) => tx.projeto.create({ data: { ...dados, unidadeId: unidadeAlheia } })))
    .rejects.toThrow(/unidade ativa deste cliente/);
  await expect(comoUsuario(admin, (tx) => tx.unidadeCliente.update({ where: { id: filialId }, data: { clienteId: outraEmpresaId } })))
    .rejects.toThrow(/identidade da unidade/);
});

it("recusa no banco o projeto de PJ sem unidade, também na inserção direta e na troca de cliente", async () => {
  await expect(ownerDb.projeto.create({ data: { clienteId: empresaId, nome: "Inserção direta sem unidade" } }))
    .rejects.toThrow(/unidade ativa deste cliente/);
  await expect(comoUsuario(admin, (tx) => tx.projeto.create({ data: { clienteId: empresaId, nome: "Sem unidade" } })))
    .rejects.toThrow(/unidade ativa deste cliente/);
  expect(await ownerDb.projeto.count({ where: { nome: { in: ["Inserção direta sem unidade", "Sem unidade"] } } })).toBe(0);

  const pessoa = await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "PF que muda de cliente", tipo: "PESSOA_FISICA" } });
  const projetoPf = await ownerDb.projeto.create({ data: { clienteId: pessoa.id, nome: "Projeto que muda de cliente" } });
  await expect(ownerDb.projeto.update({ where: { id: projetoPf.id }, data: { clienteId: empresaId } }))
    .rejects.toThrow(/unidade ativa deste cliente/);
  expect(await ownerDb.projeto.update({ where: { id: projetoPf.id }, data: { clienteId: empresaId, unidadeId: principalId } }))
    .toMatchObject({ clienteId: empresaId, unidadeId: principalId });

  // O legado sem vínculo continua editável até a regularização.
  expect(await ownerDb.projeto.update({ where: { id: legadoId }, data: { descricao: "Edição do legado" } })).toMatchObject({ unidadeId: null });
});

it("filtra projetos e progresso no próprio cliente e trata id desconhecido e alheio da mesma forma", async () => {
  const [projetoFilial, projetoPrincipal, projetoAlheio] = await Promise.all([
    criarProjeto(admin, { clienteId: empresaId, unidadeId: filialId, nome: "Projeto da filial" }),
    criarProjeto(admin, { clienteId: empresaId, unidadeId: principalId, nome: "Projeto da principal" }),
    criarProjeto(admin, { clienteId: outraEmpresaId, unidadeId: unidadeAlheia, nome: "Projeto alheio" }),
  ]);
  await ownerDb.tarefa.createMany({ data: [
    { projetoId: projetoFilial.id, nome: "Concluída", status: "CONCLUIDO" },
    { projetoId: projetoPrincipal.id, nome: "Em aberto" },
  ] });

  const todas = await carregarPainelPortal(cliente);
  expect(todas.projetos.map(({ id }) => id)).toEqual(expect.arrayContaining([projetoFilial.id, projetoPrincipal.id, legadoId]));
  expect(todas.projetos.map(({ id }) => id)).not.toContain(projetoAlheio.id);
  const filtrado = await carregarPainelPortal(cliente, filialId);
  expect(filtrado.projetos).toHaveLength(1);
  expect(filtrado.projetos[0]).toMatchObject({ id: projetoFilial.id, conclusao: { total: 1, concluidas: 1 }, unidade: { nome: "Filial" } });
  expect(filtrado.unidades.find(({ id }) => id === filialId)).toEqual({ id: filialId, nome: "Filial" });
  const desconhecida = await carregarPainelPortal(cliente, "unidade-inexistente");
  expect(desconhecida).toMatchObject({ projetos: [], unidadeIndisponivel: true });
  expect(await carregarPainelPortal(cliente, unidadeAlheia)).toEqual(desconhecida);
  expect(await buscarProjetoPortal(cliente, projetoAlheio.id)).toBeNull();
  expect(await buscarProjetoPortal(cliente, projetoFilial.id)).toMatchObject({ unidade: { nome: "Filial" } });
});

it("preserva projetos antigos, registra a reatribuição e valida a unidade da cópia", async () => {
  expect(await atualizarProjeto(admin, legadoId, { nome: "Legado editado", unidadeId: null })).toMatchObject({ unidadeId: null });
  await expect(duplicarProjeto(admin, legadoId, empresaId)).rejects.toThrow(/Escolha uma unidade/);
  await atualizarProjeto(admin, legadoId, { nome: "Legado editado", unidadeId: principalId });
  await expect(atualizarProjeto(admin, legadoId, { nome: "Tentativa", unidadeId: null })).rejects.toThrow(/Escolha uma unidade/);
  expect(await ownerDb.historicoItem.findFirst({ where: { projetoId: legadoId, depois: "Unidade: Unidade principal" } }))
    .toMatchObject({ antes: "Unidade: sem vínculo", autorId: admin.usuarioId });

  const copia = await duplicarProjeto(admin, legadoId, empresaId, filialId);
  expect(await ownerDb.projeto.findUnique({ where: { id: copia.id } })).toMatchObject({ unidadeId: filialId });
  await expect(duplicarProjeto(admin, legadoId, empresaId, unidadeAlheia)).rejects.toThrow(/Escolha uma unidade/);
});

it("reserva o vínculo histórico e exige reativar a filial antes do projeto", async () => {
  const unidade = await cadastrarUnidadeCliente(admin, empresaId, { nome: "Unidade a desativar", cnpj: "13MULTI5000952" });
  const projeto = await criarProjeto(admin, { clienteId: empresaId, unidadeId: unidade.id, nome: "Projeto arquivável" });
  await expect(atualizarUnidadeCliente(admin, empresaId, unidade.id, { ativo: false })).rejects.toThrow(/1 projeto ativo/);
  await expect(comoUsuario(admin, (tx) => tx.unidadeCliente.update({ where: { id: unidade.id }, data: { ativo: false } })))
    .rejects.toThrow(/ainda tem projetos ativos/);
  await definirAtivo(admin, "projeto", projeto.id, false);
  await atualizarUnidadeCliente(admin, empresaId, unidade.id, { ativo: false });
  expect((await carregarPainelPortal(cliente, unidade.id)).unidadeIndisponivel).toBe(true);
  await expect(definirAtivo(admin, "projeto", projeto.id, true)).rejects.toThrow(/unidade ativa deste cliente/);
  await expect(comoUsuario(admin, (tx) => tx.projeto.update({
    where: { id: projeto.id }, data: { ativo: true, desativadoEm: null, desativadoPor: null, unidadeId: principalId },
  }))).rejects.toThrow(/vínculo à unidade não pode mudar na reativação/);
  await expect(cadastrarUnidadeCliente(admin, empresaId, { nome: "Unidade repetida", cnpj: unidade.cnpj })).rejects.toThrow(/já está cadastrado/);
  await atualizarUnidadeCliente(admin, empresaId, unidade.id, { ativo: true });
  expect(await definirAtivo(admin, "projeto", projeto.id, true)).toEqual({ sucesso: true });
  expect(await ownerDb.projeto.findUnique({ where: { id: projeto.id } })).toMatchObject({ unidadeId: unidade.id, ativo: true });
});

it("não deixa um projeto ativo em unidade desativada quando as operações concorrem", async () => {
  const unidade = await cadastrarUnidadeCliente(admin, empresaId, { nome: "Unidade concorrente", cnpj: "13MULTI5001096" });
  const resultado = await Promise.allSettled([
    criarProjeto(admin, { clienteId: empresaId, unidadeId: unidade.id, nome: "Projeto concorrente" }),
    atualizarUnidadeCliente(admin, empresaId, unidade.id, { ativo: false }),
  ]);
  expect(resultado.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  const persistida = await ownerDb.unidadeCliente.findUniqueOrThrow({
    where: { id: unidade.id },
    select: { ativo: true, _count: { select: { projetos: { where: { ativo: true } } } } },
  });
  expect(persistida._count.projetos).toBe(persistida.ativo ? 1 : 0);
});

it("preserva o fluxo de pessoa física e o acesso sem seletor", async () => {
  const pessoa = await ownerDb.cliente.create({ data: { ...dadosCliente, razaoSocial: "Pessoa sem unidade", tipo: "PESSOA_FISICA" } });
  const usuario = await ownerDb.usuario.create({ data: { nome: "Pessoa", perfil: "CLIENTE", email: "pf.unidades@teste.local", clienteId: pessoa.id } });
  const projeto = await criarProjeto(admin, { clienteId: pessoa.id, nome: "Projeto de PF" });
  expect(projeto.unidadeId).toBeNull();
  await expect(cadastrarUnidadeCliente(admin, pessoa.id, { nome: "Inválida", cnpj: "13MULTI5001177" })).rejects.toThrow(/pessoa jurídica ativa/);
  await expect(criarProjeto(admin, { clienteId: pessoa.id, unidadeId: principalId, nome: "Inválido" })).rejects.toThrow(/pessoa física/);
  const painel = await carregarPainelPortal({ usuarioId: usuario.id, perfil: "CLIENTE" });
  expect(painel.unidades).toEqual([]);
  expect(painel.projetos).toMatchObject([{ id: projeto.id, unidade: null }]);
});
