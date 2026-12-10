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
  const resultado = idempotencyKey
    ? await resend.emails.send(mensagem, { idempotencyKey })
    : await resend.emails.send(mensagem);
  if (resultado.error) throw new Error(`Falha no provedor de e-mail (${resultado.error.name}).`);
}

export function linkDefinirSenha(token: string): string {
  // Produção, testes e desenvolvimento apontam para a origem configurada, com fallback local.
  const base = process.env.AUTH_URL ?? "http://localhost:3000";
  // O token aparece somente no link enviado ao usuário; o banco armazena seu hash.
  return `${base}/definir-senha?token=${token}`;
}
