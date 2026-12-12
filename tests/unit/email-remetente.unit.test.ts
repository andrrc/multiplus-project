/** RF-031, RF-032 e RF-022: o remetente é compartilhado por convites, recuperação e notificações. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resendMock = vi.hoisted(() => ({ send: vi.fn<(...args: unknown[]) => Promise<{ data: { id: string } | null; error: { name: string } | null }>>() }));
const emailFromOriginal = process.env.EMAIL_FROM;

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resendMock.send };
  },
}));

describe("remetente dos e-mails", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("RESEND_API_KEY", "resend-test-key");
    if (emailFromOriginal === undefined) delete process.env.EMAIL_FROM;
    else vi.stubEnv("EMAIL_FROM", emailFromOriginal);
    resendMock.send.mockReset().mockResolvedValue({ data: { id: "email-1" }, error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    if (emailFromOriginal === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = emailFromOriginal;
  });

  it("usa o nome institucional novo e preserva o endereço padrão", async () => {
    const { enviarEmail } = await import("@/lib/email");

    await enviarEmail({ to: "destino@teste.local", subject: "Teste", html: "<p>Teste</p>" });

    expect(resendMock.send).toHaveBeenCalledWith(expect.objectContaining({
      from: "SGA Múltiplus Ambiental <nao-responda@multiplusambiental.com.br>",
    }));
  });

  it("encaminha a chave de idempotência e sinaliza a recusa do provedor", async () => {
    resendMock.send.mockResolvedValueOnce({ data: null, error: { name: "validation_error" } });
    const { enviarEmail } = await import("@/lib/email");
    await expect(enviarEmail({
      to: "destino@teste.local", subject: "Teste", html: "<p>Teste</p>", idempotencyKey: "resumo/empresa/conta",
    })).rejects.toThrow("Falha no provedor de e-mail (validation_error).");
    expect(resendMock.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "destino@teste.local" }),
      { idempotencyKey: "resumo/empresa/conta" },
    );
  });

  it("tenta de novo quando o provedor recusa por limite de taxa e desiste após quatro tentativas", async () => {
    vi.useFakeTimers();
    try {
      resendMock.send
        .mockResolvedValueOnce({ data: null, error: { name: "rate_limit_exceeded" } })
        .mockResolvedValueOnce({ data: { id: "email-1" }, error: null });
      const { enviarEmail } = await import("@/lib/email");
      const enviado = enviarEmail({ to: "destino@teste.local", subject: "Teste", html: "<p>Teste</p>" });
      await vi.runAllTimersAsync();
      await expect(enviado).resolves.toBeUndefined();
      expect(resendMock.send).toHaveBeenCalledTimes(2);

      resendMock.send.mockReset().mockResolvedValue({ data: null, error: { name: "rate_limit_exceeded" } });
      const recusado = enviarEmail({ to: "destino@teste.local", subject: "Teste", html: "<p>Teste</p>" });
      const verificacao = expect(recusado).rejects.toThrow("Falha no provedor de e-mail (rate_limit_exceeded).");
      await vi.runAllTimersAsync();
      await verificacao;
      expect(resendMock.send).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("mantém o endereço definido em EMAIL_FROM e substitui somente o nome documentado", async () => {
    vi.stubEnv("EMAIL_FROM", "SGA Múltiplus Ambiental <nao-responda@multiplus.com.br>");
    const { enviarEmail } = await import("@/lib/email");

    await enviarEmail({ to: "destino@teste.local", subject: "Teste", html: "<p>Teste</p>" });

    expect(resendMock.send).toHaveBeenCalledWith(expect.objectContaining({
      from: "SGA Múltiplus Ambiental <nao-responda@multiplus.com.br>",
    }));
  });

  it("não envia para o domínio reservado .invalid dos usuários de cenário, nem sem provedor configurado", async () => {
    const { enviarEmail } = await import("@/lib/email");
    await enviarEmail({ to: "cenario-r1-externo@exemplo.invalid", subject: "Teste", html: "<p>Teste</p>" });
    expect(resendMock.send).not.toHaveBeenCalled();

    vi.resetModules();
    vi.stubEnv("RESEND_API_KEY", "");
    const semProvedor = await import("@/lib/email");
    await expect(semProvedor.enviarEmail({ to: "cenario-r1-admin@EXEMPLO.INVALID ", subject: "Teste", html: "<p>Teste</p>" })).resolves.toBeUndefined();
    await expect(semProvedor.enviarEmail({ to: "destino@teste.local", subject: "Teste", html: "<p>Teste</p>" })).rejects.toThrow("RESEND_API_KEY");
  });
});
