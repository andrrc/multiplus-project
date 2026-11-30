import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Perfil } from "@prisma/client";
import { renderToStaticMarkup } from "react-dom/server";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb, type ContextoUsuario } from "./setup/helpers";
import InstrucoesPage from "@/app/(painel)/instrucoes/page";
import { GET } from "@/app/api/instrucoes/modelos/[id]/route";
import { cadastrarModeloInstrucao, type ContatoCoordenador } from "@/lib/instrucoes";
import { exigirAcessoARota, obterContexto } from "@/server/auth/contexto";
import { lerObjeto, removerObjeto } from "@/lib/storage";

vi.mock("@/server/auth/contexto", () => ({ exigirAcessoARota: vi.fn(), obterContexto: vi.fn() }));
vi.mock("@/lib/storage", () => ({
  armazenarModeloInstrucao: vi.fn(async (_dados: Buffer, _tipo: string, extensao: string) =>
    `modelos/00000000-0000-4000-8000-000000000001.${extensao}`),
  lerObjeto: vi.fn(),
  removerObjeto: vi.fn(async () => undefined),
}));

let admin: ContextoUsuario;
let interno: ContextoUsuario;
let externo: ContextoUsuario;
let externoAlheio: ContextoUsuario;
let externoSemItens: ContextoUsuario;
let cliente: ContextoUsuario;
let tarefaId: string;
let subtarefaId: string;
let tarefaAlheiaId: string;

async function criarUsuario(nome: string, perfil: Perfil, telefone?: string): Promise<ContextoUsuario> {
  const { id } = await ownerDb.usuario.create({
    data: { nome, email: `${nome.replaceAll(" ", ".")}@instrucoes.teste`, perfil, telefone },
  });
  return { usuarioId: id, perfil };
}

