/** Fase 6.2 — o cron entrega o resumo e o cliente encontra o envio no próprio histórico. */
import { afterAll, expect, it, vi } from "vitest";
import { GET } from "@/app/api/jobs/notificacoes-prazo/route";
import { enviarEmail } from "@/lib/email";
import { comoUsuario, fecharConexoes, limparFixtures, ownerDb } from "../integration/setup/helpers";

vi.mock("@/lib/email", () => ({ enviarEmail: vi.fn(async () => undefined) }));

afterAll(async () => {
  await fecharConexoes();
});

it("entrega no primeiro dia útil e armazena exatamente um resumo acessível ao cliente", async () => {
  await limparFixtures();
  const instante = new Date("2027-02-01T12:00:00Z");
  const config = await ownerDb.configuracaoNotificacao.findUniqueOrThrow({
    where: { id: 1 },
    select: { horarioEnvio: true, ultimoSucessoPrazoEm: true, ultimoSucessoResumoMensalEm: true },
  });
  const chave = { perfil_evento: { perfil: "CLIENTE", evento: "RESUMO_MENSAL" } } as const;
  const preferencia = await ownerDb.preferenciaNotificacao.findUniqueOrThrow({ where: chave, select: { email: true } });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(instante);
  vi.stubEnv("CRON_SECRET", "cron-resumo-smoke");
  try {
    await ownerDb.configuracaoNotificacao.update({
      where: { id: 1 }, data: { horarioEnvio: 8, ultimoSucessoPrazoEm: instante, ultimoSucessoResumoMensalEm: null },
    });
    await ownerDb.preferenciaNotificacao.update({ where: chave, data: { email: true } });
    const cliente = await ownerDb.cliente.create({ data: { razaoSocial: "Empresa resumo", segmento: "Teste", origemContato: "Teste" } });
    const usuario = await ownerDb.usuario.create({
      data: { nome: "Cliente", email: "resumo.smoke@teste.local", perfil: "CLIENTE", clienteId: cliente.id },
    });
    await ownerDb.projeto.create({ data: { clienteId: cliente.id, nome: "Licenciamento smoke" } });

    const resposta = await GET(new Request("https://app.teste/api/jobs/notificacoes-prazo", {
      headers: { authorization: "Bearer cron-resumo-smoke" },
    }));
    expect(resposta.status).toBe(200);
    expect(enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: usuario.email, subject: "Resumo mensal de projetos · janeiro de 2027",
      html: expect.stringContaining("Licenciamento smoke"),
    }));
    const historico = await comoUsuario({ usuarioId: usuario.id, perfil: "CLIENTE" }, (tx) => tx.resumoMensal.findMany());
    expect(historico).toHaveLength(1);
    expect(historico[0]).toMatchObject({ clienteId: cliente.id, mes: new Date("2027-01-01"), enviadoEm: instante });
  } finally {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await ownerDb.configuracaoNotificacao.update({ where: { id: 1 }, data: config });
    await ownerDb.preferenciaNotificacao.update({ where: chave, data: preferencia });
    await limparFixtures();
  }
});
