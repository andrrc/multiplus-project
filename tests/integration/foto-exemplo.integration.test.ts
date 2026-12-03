import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb } from "./setup/helpers";

const contextoSimulado = vi.hoisted(() => ({ atual: null as null | { usuarioId: string; perfil: "ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO" | "CLIENTE" } }));
vi.mock("@/server/auth/contexto", () => ({ obterContexto: vi.fn(async () => {
  if (!contextoSimulado.atual) throw new Error("Sessão ausente");
  return contextoSimulado.atual;
}) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// O CI da integração só oferece PostgreSQL. O cliente simula as operações do bucket em memória.
vi.mock("minio", () => ({
  Client: class {
    private objetos = new Map<string, Buffer>();

    async bucketExists() { return true; }
    async setBucketPolicy() {}
    async putObject(bucket: string, chave: string, dados: Buffer) {
      this.objetos.set(`${bucket}/${chave}`, Buffer.from(dados));
    }
    async getObject(bucket: string, chave: string) {
      const dados = this.objetos.get(`${bucket}/${chave}`);
      if (!dados) throw new Error(`Objeto ausente: ${chave}`);
      return Readable.from([dados]);
    }
    async removeObject(bucket: string, chave: string) {
      this.objetos.delete(`${bucket}/${chave}`);
    }
  },
}));
vi.mock("@/lib/storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/storage")>(),
  lerFotoExemplo: vi.fn(async () => ({ dados: Buffer.from([0xff, 0xd8, 0xff]), tipo: "image/jpeg" })),
}));

import { atualizarTarefaAction } from "@/app/(painel)/projetos/actions";
import { GET } from "@/app/api/comprovantes/exemplo/[tipo]/[id]/route";
import { duplicarProjeto } from "@/lib/duplicar-projeto";
import * as projetosTarefas from "@/lib/projetos-tarefas";
import { lerObjeto } from "@/lib/storage";

const chaveTarefa = "exemplos/tarefa-compartilhada.jpg";
const chaveSubtarefa = "exemplos/subtarefa-compartilhada.webp";
let admin: { id: string };
let interno: { id: string };
let outroInterno: { id: string };
let externo: { id: string };
let externoAlheio: { id: string };
let clienteUsuario: { id: string };
let projetoId: string;
let tarefaId: string;
let tarefaAlheiaId: string;
let subtarefaId: string;
let clienteId: string;

const ctx = (usuarioId: string, perfil: "ADMIN" | "ADMIN_INTERNO" | "ADMIN_EXTERNO" | "CLIENTE") => ({ usuarioId, perfil });
const ler = (tipo: string, id: string) => GET(new Request("http://localhost"), { params: Promise.resolve({ tipo, id }) });

beforeAll(async () => {
  await limparFixtures();
  clienteId = (await ownerDb.cliente.create({ data: { razaoSocial: "Cliente Foto Exemplo", cnpj: "55999999000116", segmento: "Industrial", origemContato: "Teste" } })).id;
  const pessoa = await ownerDb.pessoaEnvolvida.create({ data: { clienteId, nome: "Externo da foto", temAcesso: true } });
  const pessoaAlheia = await ownerDb.pessoaEnvolvida.create({ data: { clienteId, nome: "Outro externo da foto", temAcesso: true } });
  admin = await ownerDb.usuario.create({ data: { nome: "Admin Foto", email: "admin-foto@teste.local", perfil: "ADMIN" } });
  interno = await ownerDb.usuario.create({ data: { nome: "Interno Foto", email: "interno-foto@teste.local", perfil: "ADMIN_INTERNO" } });
  outroInterno = await ownerDb.usuario.create({ data: { nome: "Outro Interno Foto", email: "outro-interno-foto@teste.local", perfil: "ADMIN_INTERNO" } });
  externo = await ownerDb.usuario.create({ data: { nome: "Externo Foto", email: "externo-foto@teste.local", perfil: "ADMIN_EXTERNO", pessoaEnvolvidaId: pessoa.id } });
  externoAlheio = await ownerDb.usuario.create({ data: { nome: "Outro Externo Foto", email: "externo-alheio-foto@teste.local", perfil: "ADMIN_EXTERNO", pessoaEnvolvidaId: pessoaAlheia.id } });
  clienteUsuario = await ownerDb.usuario.create({ data: { nome: "Cliente Foto", email: "cliente-foto@teste.local", perfil: "CLIENTE", clienteId } });
  projetoId = (await ownerDb.projeto.create({ data: { clienteId, unidadeId: `principal-${clienteId}`, nome: "Projeto Foto Exemplo" } })).id;
  await ownerDb.atribuicao.create({ data: { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: projetoId } });
  const tarefa = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa com foto", comprovanteExigido: true, comprovanteQuantidade: 1, comprovanteExemploChave: chaveTarefa } });
  tarefaId = tarefa.id;
  await ownerDb.atribuicao.create({ data: { usuarioId: externo.id, entidadeTipo: "TAREFA", entidadeId: tarefa.id } });
  const tarefaAlheia = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa alheia", responsavelId: pessoaAlheia.id, comprovanteExigido: true, comprovanteQuantidade: 1, comprovanteExemploChave: chaveTarefa } });
  tarefaAlheiaId = tarefaAlheia.id;
  await ownerDb.atribuicao.create({ data: { usuarioId: externoAlheio.id, entidadeTipo: "TAREFA", entidadeId: tarefaAlheia.id } });
  subtarefaId = (await ownerDb.subtarefa.create({ data: { tarefaId, titulo: "Subtarefa com foto", comprovanteExigido: true, comprovanteQuantidade: 1, comprovanteExemploChave: chaveSubtarefa, atribuidoAUsuarioId: externo.id } })).id;
});

