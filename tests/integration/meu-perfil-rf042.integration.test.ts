/**
 * RF-042 — perfil próprio do usuário (Tela A6).
 *
 * É a única escrita liberada a todo perfil autenticado, e ela toca `senhaHash`. A auditoria
 * da Sprint 3 (§ 5.4) encontrou o requisito sem nenhum teste: a regra central — trocar a
 * senha **informando a senha atual** — não era verificada por nada.
 *
 * Os testes de senha conferem o hash no banco, e não só o retorno da função: um `return`
 * dizendo "recusado" enquanto a coluna já foi reescrita passaria por qualquer asserção feita
 * apenas sobre o valor devolvido.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { appDb, comoUsuario, ownerDb, limparFixtures, fecharConexoes } from "./setup/helpers";
import { alterarMinhaSenha, atualizarMeusDados } from "@/lib/usuarios";
import { hashSenha, verificarSenha } from "@/lib/senha";

const SENHA_ATUAL = "multiplus2026";
const SENHA_NOVA = "ambiental2027";

async function criarColaborador(email: string, comSenha = true) {
  return ownerDb.usuario.create({
    data: {
      nome: "Joana Colaboradora",
      email,
      perfil: "ADMIN_INTERNO",
      senhaHash: comSenha ? await hashSenha(SENHA_ATUAL) : null,
    },
  });
}

function hashNoBanco(usuarioId: string) {
  return ownerDb.usuario
    .findUniqueOrThrow({ where: { id: usuarioId }, select: { senhaHash: true } })
    .then((u) => u.senhaHash);
}

beforeEach(async () => {
  await limparFixtures();
});

afterEach(async () => {
  await limparFixtures();
});

afterAll(async () => {
  await fecharConexoes();
});

describe("RF-042 — trocar a própria senha exige a senha atual", () => {
  it("senha atual correta troca a senha", async () => {
    const usuario = await criarColaborador("troca.ok@teste.local");
    const ctx = { usuarioId: usuario.id, perfil: "ADMIN_INTERNO" as const };

    expect(await alterarMinhaSenha(ctx, SENHA_ATUAL, SENHA_NOVA)).toEqual({ sucesso: true });

    const hash = await hashNoBanco(usuario.id);
    expect(hash).not.toBe(usuario.senhaHash);
    expect(await verificarSenha(SENHA_NOVA, hash!)).toBe(true);
    expect(await verificarSenha(SENHA_ATUAL, hash!)).toBe(false);
  });

  it("senha atual errada é recusada e o hash permanece inalterado", async () => {
    const usuario = await criarColaborador("troca.errada@teste.local");
    const ctx = { usuarioId: usuario.id, perfil: "ADMIN_INTERNO" as const };

    expect(await alterarMinhaSenha(ctx, "nao-e-a-minha-senha", SENHA_NOVA)).toEqual({
      sucesso: false,
      motivo: "senha_atual_incorreta",
    });

    // O ponto do teste: a sessão estar aberta não substitui a senha atual, e a recusa não
    // pode ter escrito nada antes de recusar.
    expect(await hashNoBanco(usuario.id)).toBe(usuario.senhaHash);
  });

  it("nova senha fora da política é recusada, mesmo com a senha atual correta", async () => {
    const usuario = await criarColaborador("troca.fraca@teste.local");
    const ctx = { usuarioId: usuario.id, perfil: "ADMIN_INTERNO" as const };

    // "curta" falha em tamanho e em número (RF-032, src/lib/politica-senha.ts).
    expect(await alterarMinhaSenha(ctx, SENHA_ATUAL, "curta")).toEqual({
      sucesso: false,
      motivo: "senha_fraca",
    });

    expect(await hashNoBanco(usuario.id)).toBe(usuario.senhaHash);
  });

  it("quem nunca ativou o acesso não troca senha por aqui — usa o link do convite", async () => {
    const usuario = await criarColaborador("troca.semsenha@teste.local", false);
    const ctx = { usuarioId: usuario.id, perfil: "ADMIN_INTERNO" as const };

    expect(await alterarMinhaSenha(ctx, "", SENHA_NOVA)).toEqual({
      sucesso: false,
      motivo: "sem_senha",
    });

    // Continua sem senha: o caminho de primeiro acesso é o token (RF-030), não este.
    expect(await hashNoBanco(usuario.id)).toBeNull();
  });

  it("a senha de outra pessoa não é alcançada pelo contexto de quem chama", async () => {
    const eu = await criarColaborador("troca.eu@teste.local");
    const outra = await criarColaborador("troca.outra@teste.local");
    const ctx = { usuarioId: eu.id, perfil: "ADMIN_INTERNO" as const };

    await alterarMinhaSenha(ctx, SENHA_ATUAL, SENHA_NOVA);

    // A função só mexe na linha da sessão (ctx.usuarioId); a da outra pessoa fica intacta.
    expect(await hashNoBanco(outra.id)).toBe(outra.senhaHash);
  });
});

describe("RF-042 — editar o próprio nome", () => {
  it("o colaborador grava o próprio nome", async () => {
    const usuario = await criarColaborador("nome.colaborador@teste.local");
    const ctx = { usuarioId: usuario.id, perfil: "ADMIN_INTERNO" as const };

    expect(await atualizarMeusDados(ctx, { nome: "  Joana C. Silva  " })).toEqual({ sucesso: true });

    const depois = await ownerDb.usuario.findUniqueOrThrow({ where: { id: usuario.id } });
    expect(depois.nome).toBe("Joana C. Silva");
  });

  it("o Administrador também grava o próprio nome", async () => {
    const admin = await ownerDb.usuario.create({
      data: { nome: "Talita", email: "nome.admin@teste.local", perfil: "ADMIN" },
    });
    const ctx = { usuarioId: admin.id, perfil: "ADMIN" as const };

    expect(await atualizarMeusDados(ctx, { nome: "Talita Múltiplus" })).toEqual({ sucesso: true });

    const depois = await ownerDb.usuario.findUniqueOrThrow({ where: { id: admin.id } });
    expect(depois.nome).toBe("Talita Múltiplus");
  });

  it("nome em branco é recusado e não apaga o que estava lá", async () => {
    const usuario = await criarColaborador("nome.branco@teste.local");
    const ctx = { usuarioId: usuario.id, perfil: "ADMIN_INTERNO" as const };

    expect(await atualizarMeusDados(ctx, { nome: "   " })).toEqual({
      sucesso: false,
      motivo: "nome_obrigatorio",
    });

    const depois = await ownerDb.usuario.findUniqueOrThrow({ where: { id: usuario.id } });
    expect(depois.nome).toBe("Joana Colaboradora");
  });
});

describe("Fase 6.4 — editar o próprio telefone", () => {
  it.each(["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO", "CLIENTE"] as const)(
    "permite que %s edite e remova o telefone",
    async (perfil) => {
      const cliente = perfil === "CLIENTE"
        ? await ownerDb.cliente.create({ data: { razaoSocial: "Cliente do perfil", segmento: "Teste", origemContato: "Teste" } })
        : null;
      const usuario = await ownerDb.usuario.create({
        data: { nome: "Conta com telefone", email: "telefone@teste.local", perfil, clienteId: cliente?.id },
      });
      const ctx = { usuarioId: usuario.id, perfil };

      expect(await atualizarMeusDados(ctx, { telefone: "+55 11 98765-4321" })).toEqual({ sucesso: true });
      expect(await ownerDb.usuario.findUniqueOrThrow({ where: { id: usuario.id } })).toMatchObject({
        nome: usuario.nome, telefone: "(11) 98765-4321",
      });

      expect(await atualizarMeusDados(ctx, { telefone: "" })).toEqual({ sucesso: true });
      expect(await ownerDb.usuario.findUniqueOrThrow({ where: { id: usuario.id } })).toMatchObject({
        nome: usuario.nome, telefone: null,
      });
    },
  );

  it("recusa um telefone inválido sem gravar o nome junto e preserva o número antigo ao editar só o nome", async () => {
    const usuario = await criarColaborador("telefone.legado@teste.local", false);
    const ctx = { usuarioId: usuario.id, perfil: usuario.perfil };
    const where = { id: usuario.id };
    await ownerDb.usuario.update({ where, data: { telefone: "1123456789" } });

    expect(await atualizarMeusDados(ctx, { nome: "Nome novo", telefone: "112345678" })).toEqual({
      sucesso: false,
      motivo: "telefone_invalido",
    });
    expect(await ownerDb.usuario.findUniqueOrThrow({ where })).toMatchObject({ nome: usuario.nome, telefone: "1123456789" });

    expect(await atualizarMeusDados(ctx, { nome: "Nome novo" })).toEqual({ sucesso: true });
    expect(await ownerDb.usuario.findUniqueOrThrow({ where })).toMatchObject({ nome: "Nome novo", telefone: "1123456789" });
  });

  it("limita a edição à sessão e mantém a escrita direta na tabela restrita", async () => {
    const usuario = await criarColaborador("telefone.eu@teste.local", false);
    const outra = await criarColaborador("telefone.outra@teste.local", false);
    const ctx = { usuarioId: usuario.id, perfil: usuario.perfil };

    expect(await comoUsuario(ctx, (tx) => tx.usuario.updateMany({
      where: { id: usuario.id },
      data: { email: "alterado@teste.local", perfil: "ADMIN", ativo: false },
    }))).toEqual({ count: 0 });
    expect(await comoUsuario(ctx, (tx) => tx.usuario.updateMany({
      where: { id: outra.id }, data: { telefone: "(11) 98765-4321" },
    }))).toEqual({ count: 0 });
    expect(await comoUsuario(ctx, (tx) => tx.$queryRaw`
      SELECT public.atualizar_meus_dados('Nome novo', '123') AS salvou
    `)).toEqual([{ salvou: false }]);

    expect(await atualizarMeusDados(ctx, { nome: "Nome novo", telefone: "11987654321" })).toEqual({ sucesso: true });
    expect(await ownerDb.usuario.findUniqueOrThrow({ where: { id: usuario.id } })).toMatchObject({
      nome: "Nome novo", telefone: "(11) 98765-4321", email: usuario.email, perfil: usuario.perfil, ativo: true,
    });
    expect(await ownerDb.usuario.findUniqueOrThrow({ where: { id: outra.id } })).toMatchObject({
      nome: outra.nome, telefone: null,
    });
  });

  it("nega gravação sem contexto, com perfil divergente ou com conta inativa", async () => {
    const usuario = await criarColaborador("telefone.inativo@teste.local", false);

    expect(await appDb.$queryRaw`
      SELECT public.atualizar_meus_dados(NULL, '(11) 98765-4321') AS salvou
    `).toEqual([{ salvou: false }]);
    expect(await atualizarMeusDados({ usuarioId: usuario.id, perfil: "ADMIN" }, { telefone: "11987654321" }))
      .toEqual({ sucesso: false, motivo: "nao_atualizado" });

    await ownerDb.usuario.update({ where: { id: usuario.id }, data: { ativo: false } });
    expect(await atualizarMeusDados({ usuarioId: usuario.id, perfil: usuario.perfil }, { telefone: "11987654321" }))
      .toEqual({ sucesso: false, motivo: "nao_atualizado" });
    expect(await ownerDb.usuario.findUniqueOrThrow({ where: { id: usuario.id } })).toMatchObject({ telefone: null });
  });
});