beforeAll(async () => {
  await ownerDb.modeloInstrucao.deleteMany();
  await limparFixtures();
  admin = await criarUsuario("Admin", "ADMIN");
  interno = await criarUsuario("Coordenador A", "ADMIN_INTERNO", "11912345678");
  const outroInterno = await criarUsuario("Coordenador B", "ADMIN_INTERNO", "21912345678");
  const internoDoOutroProjeto = await criarUsuario("Coordenador alheio", "ADMIN_INTERNO", "31912345678");
  externo = await criarUsuario("Externo", "ADMIN_EXTERNO");
  externoAlheio = await criarUsuario("Externo alheio", "ADMIN_EXTERNO");
  externoSemItens = await criarUsuario("Externo sem itens", "ADMIN_EXTERNO");
  cliente = await criarUsuario("Cliente", "CLIENTE");

  const cadastro = await ownerDb.cliente.create({
    data: { razaoSocial: "Cliente Instruções", segmento: "Teste", origemContato: "Teste" },
  });
  const projeto = await ownerDb.projeto.create({ data: { clienteId: cadastro.id, nome: "Projeto A" } });
  const projetoAlheio = await ownerDb.projeto.create({ data: { clienteId: cadastro.id, nome: "Projeto B" } });
  await ownerDb.atribuicao.createMany({ data: [
    { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    { usuarioId: outroInterno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    { usuarioId: internoDoOutroProjeto.usuarioId, entidadeTipo: "PROJETO", entidadeId: projetoAlheio.id },
  ] });
  const tarefa = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa atribuída" } });
  tarefaId = tarefa.id;
  await ownerDb.atribuicao.create({ data: { usuarioId: externo.usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefa.id } });
  const pai = await ownerDb.tarefa.create({ data: { projetoId: projeto.id, nome: "Tarefa só contextual" } });
  const subtarefa = await ownerDb.subtarefa.create({
    data: { tarefaId: pai.id, titulo: "Subtarefa própria", atribuidoAUsuarioId: externo.usuarioId },
  });
  subtarefaId = subtarefa.id;
  await ownerDb.subtarefa.create({
    data: { tarefaId: tarefa.id, titulo: "Subtarefa alheia", atribuidoAUsuarioId: externoAlheio.usuarioId },
  });
  await ownerDb.subtarefa.create({
    data: { tarefaId: tarefa.id, titulo: "Subtarefa desativada", atribuidoAUsuarioId: externo.usuarioId, ativo: false },
  });
  const tarefaAlheia = await ownerDb.tarefa.create({
    data: { projetoId: projetoAlheio.id, nome: "Tarefa alheia", responsavelUsuarioId: externoAlheio.usuarioId },
  });
  tarefaAlheiaId = tarefaAlheia.id;
});

afterEach(async () => {
  vi.clearAllMocks();
  await ownerDb.modeloInstrucao.deleteMany();
  await ownerDb.configuracaoInstrucao.update({ where: { id: 1 }, data: { contatoGeralNome: null } });
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

function cadastrar(ctx: ContextoUsuario, identificador: string, criadoPorId = ctx.usuarioId) {
  return comoUsuario(ctx, (tx) => tx.modeloInstrucao.create({ data: {
    titulo: "Modelo de teste", chave: `modelos/${identificador}.pdf`, nomeOriginal: "teste.pdf",
    tipo: "application/pdf", tamanhoBytes: 50, criadoPorId,
  } }));
}

function contatos(ctx: ContextoUsuario) {
  return comoUsuario(ctx, (tx) => tx.$queryRaw<ContatoCoordenador[]>`SELECT * FROM contatos_do_externo()`);
}

describe("Instruções com a role restrita", () => {
  it("permite ler a configuração a ADMIN e externo, mas só ADMIN a altera", async () => {
    const ler = (ctx: ContextoUsuario) => comoUsuario(ctx, (tx) => tx.configuracaoInstrucao.findUnique({ where: { id: 1 } }));
    const atualizar = (ctx: ContextoUsuario) => comoUsuario(ctx, (tx) => tx.configuracaoInstrucao.updateMany({
      where: { id: 1 }, data: { contatoGeralNome: "Múltiplus" },
    }));
    await expect(atualizar(admin)).resolves.toEqual({ count: 1 });
    await expect(ler(externo)).resolves.toMatchObject({ contatoGeralNome: "Múltiplus" });
    for (const ctx of [externo, interno, cliente]) {
      await expect(atualizar(ctx)).resolves.toEqual({ count: 0 });
    }
    for (const ctx of [interno, cliente]) await expect(ler(ctx)).resolves.toBeNull();
  });

  it("só ADMIN cadastra e desativa modelos, com autoria da própria sessão", async () => {
    for (const ctx of [externo, interno, cliente]) await expect(cadastrar(ctx, ctx.perfil)).rejects.toThrow(/row.level security/i);
    await expect(cadastrar(admin, "autoria-alheia", interno.usuarioId)).rejects.toThrow(/row.level security/i);
    const { id } = await cadastrar(admin, "permitido");
    const alterar = (ctx: ContextoUsuario, ativo: boolean) => comoUsuario(ctx, (tx) => tx.modeloInstrucao.updateMany({
      where: { id }, data: { ativo },
    }));
    await expect(alterar(externo, false)).resolves.toEqual({ count: 0 });
    await expect(alterar(interno, false)).resolves.toEqual({ count: 0 });
    await expect(alterar(cliente, false)).resolves.toEqual({ count: 0 });
    await expect(alterar(admin, false)).resolves.toEqual({ count: 1 });
    await expect(alterar(admin, true)).resolves.toEqual({ count: 0 });
    await expect(comoUsuario(admin, (tx) => tx.modeloInstrucao.deleteMany({ where: { id } }))).rejects.toThrow(/permission denied/i);
  });

  it("aplica o limite de 10 ativos mesmo quando dois cadastros disputam a última vaga", async () => {
    for (let numero = 0; numero < 9; numero += 1) await cadastrar(admin, `modelo-${numero}`);
    const cadastros = await Promise.allSettled([cadastrar(admin, "concorrente-a"), cadastrar(admin, "concorrente-b")]);
    expect(cadastros.filter((resultado) => resultado.status === "fulfilled")).toHaveLength(1);
    expect(cadastros.find((resultado) => resultado.status === "rejected")).toMatchObject({
      reason: { message: expect.stringContaining("no máximo 10 modelos ativos") },
    });
    await expect(comoUsuario(admin, (tx) => tx.modeloInstrucao.count({ where: { ativo: true } }))).resolves.toBe(10);
  });

  it("retorna os coordenadores e somente os itens próprios de cada externo", async () => {
    const itens = [{ id: subtarefaId, nome: "Subtarefa própria" }, { id: tarefaId, nome: "Tarefa atribuída" }];
    await expect(contatos(externo)).resolves.toEqual([
      { nome: "Coordenador A", telefone: "11912345678", itens },
      { nome: "Coordenador B", telefone: "21912345678", itens },
    ]);
    await expect(contatos(externoAlheio)).resolves.toContainEqual({
      nome: "Coordenador alheio", telefone: "31912345678", itens: [{ id: tarefaAlheiaId, nome: "Tarefa alheia" }],
    });
    for (const ctx of [externoSemItens, admin, interno, cliente]) await expect(contatos(ctx)).resolves.toEqual([]);
  });

  it("mostra cada nome de item aberto uma vez no contato do coordenador, inclusive em séries recorrentes", async () => {
    const externoDaSerie = await criarUsuario("Externo da série", "ADMIN_EXTERNO");
    const cadastro = await ownerDb.cliente.create({
      data: { razaoSocial: "Cliente da série", segmento: "Teste", origemContato: "Teste" },
    });
    const projeto = await ownerDb.projeto.create({ data: { clienteId: cadastro.id, nome: "Projeto da série" } });
    await ownerDb.atribuicao.create({
      data: { usuarioId: interno.usuarioId, entidadeTipo: "PROJETO", entidadeId: projeto.id },
    });
    const itemDoExterno = { projetoId: projeto.id, responsavelUsuarioId: externoDaSerie.usuarioId };
    const serie = { ...itemDoExterno, nome: "Vistoria recorrente", serieId: "serie-instrucoes", periodicidade: "MENSAL" } as const;
    await ownerDb.tarefa.create({
      data: { ...serie, prazo: new Date("2026-09-10"), status: "CONCLUIDO" },
    });
    const atual = await ownerDb.tarefa.create({
      data: { ...serie, prazo: new Date("2026-10-10"), status: "EM_ANDAMENTO" },
    });
    const futura = await ownerDb.tarefa.create({
      data: { ...serie, prazo: new Date("2026-11-10"), status: "A_INICIAR" },
    });
    await ownerDb.tarefa.createMany({ data: [
      { ...itemDoExterno, nome: "Tarefa concluída", status: "CONCLUIDO" },
      { ...itemDoExterno, nome: "Tarefa cancelada", status: "CANCELADO" },
    ] });
    const subtarefa = await ownerDb.subtarefa.create({
      data: { tarefaId: atual.id, atribuidoAUsuarioId: externoDaSerie.usuarioId, titulo: "Revisão aberta" },
    });
    await ownerDb.subtarefa.createMany({ data: [
      { tarefaId: atual.id, atribuidoAUsuarioId: externoDaSerie.usuarioId, titulo: "Revisão concluída", status: "CONCLUIDO" },
      { tarefaId: atual.id, atribuidoAUsuarioId: externoDaSerie.usuarioId, titulo: "Revisão cancelada", status: "CANCELADO" },
    ] });

    vi.mocked(exigirAcessoARota).mockResolvedValue(externoDaSerie);
    const html = renderToStaticMarkup(await InstrucoesPage());
    expect(html).toContain("Coordena: Revisão aberta, Vistoria recorrente</p>");
    const itens = [
      { id: subtarefa.id, nome: "Revisão aberta" },
      { id: atual.id, nome: "Vistoria recorrente" },
      { id: futura.id, nome: "Vistoria recorrente" },
    ];
    const coordenadores = await contatos(externoDaSerie);
    expect(coordenadores).toEqual([
      { nome: "Coordenador A", telefone: "11912345678", itens: expect.arrayContaining(itens) },
    ]);
    expect(coordenadores[0].itens).toHaveLength(itens.length);
  });

  it("informa no aviso de privacidade os dados de cadastro, as mensagens e o registro do último acesso", async () => {
    vi.mocked(exigirAcessoARota).mockResolvedValue(externoSemItens);
    const html = renderToStaticMarkup(await InstrucoesPage());
    expect(html).toContain("seus dados de cadastro (nome, e-mail e telefone), os arquivos que você envia, a data e a hora de cada envio, as mensagens que você escreve nas tarefas e o momento do seu último acesso");
    expect(html).not.toContain("telefone e setor");
  });

  it("entrega um modelo ativo apenas a ADMIN e externo e responde 404 indistinto nos demais casos", async () => {
    const conteudo = Buffer.from("%PDF-1.7");
    await cadastrarModeloInstrucao(admin, "Laudo de referência", new File([new Uint8Array(conteudo)], "Referência.pdf"));
    const { id } = await ownerDb.modeloInstrucao.findFirstOrThrow();
    vi.mocked(lerObjeto).mockResolvedValue(conteudo);
    const baixar = (idModelo: string, sufixo = "?download=1") => GET(
      new Request(`http://localhost/api/instrucoes/modelos/${idModelo}${sufixo}`),
      { params: Promise.resolve({ id: idModelo }) },
    );
    for (const ctx of [admin, externo]) {
      vi.mocked(obterContexto).mockResolvedValue(ctx);
      const resposta = await baixar(id);
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get("Content-Type")).toBe("application/pdf");
      expect(resposta.headers.get("Content-Disposition")).toBe("attachment; filename*=UTF-8''Refer%C3%AAncia.pdf");
      expect(resposta.headers.get("Cache-Control")).toBe("private, no-store");
      expect(resposta.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(await resposta.text()).toBe(conteudo.toString());
    }
    const pdfInline = await baixar(id, "");
    expect(pdfInline.status).toBe(200);
    expect(pdfInline.headers.get("Content-Disposition")).toBeNull();

    vi.mocked(lerObjeto).mockClear();
    const semArquivo = await baixar("inexistente");
    const corpo404 = await semArquivo.text();
    expect(semArquivo.status).toBe(404);
    for (const ctx of [interno, cliente, null]) {
      if (ctx) vi.mocked(obterContexto).mockResolvedValue(ctx);
      else vi.mocked(obterContexto).mockRejectedValue(new Error("Sem sessão"));
      const resposta = await baixar(id);
      expect(resposta.status).toBe(404);
      expect(await resposta.text()).toBe(corpo404);
    }
    await comoUsuario(admin, (tx) => tx.modeloInstrucao.updateMany({ where: { id }, data: { ativo: false } }));
    for (const ctx of [admin, externo]) {
      vi.mocked(obterContexto).mockResolvedValue(ctx);
      const resposta = await baixar(id);
      expect(resposta.status).toBe(404);
      expect(await resposta.text()).toBe(corpo404);
    }
    expect(lerObjeto).not.toHaveBeenCalled();
    expect(removerObjeto).not.toHaveBeenCalled();
  });

  it("remove o objeto recém-enviado se o banco rejeitar o cadastro pelo limite de modelos", async () => {
    for (let numero = 0; numero < 10; numero += 1) await cadastrar(admin, `modelo-${numero}`);
    await expect(cadastrarModeloInstrucao(admin, "Além do limite", new File(["coluna\nlinha"], "modelo.csv")))
      .rejects.toThrow(/no máximo 10 modelos ativos/);
    expect(removerObjeto).toHaveBeenCalledWith("modelos/00000000-0000-4000-8000-000000000001.csv");
  });
});
