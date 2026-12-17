/**
 * Régua de avisos de prazo (Fase 6.1, docs/analises/fase6-avisos-e-preferencias.md, decisões 1a, 2a, 3a e 5a). Regras puras, sem
 * banco: que aviso cada item recebe no dia, a chave que impede repetir o mesmo aviso e se a rotina diária deve rodar agora.
 *
 * - Prazo próximo: um primeiro aviso quando o item entra na janela de antecedência e um lembrete na véspera.
 * - Atraso: a partir do 1º dia de atraso (o dia do prazo não é atraso, como no semáforo), um aviso a cada N dias.
 * - Escalada: quando o atraso passa de N dias, um aviso à administração, uma vez por prazo.
 */
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";

export type ConfiguracaoDaRegua = {
  antecedenciaPadrao: number;
  lembreteVespera: boolean;
  avisoAtrasoACadaDias: number;
  escalarAdminAposDias: number;
};

export const REGUA_PADRAO: ConfiguracaoDaRegua = { antecedenciaPadrao: 7, lembreteVespera: true, avisoAtrasoACadaDias: 3, escalarAdminAposDias: 3 };

/** Limites aceitos na tela, no servidor e na CHECK do banco. */
export const LIMITES_DA_REGUA = {
  antecedenciaPadrao: { min: 1, max: 60 },
  avisoAtrasoACadaDias: { min: 1, max: 30 },
  escalarAdminAposDias: { min: 1, max: 60 },
} as const;
export const HORARIOS_DE_ENVIO = [7, 8, 9] as const;
export type HorarioDeEnvio = (typeof HORARIOS_DE_ENVIO)[number];

export type MarcoDaRegua =
  | { tipo: "primeiro" }
  | { tipo: "vespera" }
  | { tipo: "atraso"; ciclo: number; diasDeAtraso: number }
  | { tipo: "escalada"; diasDeAtraso: number };

/**
 * Avisos do dia para um item aberto. `diasRestantes` segue `calcularDiasRestantes` (0 = vence hoje; negativo = atrasado).
 * A chave de cada marco impede repetir: o "primeiro" é devolvido em todos os dias da janela, mas só sai no primeiro deles.
 */
export function marcosDoDia(diasRestantes: number, antecedencia: number, config: ConfiguracaoDaRegua): MarcoDaRegua[] {
  if (diasRestantes === 1 && config.lembreteVespera) return [{ tipo: "vespera" }];
  if (diasRestantes >= 1) return diasRestantes <= antecedencia ? [{ tipo: "primeiro" }] : [];
  // No dia do prazo não sai aviso novo: o item já recebeu o primeiro aviso ou o lembrete, e ainda não está atrasado.
  if (diasRestantes === 0) return [];
  const diasDeAtraso = -diasRestantes;
  const marcos: MarcoDaRegua[] = [{ tipo: "atraso", ciclo: Math.floor((diasDeAtraso - 1) / config.avisoAtrasoACadaDias), diasDeAtraso }];
  if (diasDeAtraso > config.escalarAdminAposDias) marcos.push({ tipo: "escalada", diasDeAtraso });
  return marcos;
}

export type ItemDaRegua = { tipo: "TAREFA" | "SUBTAREFA"; id: string };

const PREFIXO_ESCALADA = "escalada:";

/**
 * Chave do aviso, sem o destinatário (a rotina de envio acrescenta `:<usuário>`). O prazo entra na chave: prorrogar o prazo
 * recomeça a régua. O ciclo do atraso entra no lugar do dia, então um dia sem execução não faz o ciclo pular.
 */
export function chaveDoMarco(item: ItemDaRegua, prazo: Date, marco: MarcoDaRegua): string {
  const base = `${item.tipo}:${item.id}:${prazo.toISOString().slice(0, 10)}`;
  if (marco.tipo === "escalada") return `${PREFIXO_ESCALADA}${base}`;
  if (marco.tipo === "atraso") return `regua:${base}:atraso:${marco.ciclo}`;
  return `regua:${base}:${marco.tipo}`;
}

/** O aviso é a escalada de um item atrasado (e por isso leva o botão "Cobrar responsável")? */
export function ehAvisoDeEscalada(dedupeKey: string | null | undefined): boolean {
  return Boolean(dedupeKey?.startsWith(PREFIXO_ESCALADA));
}

