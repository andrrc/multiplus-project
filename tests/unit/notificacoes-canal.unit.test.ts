/** RF-023 — canal SSE compartilhado: um único LISTEN por processo, roteamento por usuário e revalidação em lote. */
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clientes: ClienteFalso[] = [];
let falhaAoConectar: Error | null = null;
class ClienteFalso extends EventEmitter {
  connect = vi.fn(async () => {
    if (falhaAoConectar) throw falhaAoConectar;
  });
  query = vi.fn(async () => undefined);
  end = vi.fn(async () => undefined);
  constructor() {
    super();
    clientes.push(this);
  }
}
vi.mock("pg", () => ({ Client: ClienteFalso }));

const findMany = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { usuario: { findMany } } }));

type Canal = typeof import("@/lib/notificacoes-canal");
let canal: Canal;

function assinante(usuarioId: string, versaoSessao = 1, tokenExpiraEm = Infinity) {
  return { usuarioId, versaoSessao, tokenExpiraEm, aoSinal: vi.fn(), encerrar: vi.fn() };
}

function notificar(payload: object) {
  clientes[0].emit("notification", { channel: "notificacoes_novas", payload: JSON.stringify(payload) });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  clientes.length = 0;
  falhaAoConectar = null;
  findMany.mockReset();
  delete (globalThis as { canalNotificacoes?: unknown }).canalNotificacoes;
  canal = await import("@/lib/notificacoes-canal");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("canal de notificações compartilhado", () => {
  it("abre um único LISTEN para várias abas e fecha quando a última sai", async () => {
    const [a1, a2, b] = [assinante("a"), assinante("a"), assinante("b")];
    const remocoes = await Promise.all([a1, a2, b].map((item) => canal.assinarNotificacoes(item)));
    expect(clientes).toHaveLength(1);
    expect(clientes[0].query).toHaveBeenCalledTimes(1);
    expect(clientes[0].query).toHaveBeenCalledWith("LISTEN notificacoes_novas");

    for (const remover of remocoes.slice(0, 2)) remover();
    expect(clientes[0].end).not.toHaveBeenCalled();
    remocoes[2]();
    expect(clientes[0].end).toHaveBeenCalledTimes(1);

    await canal.assinarNotificacoes(assinante("c"));
    expect(clientes).toHaveLength(2);
  });

  it("entrega o sinal só às abas do usuário indicado", async () => {
    const [a1, a2, b] = [assinante("a"), assinante("a"), assinante("b")];
    for (const item of [a1, a2, b]) await canal.assinarNotificacoes(item);

    notificar({ id: "n1", usuarioId: "a", lida: false, operacao: "INSERT" });
    notificar({ id: "n2", usuarioId: "a", lida: true, operacao: "UPDATE" });
    notificar({ id: "n3", usuarioId: "x", lida: false });
    clientes[0].emit("notification", { channel: "notificacoes_novas", payload: "{inválido" });
    clientes[0].emit("notification", { channel: "outro", payload: JSON.stringify({ id: "n4", usuarioId: "a", lida: false }) });

    for (const item of [a1, a2]) {
      expect(item.aoSinal.mock.calls).toEqual([
        [{ id: "n1", lida: false, nova: true }],
        [{ id: "n2", lida: true, nova: false }],
      ]);
    }
    expect(b.aoSinal).not.toHaveBeenCalled();
  });

  it("revalida todos os usuários conectados numa única consulta e encerra só os inválidos", async () => {
    const ok = assinante("ok", 3);
    const versaoAntiga = assinante("ok", 2);
    const inativo = assinante("inativo");
    const cliente = assinante("virou-cliente");
    const removido = assinante("removido");
    for (const item of [ok, versaoAntiga, inativo, cliente, removido]) await canal.assinarNotificacoes(item);
    findMany.mockResolvedValue([
      { id: "ok", ativo: true, perfil: "ADMIN_INTERNO", versaoSessao: 3 },
      { id: "inativo", ativo: false, perfil: "ADMIN", versaoSessao: 1 },
      { id: "virou-cliente", ativo: true, perfil: "CLIENTE", versaoSessao: 1 },
    ]);

    await vi.advanceTimersByTimeAsync(canal.INTERVALO_REVALIDACAO_MS);

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany.mock.calls[0][0].where.id.in.sort()).toEqual(["inativo", "ok", "removido", "virou-cliente"]);
    expect(ok.encerrar).not.toHaveBeenCalled();
    for (const item of [versaoAntiga, inativo, cliente, removido]) expect(item.encerrar).toHaveBeenCalledWith(true);
  });

  it("expira o stream cujo JWT venceu, mesmo com a conta válida no banco", async () => {
    const vencido = assinante("a", 1, Date.now() + 1_000);
    const vigente = assinante("a", 1, Date.now() + 10 * canal.INTERVALO_REVALIDACAO_MS);
    for (const item of [vencido, vigente]) await canal.assinarNotificacoes(item);
    findMany.mockResolvedValue([{ id: "a", ativo: true, perfil: "ADMIN", versaoSessao: 1 }]);

    await vi.advanceTimersByTimeAsync(canal.INTERVALO_REVALIDACAO_MS);

    expect(vencido.encerrar).toHaveBeenCalledWith(true);
    expect(vigente.encerrar).not.toHaveBeenCalled();
  });

  it("trata falha na revalidação como sessão expirada, como a checagem por stream fazia", async () => {
    const a = assinante("a");
    await canal.assinarNotificacoes(a);
    findMany.mockRejectedValue(new Error("banco fora"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await vi.advanceTimersByTimeAsync(canal.INTERVALO_REVALIDACAO_MS);

    expect(a.encerrar).toHaveBeenCalledWith(true);
  });

  it("encerra as abas sem expirar a sessão quando a conexão cai, e reconecta na próxima assinatura", async () => {
    const a = assinante("a");
    await canal.assinarNotificacoes(a);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    clientes[0].emit("error", new Error("conexão perdida"));

    expect(a.encerrar).toHaveBeenCalledWith(false);
    expect(clientes[0].end).toHaveBeenCalled();
    await canal.assinarNotificacoes(assinante("a"));
    expect(clientes).toHaveLength(2);
  });

  it("propaga a falha ao abrir o LISTEN e fecha a conexão", async () => {
    const erro = new Error("sem conexão");
    falhaAoConectar = erro;
    await expect(canal.assinarNotificacoes(assinante("a"))).rejects.toBe(erro);
    expect(clientes[0].end).toHaveBeenCalled();
  });
});
