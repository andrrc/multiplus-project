import { beforeEach, describe, expect, it, vi } from "vitest";
import { atualizarDadosAction } from "@/app/(painel)/meu-perfil/actions";

const mocks = vi.hoisted(() => ({
  obterContexto: vi.fn(),
  atualizarMeusDados: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/auth/contexto", () => ({ obterContexto: mocks.obterContexto }));
vi.mock("@/server/auth", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/usuarios", () => ({ atualizarMeusDados: mocks.atualizarMeusDados }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const contexto = { usuarioId: "conta-da-sessao", perfil: "ADMIN_INTERNO" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.obterContexto.mockResolvedValue(contexto);
  mocks.atualizarMeusDados.mockResolvedValue({ sucesso: true });
});

describe("salvar dados do próprio perfil", () => {
  it("envia ao serviço apenas nome e telefone, usando o contexto autenticado", async () => {
    const dados = new FormData();
    dados.set("nome", "Nome atualizado");
    dados.set("telefone", "+55 11 98765-4321");
    dados.set("usuarioId", "outra-conta");
    dados.set("perfil", "ADMIN");
    dados.set("email", "outro@teste.local");
    dados.set("ativo", "false");
    dados.set("clienteId", "outra-empresa");

    expect(await atualizarDadosAction({}, dados)).toEqual({ mensagem: "Dados atualizados." });
    expect(mocks.atualizarMeusDados).toHaveBeenCalledExactlyOnceWith(contexto, {
      nome: "Nome atualizado", telefone: "+55 11 98765-4321",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/meu-perfil");
  });

  it("distingue manter o telefone de removê-lo", async () => {
    const soNome = new FormData();
    soNome.set("nome", "Nome atualizado");
    await atualizarDadosAction({}, soNome);
    expect(mocks.atualizarMeusDados).toHaveBeenLastCalledWith(contexto, { nome: "Nome atualizado", telefone: undefined });

    const limparTelefone = new FormData();
    limparTelefone.set("telefone", "");
    await atualizarDadosAction({}, limparTelefone);
    expect(mocks.atualizarMeusDados).toHaveBeenLastCalledWith(contexto, { nome: undefined, telefone: "" });
  });

  it("recusa o envio sem sessão", async () => {
    mocks.obterContexto.mockRejectedValue(new Error("Sessão não encontrada."));
    await expect(atualizarDadosAction({}, new FormData())).rejects.toThrow("Sessão não encontrada.");
    expect(mocks.atualizarMeusDados).not.toHaveBeenCalled();
  });
});