afterAll(async () => {
  await limparFixtures();
  await fecharConexoes();
});

describe("foto de exemplo", () => {
  it("a RLS permite leitura por administração, interno do projeto e externo atribuído, e recusa os demais", async () => {
    for (const contexto of [ctx(admin.id, "ADMIN"), ctx(interno.id, "ADMIN_INTERNO"), ctx(externo.id, "ADMIN_EXTERNO")]) {
      await expect(comoUsuario(contexto, (tx) => tx.tarefa.findUnique({ where: { id: tarefaId }, select: { comprovanteExemploChave: true } }))).resolves.toMatchObject({ comprovanteExemploChave: chaveTarefa });
    }
    await expect(comoUsuario(ctx(externoAlheio.id, "ADMIN_EXTERNO"), (tx) => tx.tarefa.findUnique({ where: { id: tarefaId }, select: { id: true } }))).resolves.toBeNull();
    await expect(comoUsuario(ctx(outroInterno.id, "ADMIN_INTERNO"), (tx) => tx.tarefa.findUnique({ where: { id: tarefaId }, select: { id: true } }))).resolves.toBeNull();
    // A policy de tarefas permite a leitura ao cliente, então a rota faz a recusa de perfil explicitamente.
    await expect(comoUsuario(ctx(clienteUsuario.id, "CLIENTE"), (tx) => tx.tarefa.findUnique({ where: { id: tarefaId }, select: { id: true } }))).resolves.toMatchObject({ id: tarefaId });
  });

  it("a rota entrega JPEG com cabeçalhos seguros apenas aos perfis e itens permitidos", async () => {
    for (const perfil of [ctx(admin.id, "ADMIN"), ctx(interno.id, "ADMIN_INTERNO"), ctx(externo.id, "ADMIN_EXTERNO")]) {
      contextoSimulado.atual = perfil;
      const resposta = await ler("tarefa", tarefaId);
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get("Content-Type")).toBe("image/jpeg");
      expect(resposta.headers.get("Cache-Control")).toBe("private, no-store");
      expect(resposta.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
    for (const perfil of [ctx(externoAlheio.id, "ADMIN_EXTERNO"), ctx(outroInterno.id, "ADMIN_INTERNO"), ctx(clienteUsuario.id, "CLIENTE")]) {
      contextoSimulado.atual = perfil;
      expect((await ler("tarefa", tarefaId)).status).toBe(404);
    }
    contextoSimulado.atual = ctx(externo.id, "ADMIN_EXTERNO");
    expect((await ler("tarefa", tarefaAlheiaId)).status).toBe(404);
    expect((await ler("subtarefa", subtarefaId)).status).toBe(200);
    contextoSimulado.atual = null;
    expect((await ler("tarefa", tarefaId)).status).toBe(404);
    contextoSimulado.atual = ctx(admin.id, "ADMIN");
    expect((await ler("outro", tarefaId)).status).toBe(404);
  });

  it("só a administração grava a chave pela role RLS-restrita", async () => {
    await expect(comoUsuario(ctx(admin.id, "ADMIN"), (tx) => tx.tarefa.update({ where: { id: tarefaId }, data: { comprovanteExemploChave: "exemplos/atualizada.jpg" } }))).resolves.toMatchObject({ comprovanteExemploChave: "exemplos/atualizada.jpg" });
    for (const perfil of [ctx(interno.id, "ADMIN_INTERNO"), ctx(externo.id, "ADMIN_EXTERNO"), ctx(clienteUsuario.id, "CLIENTE")]) {
      await expect(comoUsuario(perfil, (tx) => tx.tarefa.update({ where: { id: tarefaId }, data: { comprovanteExemploChave: "exemplos/nao-autorizada.jpg" } }))).rejects.toThrow();
    }
  });

  it("a Server Action restringe a foto à administração e mantém os dois objetos após trocar e remover", async () => {
    const tarefa = await ownerDb.tarefa.create({ data: { projetoId, nome: "Tarefa para trocar a foto" } });
    const primeiraFoto = new Uint8Array([0xff, 0xd8, 0xff, 0x01]);
    const segundaFoto = new Uint8Array([0xff, 0xd8, 0xff, 0x02]);
    const formulario = (foto?: Uint8Array<ArrayBuffer>) => {
      const dados = new FormData();
      dados.set("nome", tarefa.nome);
      dados.set("prazo", "2030-06-01");
      dados.set("comprovanteCampos", "1");
      dados.set("comprovanteExigido", "on");
      dados.set("comprovanteQuantidade", "1");
      if (foto) dados.set("comprovanteExemplo", new File([foto], "exemplo.jpg", { type: "image/jpeg" }));
      else dados.set("comprovanteExemploRemover", "1");
      return dados;
    };
    const lerChave = async () => (await ownerDb.tarefa.findUniqueOrThrow({
      where: { id: tarefa.id }, select: { comprovanteExemploChave: true },
    })).comprovanteExemploChave;

    contextoSimulado.atual = ctx(admin.id, "ADMIN");
    await atualizarTarefaAction(tarefa.id, formulario(primeiraFoto));
    const primeiraChave = await lerChave();
    expect(primeiraChave).toMatch(/^exemplos\/.+\.jpg$/);
    await atualizarTarefaAction(tarefa.id, formulario(segundaFoto));
    const segundaChave = await lerChave();
    expect(segundaChave).toMatch(/^exemplos\/.+\.jpg$/);
    expect(segundaChave).not.toBe(primeiraChave);

    const conferirObjetos = async () => {
      await expect(lerObjeto(primeiraChave!)).resolves.toEqual(Buffer.from(primeiraFoto));
      await expect(lerObjeto(segundaChave!)).resolves.toEqual(Buffer.from(segundaFoto));
    };
    await conferirObjetos();

    const atualizarTarefa = vi.spyOn(projetosTarefas, "atualizarTarefa");
    try {
      for (const perfil of [ctx(interno.id, "ADMIN_INTERNO"), ctx(externo.id, "ADMIN_EXTERNO"), ctx(clienteUsuario.id, "CLIENTE")]) {
        contextoSimulado.atual = perfil;
        await expect(atualizarTarefaAction(tarefa.id, formulario(primeiraFoto))).rejects.toThrow("Ação restrita ao Administrador.");
        await expect(atualizarTarefaAction(tarefa.id, formulario())).rejects.toThrow("Ação restrita ao Administrador.");
      }
      // A camada de domínio também recusa esses perfis com a mesma mensagem.
      expect(atualizarTarefa).not.toHaveBeenCalled();
    } finally {
      atualizarTarefa.mockRestore();
    }
    expect(await lerChave()).toBe(segundaChave);

    contextoSimulado.atual = ctx(admin.id, "ADMIN");
    await atualizarTarefaAction(tarefa.id, formulario());
    expect(await lerChave()).toBeNull();
    await conferirObjetos();
  });

  it("copia a mesma chave ao duplicar o projeto", async () => {
    await ownerDb.tarefa.update({ where: { id: tarefaId }, data: { comprovanteExemploChave: chaveTarefa } });
    const copia = await duplicarProjeto(ctx(admin.id, "ADMIN"), projetoId, clienteId);
    const tarefas = await ownerDb.tarefa.findMany({ where: { projetoId: copia.id }, include: { subtarefas: true } });
    expect(tarefas.find((tarefa) => tarefa.nome === "Tarefa com foto")?.comprovanteExemploChave).toBe(chaveTarefa);
    expect(tarefas.find((tarefa) => tarefa.nome === "Tarefa com foto")?.subtarefas[0]?.comprovanteExemploChave).toBe(chaveSubtarefa);
  });

  it("copia a mesma chave para a próxima ocorrência e suas subtarefas", async () => {
    const prazo = new Date("2030-06-01T00:00:00.000Z");
    const proximoPrazo = new Date("2030-07-01T00:00:00.000Z");
    const recorrente = await ownerDb.tarefa.create({ data: {
      projetoId,
      nome: "Recorrente com foto",
      prazo,
      prazoOriginal: prazo,
      periodicidade: "MENSAL",
      serieId: "serie-foto-exemplo",
      comprovanteExigido: true,
      comprovanteQuantidade: 1,
      comprovanteExemploChave: chaveTarefa,
      subtarefas: { create: { titulo: "Etapa com foto", prazo: new Date("2030-06-03T00:00:00.000Z"), comprovanteExigido: true, comprovanteQuantidade: 1, comprovanteExemploChave: chaveSubtarefa } },
    } });
    await comoUsuario(ctx(admin.id, "ADMIN"), (tx) => tx.$queryRaw`SELECT * FROM concluir_tarefa(${recorrente.id}, CAST(${proximoPrazo} AS timestamp), CAST(${prazo} AS timestamp))`);
    const proxima = await ownerDb.tarefa.findFirstOrThrow({ where: { serieId: "serie-foto-exemplo", id: { not: recorrente.id } }, include: { subtarefas: true } });
    expect(proxima.comprovanteExemploChave).toBe(chaveTarefa);
    expect(proxima.subtarefas[0]?.comprovanteExemploChave).toBe(chaveSubtarefa);
    expect(proxima.subtarefas[0]?.prazo).toEqual(new Date("2030-07-03T00:00:00.000Z"));
  });
});
