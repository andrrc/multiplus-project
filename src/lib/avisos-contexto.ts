/**
 * Regras puras dos avisos com contexto (Fase 4b-2, análise em docs/analises/fase4-avisos-com-contexto.md): a janela de 90 dias da
 * caixa, o trecho do comentário, a linha "Cliente · Projeto" e o rótulo do botão de cada aviso. Sem acesso a banco.
 */
import type { EventoNotificacao, Perfil } from "@prisma/client";

/** A caixa lista só os avisos dos últimos 90 dias. Nada é apagado: o histórico de cada registro continua inteiro. */
export const JANELA_DOS_AVISOS_DIAS = 90;
/** Tamanho máximo do trecho do comentário mostrado no aviso, reticências incluídas. */
export const TAMANHO_DO_TRECHO = 140;

const DIA_MS = 24 * 60 * 60 * 1000;

/** Item a que o aviso se refere. Só o id é guardado: nomes e textos são lidos na hora, sob o RLS de quem lê. */
export type AlvoDoAviso = { tipo: "PROJETO" | "TAREFA" | "SUBTAREFA"; id: string };

/** O aviso de um item é da subtarefa quando há subtarefa, senão da tarefa. */
export function alvoDoItem(tarefaId: string, subtarefaId?: string | null): AlvoDoAviso {
  return subtarefaId ? { tipo: "SUBTAREFA", id: subtarefaId } : { tipo: "TAREFA", id: tarefaId };
}

/** Início da janela de avisos: 90 dias antes de `agora`. */
export function inicioDaJanelaDosAvisos(agora: Date = new Date()): Date {
  return new Date(agora.getTime() - JANELA_DOS_AVISOS_DIAS * DIA_MS);
}

/** Dentro da janela: o aviso criado exatamente no limite ainda aparece. */
export function avisoDentroDaJanela(criadaEm: Date, agora: Date = new Date()): boolean {
  return criadaEm.getTime() >= inicioDaJanelaDosAvisos(agora).getTime();
}

/**
 * Trecho do comentário para o aviso: espaços e quebras de linha viram um espaço, e o texto longo é cortado no fim de uma palavra,
 * com reticências, sem passar de `maximo` caracteres (reticências incluídas). Conta pontos de código, não pedaços de UTF-16.
 */
export function cortarTrecho(texto: string, maximo: number = TAMANHO_DO_TRECHO): string {
  const letras = Array.from(texto.replace(/\s+/g, " ").trim());
  if (letras.length <= maximo) return letras.join("");
  const janela = letras.slice(0, maximo - 1);
  // Se a letra seguinte é um espaço, o corte já caiu no fim de uma palavra; senão recua até o último espaço.
  const fimDePalavra = letras[maximo - 1] === " ";
  const ultimoEspaco = janela.lastIndexOf(" ");
  const base = fimDePalavra || ultimoEspaco <= 0 ? janela : janela.slice(0, ultimoEspaco);
  return `${base.join("").trimEnd().replace(/[,;:]+$/, "")}…`;
}

/** "Cliente · Projeto" com o que a pessoa pôde ler; sem nenhum dos dois, não há linha. */
export function linhaDeContexto(cliente: string | null | undefined, projeto: string | null | undefined): string | null {
  const partes = [cliente, projeto].map((parte) => parte?.trim()).filter((parte): parte is string => Boolean(parte));
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** Só a administração e o interno recebem o trecho dos comentários; cliente e externo nunca. */
export function perfilVeTrechoDoComentario(perfil: Perfil): boolean {
  return perfil === "ADMIN" || perfil === "ADMIN_INTERNO";
}

export type RotuloDoBotaoDoAviso = "Abrir registro" | "Ver comprovantes" | "Conferir" | "Abrir";

/**
 * Rótulo do botão que abre o registro. O externo vê "Abrir"; no pedido de conclusão ainda pendente que tem arquivos, a administração
 * vê "Ver comprovantes" e o interno, "Conferir" (protótipos `10-avisos` e `colaborador-interno/08-avisos`); nos demais avisos,
 * "Abrir registro". O destino do botão não muda.
 */
export function rotuloDoBotaoDoAviso(dados: { evento: EventoNotificacao; perfil: Perfil; pedidoPendenteComArquivos: boolean }): RotuloDoBotaoDoAviso {
  if (dados.perfil === "ADMIN_EXTERNO") return "Abrir";
  if (dados.evento === "CONCLUSAO_SOLICITADA" && dados.pedidoPendenteComArquivos) {
    if (dados.perfil === "ADMIN") return "Ver comprovantes";
    if (dados.perfil === "ADMIN_INTERNO") return "Conferir";
  }
  return "Abrir registro";
}

/** Resultado do pedido de conclusão, no aviso que responde a quem pediu. A chave de deduplicação é a gravada na decisão. */
export type ResultadoDaConclusao = "confirmada" | "rejeitada";

export function resultadoDaConclusao(evento: EventoNotificacao, dedupeKey: string | null | undefined): ResultadoDaConclusao | null {
  if (evento !== "CONCLUSAO_SOLICITADA" || !dedupeKey) return null;
  // O disparo acrescenta o ID do destinatário. A chave sem esse sufixo também identifica a decisão.
  const fim = /^solicitacao-conclusao:[^:]+:(aprovada|rejeitada)(?::[^:]+)?$/.exec(dedupeKey)?.[1];
  return fim === "aprovada" ? "confirmada" : fim === "rejeitada" ? "rejeitada" : null;
}

/**
 * O aviso de rejeição guarda o motivo no fim da mensagem (o e-mail precisa dele). Na caixa o motivo sai em citação, lido do pedido,
 * então a mensagem é mostrada sem esse final; se o texto gravado não termina com ele, fica como está.
 */
export function mensagemSemMotivo(mensagem: string, motivo: string | null | undefined): string {
  const final = motivo ? ` Comentário: ${motivo}` : "";
  return final && mensagem.endsWith(final) ? mensagem.slice(0, -final.length) : mensagem;
}

/**
 * Destino ao abrir um aviso: só caminhos do próprio sistema ("/..."), nunca outro domínio (`//`, `/\\`, `http:`). Fora disso, a
 * caixa de avisos de quem abriu.
 */
export function destinoDoAviso(url: string | null | undefined, caixa: string): string {
  return url && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : caixa;
}
