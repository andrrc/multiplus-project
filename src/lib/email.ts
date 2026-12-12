import { Resend } from "resend";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

/** O convite não pode parecer enviado quando não existe provedor de e-mail configurado. */
export class EmailNaoConfiguradoError extends Error {
  constructor() {
    super("RESEND_API_KEY não configurada.");
    this.name = "EmailNaoConfiguradoError";
  }
}

type EnviarEmailParams = {
  to: string;
  subject: string;
  html: string;
  idempotencyKey?: string;
};

/**
 * `.invalid` é reservado e nunca entrega (RFC 2606). Os usuários fictícios dos cenários de teste usam esse domínio
 * (scripts/cenarios-staging.ts): não enviar evita devolução no provedor a cada aviso da régua.
 */
export function enderecoNaoEntregavel(to: string): boolean {
  return /\.invalid$/i.test(to.trim());
}

export async function enviarEmail({ to, subject, html, idempotencyKey }: EnviarEmailParams): Promise<void> {
  if (enderecoNaoEntregavel(to)) return;
  if (!resend) {
    // Não registrar o HTML aqui: ele contém um token que concede acesso à conta.
    throw new EmailNaoConfiguradoError();
  }

  // O remetente pode ser configurado por ambiente; o padrão identifica o serviço e não aceita respostas.
  const mensagem = {
    from: process.env.EMAIL_FROM ?? "SGA Múltiplus Ambiental <nao-responda@multiplusambiental.com.br>",
    to,
    subject,
    html,
  };
  for (let tentativa = 1; ; tentativa++) {
    const resultado = idempotencyKey
      ? await resend.emails.send(mensagem, { idempotencyKey })
      : await resend.emails.send(mensagem);
    if (!resultado.error) return;
    // Recusa por limite de taxa não envia nada: espera e tenta de novo, para que rajadas (a régua de prazo) não percam avisos já reservados.
    if (resultado.error.name === "rate_limit_exceeded" && tentativa < TENTATIVAS_NO_LIMITE_DE_TAXA) {
      await new Promise((resolver) => setTimeout(resolver, esperaAposLimiteDeTaxa(resultado.headers, tentativa)));
      continue;
    }
    throw new Error(`Falha no provedor de e-mail (${resultado.error.name}).`);
  }
}

const TENTATIVAS_NO_LIMITE_DE_TAXA = 4;

/** Usa o `retry-after` do provedor (limitado a 10 s) ou, sem ele, espera crescente: 0,5 s, 1 s, 2 s. */
function esperaAposLimiteDeTaxa(headers: Record<string, string> | null | undefined, tentativa: number) {
  const segundos = Number(headers?.["retry-after"]);
  return Number.isFinite(segundos) && segundos > 0 ? Math.min(segundos, 10) * 1000 : 500 * 2 ** (tentativa - 1);
}

export function linkDefinirSenha(token: string): string {
  // Produção, testes e desenvolvimento apontam para a origem configurada, com fallback local.
  const base = process.env.AUTH_URL ?? "http://localhost:3000";
  // O token aparece somente no link enviado ao usuário; o banco armazena seu hash.
  return `${base}/definir-senha?token=${token}`;
}
