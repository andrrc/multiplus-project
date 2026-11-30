import { beforeEach, describe, expect, it, vi } from "vitest";
import { atualizarConfiguracaoInstrucoes, type ConfiguracaoInstrucoes } from "@/lib/instrucoes";

const mocks = vi.hoisted(() => ({ atualizar: vi.fn() }));
vi.mock("@/lib/prisma-app", () => ({
  comContextoDeUsuario: (_ctx: unknown, operar: (tx: unknown) => unknown) =>
    operar({ configuracaoInstrucao: { update: mocks.atualizar } }),
}));
vi.mock("@/lib/storage", () => ({
  armazenarModeloInstrucao: vi.fn(),
  lerObjeto: vi.fn(),
  removerObjeto: vi.fn(),
}));

const admin = { usuarioId: "administrador", perfil: "ADMIN" } as const;
const configuracaoVazia: ConfiguracaoInstrucoes = {
  videoUrl: null, contatoGeralNome: null, contatoGeralTelefone: null, contatoGeralEmail: null, politicaPrivacidadeUrl: null,
};
const salvar = (valores: Partial<ConfiguracaoInstrucoes>) =>
  atualizarConfiguracaoInstrucoes(admin, { ...configuracaoVazia, ...valores });

describe("contato geral das Instruções", () => {
  beforeEach(() => mocks.atualizar.mockClear());

  it("recusa nome com mais de 120 caracteres", async () => {
    await expect(salvar({ contatoGeralNome: "a".repeat(121) })).rejects.toThrow(/nome do contato geral.*120 caracteres/i);
    expect(mocks.atualizar).not.toHaveBeenCalled();
  });

  it.each(["(11) 123", "+1 212 555-5555", "ramal 5511912345678"])("recusa o telefone %s", async (telefone) => {
    await expect(salvar({ contatoGeralTelefone: telefone })).rejects.toThrow(/telefone.*DDD.*WhatsApp/i);
    expect(mocks.atualizar).not.toHaveBeenCalled();
  });

  it("salva um nome no limite e um telefone brasileiro com DDD depois de aparar os espaços", async () => {
    const nome = "a".repeat(120);
    await salvar({ contatoGeralNome: ` ${nome} `, contatoGeralTelefone: " +55 (11) 91234-5678 " });
    expect(mocks.atualizar).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { ...configuracaoVazia, contatoGeralNome: nome, contatoGeralTelefone: "+55 (11) 91234-5678" },
    });
  });

  it("aceita limpar os dois campos opcionais", async () => {
    await salvar({ contatoGeralNome: " ", contatoGeralTelefone: " " });
    expect(mocks.atualizar).toHaveBeenCalledWith({ where: { id: 1 }, data: configuracaoVazia });
  });
});