/** Hora cheia em Brasília (0 a 23). */
export function horaEmSaoPaulo(agora: Date = new Date()): number {
  const hora = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(agora);
  return Number(hora);
}

/**
 * O cron chama a rotina de hora em hora (decisão 5a). Ela roda a partir do horário escolhido e só até dar certo uma vez no dia
 * de Brasília: se a execução das 8h falhar, a das 9h tenta de novo, e os avisos já reservados não se repetem.
 */
export function deveExecutarAgora(dados: { horarioEnvio: number; ultimoSucessoEm: Date | null }, agora: Date = new Date()): boolean {
  if (horaEmSaoPaulo(agora) < dados.horarioEnvio) return false;
  if (!dados.ultimoSucessoEm) return true;
  return dataDeHojeEmSaoPaulo(dados.ultimoSucessoEm) !== dataDeHojeEmSaoPaulo(agora);
}

const DATA_CURTA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** Título e mensagem de cada aviso. Tarefa e subtarefa são femininas: "A tarefa venceu", "A subtarefa venceu". */
export function textoDoAviso(dados: { tipo: "TAREFA" | "SUBTAREFA"; nome: string; prazo: Date; marco: MarcoDaRegua; responsavel?: string | null }): { titulo: string; mensagem: string } {
  const item = dados.tipo === "TAREFA" ? "A tarefa" : "A subtarefa";
  const data = DATA_CURTA.format(dados.prazo);
  switch (dados.marco.tipo) {
    case "primeiro":
      return { titulo: `Prazo próximo: ${dados.nome}`, mensagem: `${item} vence em ${data}.` };
    case "vespera":
      return { titulo: `Vence amanhã: ${dados.nome}`, mensagem: `${item} vence amanhã, ${data}.` };
    case "atraso":
      return { titulo: `Prazo vencido: ${dados.nome}`, mensagem: `${item} venceu em ${data} e está atrasada há ${dias(dados.marco.diasDeAtraso)}.` };
    case "escalada":
      return {
        titulo: `Atrasada há ${dias(dados.marco.diasDeAtraso)}: ${dados.nome}`,
        mensagem: `${item} venceu em ${data}. Responsável: ${dados.responsavel ?? "sem responsável com acesso"}.`,
      };
  }
}

/** Frase das Instruções do externo ("Prazos e avisos"), com os valores que a administração configurou. */
export function fraseDosAvisosDePrazo(config: ConfiguracaoDaRegua): string {
  const antecedencia = dias(config.antecedenciaPadrao);
  const vespera = config.lembreteVespera ? " e na véspera" : "";
  const atraso = config.avisoAtrasoACadaDias === 1 ? "todo dia" : `a cada ${dias(config.avisoAtrasoACadaDias)}`;
  return `Os avisos podem chegar quando uma tarefa ou subtarefa é atribuída a você, ${antecedencia} antes do prazo (ou com a antecedência definida na tarefa)${vespera}. Em caso de atraso, o aviso é enviado no primeiro dia e se repete ${atraso}.`;
}

/** Valida a configuração vinda do formulário; devolve a mensagem do primeiro problema, ou null. */
export function validarConfiguracaoDaRegua(dados: ConfiguracaoDaRegua & { horarioEnvio: number }): string | null {
  const inteiro = (valor: number, { min, max }: { min: number; max: number }) => Number.isInteger(valor) && valor >= min && valor <= max;
  if (!inteiro(dados.antecedenciaPadrao, LIMITES_DA_REGUA.antecedenciaPadrao)) return "O primeiro aviso deve ser de 1 a 60 dias antes do prazo.";
  if (!inteiro(dados.avisoAtrasoACadaDias, LIMITES_DA_REGUA.avisoAtrasoACadaDias)) return "O aviso de atraso deve se repetir a cada 1 a 30 dias.";
  if (!inteiro(dados.escalarAdminAposDias, LIMITES_DA_REGUA.escalarAdminAposDias)) return "A escalada deve ser depois de 1 a 60 dias de atraso.";
  if (!(HORARIOS_DE_ENVIO as readonly number[]).includes(dados.horarioEnvio)) return "Escolha o horário do envio: 07:00, 08:00 ou 09:00.";
  if (typeof dados.lembreteVespera !== "boolean") return "Lembrete na véspera inválido.";
  return null;
}
