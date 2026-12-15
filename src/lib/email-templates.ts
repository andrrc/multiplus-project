import { EventoNotificacao } from "@prisma/client";
import { formatarDataCadastro } from "@/lib/datas";
import type { DadosResumoMensal } from "@/lib/resumo-mensal-regras";

type DadosTemplateNotificacao = {
  nome: string;
  titulo: string;
  mensagem: string;
  url?: string | null;
};

function escapar(valor: string) {
  // Codifica caracteres especiais para que nomes, links e mensagens virem texto HTML, não marcação.
  return valor.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

type AcaoEmail = { url: string; texto: string };

/** Estrutura institucional compartilhada pelos e-mails transacionais do Múltiplus. */
function renderLayoutEmail({
  nome,
  titulo,
  conteudo,
  acao,
  conteudoDepoisAcao,
  nota,
  rodape,
}: {
  nome: string;
  titulo: string;
  conteudo: string;
  acao?: AcaoEmail;
  conteudoDepoisAcao?: string;
  nota?: string;
  rodape: string;
}): string {
  // Usa a URL configurada para gerar links absolutos e localizar a imagem da marca.
  const base = process.env.AUTH_URL ?? "http://localhost:3000";
  // Remove barras finais antes de acrescentar o caminho público da logo.
  const logo = `${base.replace(/\/+$/, "")}/logo-multiplus.png`;
  // Resolve links relativos contra a origem do sistema antes de inseri-los no e-mail.
  const acaoUrl = acao ? new URL(acao.url, `${base.replace(/\/+$/, "")}/`).toString() : null;
  // O botão só existe quando o template tem uma ação principal.
  const botao = acao
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="#0e7a3c" style="border-radius:3px"><a href="${escapar(acaoUrl!)}" style="display:inline-block;padding:14px 22px;font-size:16px;line-height:22px;font-weight:600;color:#ffffff;text-decoration:none">${escapar(acao.texto)}</a></td></tr></table>`
    : "";
  // O aviso opcional é escapado separadamente e só entra quando foi fornecido.
  const blocoNota = nota
    ? `<p style="margin:24px 0 0;font-size:14px;line-height:22px;color:#52666f">${escapar(nota)}</p>`
    : "";

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>@media only screen and (max-width:600px){.email-card{width:100%!important}.email-pad{padding-left:22px!important;padding-right:22px!important}}</style>
  </head>
  <body style="margin:0;padding:0;background-color:#f1f5f7;font-family:Arial,Helvetica,sans-serif;color:#18313c">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f1f5f7">
      <tr><td align="center" style="padding:36px 16px">
        <table class="email-card" role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;table-layout:fixed;background-color:#ffffff;border:1px solid #dce6e9">
          <tr>
            <td style="padding:24px 32px;border-bottom:1px solid #e5ecee">
              <img src="${escapar(logo)}" width="186" alt="Múltiplus Ambiental" style="display:block;width:186px;max-width:100%;height:auto;border:0">
            </td>
          </tr>
          <tr>
            <td class="email-pad" style="padding:32px">
              <p style="margin:0 0 12px;font-size:16px;line-height:24px;color:#18313c">Olá, ${escapar(nome)}.</p>
              <h1 style="margin:0 0 16px;font-size:26px;line-height:32px;font-weight:600;color:#18313c">${escapar(titulo)}</h1>
              ${conteudo}
              ${botao}
              ${conteudoDepoisAcao ?? ""}
              ${blocoNota}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background-color:#f8fafb;border-top:1px solid #e5ecee">
              <p style="margin:0;font-size:12px;line-height:19px;color:#657780">${escapar(rodape)}</p>
            </td>
          </tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

/** RF-030/RF-031 — convite responsivo para definição de senha, com CTA e link alternativo. */
export function renderTemplateConvite(nome: string, apresentacao: string, link: string): string {
  // O link alternativo aparece como texto no corpo e também precisa de escape HTML.
  const linkSeguro = escapar(link);
  return renderLayoutEmail({
    nome,
    titulo: "Seu acesso está pronto",
    conteudo: `<p style="margin:0 0 24px;font-size:16px;line-height:25px;color:#52666f">${escapar(apresentacao)} Para começar, defina sua senha de acesso.</p>`,
    acao: { url: link, texto: "Definir minha senha" },
    conteudoDepoisAcao: `<p style="margin:24px 0 8px;font-size:13px;line-height:20px;color:#52666f">Se o botão não funcionar, use este link:</p><p style="margin:0;font-size:13px;line-height:20px"><a href="${linkSeguro}" style="color:#0b6fb0;text-decoration:underline">Definir senha no Múltiplus</a></p>`,
    nota: "Este link pode ser usado uma única vez e expira em 7 dias.",
    rodape: "Mensagem automática da Múltiplus Ambiental. Se você não esperava receber este acesso, ignore este e-mail.",
  });
}

const STATUS_DO_PROJETO = {
  A_INICIAR: "A iniciar",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
};

export function tituloResumoMensal(mes: string): string {
  const referencia = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return `Resumo mensal de projetos · ${referencia.format(new Date(mes))}`;
}

function secaoDoResumo(titulo: string, linhas: string[], vazia: string): string {
  const conteudo = linhas.length
    ? `<ul style="margin:0 0 20px;padding-left:20px">${linhas.map((linha) => `<li style="margin-bottom:6px;overflow-wrap:anywhere">${escapar(linha)}</li>`).join("")}</ul>`
    : `<p style="margin:0 0 20px">${escapar(vazia)}</p>`;
  return `<h2 style="margin:20px 0 8px;font-size:18px;line-height:24px">${escapar(titulo)}</h2>${conteudo}`;
}

export function renderTemplateResumoMensal(dados: DadosResumoMensal, perfil: "ADMIN" | "CLIENTE"): string {
  const data = (dia: string) => formatarDataCadastro(new Date(dia));
  const projetos = dados.projetos.map((projeto) =>
    `${projeto.nome} · ${STATUS_DO_PROJETO[projeto.status]} · ${projeto.concluidas} de ${projeto.total} tarefas concluídas`,
  );
  const entregas = dados.entregas.map((item) => `${data(item.data)} · ${item.projeto} · ${item.tarefa}`);
  const vencimentos = dados.vencimentos.map((item) =>
    `${data(item.data)} · ${item.projeto}${item.tarefa ? ` · ${item.tarefa}` : " · prazo do projeto"}`,
  );
  const conteudo = [
    secaoDoResumo("Projetos e progresso", projetos, "Nenhum projeto ativo."),
    secaoDoResumo("Entregas concluídas no mês", entregas, "Nenhuma entrega concluída no período."),
    secaoDoResumo("Próximos vencimentos", vencimentos, "Nenhum vencimento nos próximos 30 dias."),
  ].join("");

  return renderLayoutEmail({
    nome: perfil === "CLIENTE" ? dados.empresa : "administração",
    titulo: tituloResumoMensal(dados.mes),
    conteudo: perfil === "ADMIN" ? `<p>Cópia do resumo de ${escapar(dados.empresa)}.</p>${conteudo}` : conteudo,
    acao: perfil === "CLIENTE" ? { url: "/portal", texto: "Abrir portal do cliente" } : undefined,
    rodape: "Mensagem automática da Múltiplus Ambiental. As preferências de avisos são definidas pela administração.",
  });
}

const chamadaPorEvento: Record<EventoNotificacao, string> = {
  PRAZO_PROXIMO: "Há uma tarefa ou subtarefa chegando ao prazo.",
  RESUMO_MENSAL: "Veja o andamento dos projetos da sua empresa.",
  PRAZO_VENCIDO: "Há uma tarefa ou subtarefa com o prazo vencido. Abra o item no sistema para ver o que falta.",
  ATRASO_NA_EQUIPE: "Há um item atrasado em um projeto atribuído a você. Consulte seus avisos no sistema.",
  TAREFA_CONCLUIDA: "Uma tarefa foi concluída.",
  CONCLUSAO_SOLICITADA: "Há uma solicitação de conclusão aguardando decisão ou um resultado para consultar.",
  PEDIDO_PRAZO_RECEBIDO: "Há um pedido de prazo ou impedimento aguardando sua decisão.",
  PEDIDO_PRAZO_RESPONDIDO: "O coordenador respondeu ao seu pedido de prazo ou impedimento.",
  MENSAGEM_ITEM: "Há uma nova mensagem em um item. Abra o item no sistema para ler e responder.",
  TAREFA_CANCELADA: "Uma tarefa ou subtarefa foi cancelada. Abra o item no sistema para ver o motivo.",
  COBRANCA: "Você recebeu uma cobrança sobre um item. Abra o item no sistema para responder.",
  PROJETO_CONCLUIDO: "Um projeto foi concluído.",
  NOVO_COMENTARIO: "Há um novo comentário para você.",
  ATRIBUICAO_RECEBIDA: "Uma nova atribuição foi recebida.",
};

/** B7 — template único, compatível com o envio atual e pronto para virar template do Resend. */
export function renderTemplateNotificacao(evento: EventoNotificacao, dados: DadosTemplateNotificacao) {
  // Cada categoria recebe uma chamada curta, e o conteúdo detalhado continua separado.
  return renderLayoutEmail({
    nome: dados.nome,
    titulo: dados.titulo,
    conteudo: `<p style="margin:0 0 12px;font-size:16px;line-height:25px;color:#52666f">${escapar(chamadaPorEvento[evento])}</p><p style="margin:0 0 24px;font-size:16px;line-height:25px;color:#52666f;white-space:pre-wrap">${escapar(dados.mensagem)}</p>`,
    acao: dados.url ? { url: dados.url, texto: "Abrir no sistema" } : undefined,
    rodape: "Mensagem automática da Múltiplus Ambiental. Você recebeu este aviso conforme as preferências de notificações do seu perfil.",
  });
}

export function renderTemplateMencaoComentario(dados: DadosTemplateNotificacao & { autor: string; comentario: string }) {
  // O nome e o comentário mencionados são tratados como conteúdo não confiável e escapados.
  return renderLayoutEmail({
    nome: dados.nome,
    titulo: dados.titulo,
    conteudo: `<p style="margin:0 0 20px;font-size:16px;line-height:25px;color:#52666f">${escapar(dados.mensagem)}</p><p style="margin:0 0 10px;font-size:14px;line-height:22px;color:#52666f"><strong style="color:#18313c">${escapar(dados.autor)}</strong> escreveu:</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;background-color:#f8fafb;border-left:3px solid #0e7a3c"><tr><td style="padding:14px 16px;font-size:15px;line-height:24px;color:#52666f;white-space:pre-wrap">${escapar(dados.comentario)}</td></tr></table>`,
    acao: dados.url ? { url: dados.url, texto: "Abrir comentário" } : undefined,
    rodape: "Mensagem automática da Múltiplus Ambiental. Você recebeu este aviso conforme as preferências de notificações do seu perfil.",
  });
}
