/**
 * Regras de apresentação do detalhe do projeto da administração (protótipo `sistema-gestao-multiplus/04-projeto`):
 * o texto das pendências do resumo, as abas de tarefas, o alerta de subtarefa atrasada, o papel do responsável,
 * a periodicidade e o tipo de cada documento. O atraso em si vem da mesma conta do resumo, na página. Funções puras, sem banco, testadas em `projeto-detalhe-regras.unit.test.ts`.
 */
import type { Perfil, Periodicidade } from "@prisma/client";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { subtarefaAberta } from "@/lib/situacao-subtarefa";

const plural = (n: number, singular: string, pluralTexto: string) => `${n} ${n === 1 ? singular : pluralTexto}`;

/** Status que encerram uma tarefa: saem de "Abertas" e entram em "Concluídas". */
const FECHADOS = new Set(["CONCLUIDO", "CANCELADO"]);

type CategoriaDePendencia = "suas" | "externas" | "outras";

export function categoriaDePendencia(propria: boolean, contasVisiveis: readonly { externo: boolean }[]): CategoriaDePendencia {
  if (propria) return "suas";
  return contasVisiveis.some(conta => conta.externo) ? "externas" : "outras";
}

type ItemDoQuadro = {
  ativo: boolean;
  status: string;
  prazo: Date | null;
  emConferenciaDesde: Date | null;
  categoria: CategoriaDePendencia;
};

/** Cada item visível conta uma vez. Encerrar ou desativar a tarefa retira o ramo inteiro do quadro. */
export function pendenciasDoProjetoInterno(
  tarefas: readonly (ItemDoQuadro & { subtarefas: readonly ItemDoQuadro[] })[],
  agora = new Date(),
) {
  const hoje = dataDeHojeEmSaoPaulo(agora);
  const contagem = { suas: 0, externas: 0, outras: 0 };
  function contarSeAtrasado(item: ItemDoQuadro) {
    if (item.prazo && item.prazo.getTime() < hoje && !item.emConferenciaDesde) contagem[item.categoria]++;
  }
  for (const tarefa of tarefas) {
    if (!aberta(tarefa)) continue;
    contarSeAtrasado(tarefa);
    for (const subtarefa of tarefa.subtarefas) {
      if (subtarefa.ativo && subtarefaAberta(subtarefa.status)) contarSeAtrasado(subtarefa);
    }
  }
  return { ...contagem, total: contagem.suas + contagem.externas + contagem.outras };
}

export function detalheDasPendencias({ suas, externas, outras }: Record<CategoriaDePendencia, number>): string {
  const partes = [
    suas && plural(suas, "sua", "suas"),
    externas && `${externas} de colaborador externo`,
    outras && plural(outras, "outra", "outras"),
  ].filter((parte): parte is string => typeof parte === "string");
  return new Intl.ListFormat("pt-BR").format(partes);
}

/**
 * Texto do quadro "Pendências": diz o que está atrasado ("1 subtarefa atrasada", "2 tarefas atrasadas",
 * "1 tarefa e 2 subtarefas atrasadas"). Sem atraso, `null` (a tela mostra "Nada atrasado").
 */
export function textoDasAtrasadas(tarefas: number, subtarefas: number): string | null {
  if (tarefas === 0 && subtarefas === 0) return null;
  if (subtarefas === 0) return `${plural(tarefas, "tarefa atrasada", "tarefas atrasadas")}`;
  if (tarefas === 0) return `${plural(subtarefas, "subtarefa atrasada", "subtarefas atrasadas")}`;
  // Com as duas, o total é ao menos 2: o adjetivo vai sempre no plural.
  return `${plural(tarefas, "tarefa", "tarefas")} e ${plural(subtarefas, "subtarefa", "subtarefas")} atrasadas`;
}

export const ABAS_DE_TAREFAS = ["abertas", "concluidas", "todas"] as const;
export type AbaDeTarefas = (typeof ABAS_DE_TAREFAS)[number];

export function interpretarAbaDeTarefas(valor: string | undefined): AbaDeTarefas {
  return (ABAS_DE_TAREFAS as readonly string[]).includes(valor ?? "") ? (valor as AbaDeTarefas) : "abertas";
}

type TarefaParaAba = { ativo: boolean; status: string };
const aberta = (tarefa: TarefaParaAba) => tarefa.ativo && !FECHADOS.has(tarefa.status);
const encerrada = (tarefa: TarefaParaAba) => tarefa.ativo && FECHADOS.has(tarefa.status);

/**
 * Abertas: ativas e em andamento. Concluídas: ativas concluídas ou canceladas, da mais recente para a mais antiga pelo prazo.
 * Todas: tudo, inclusive as desativadas (como antes), com as abertas primeiro.
 */
export function tarefasDaAba<T extends TarefaParaAba & { prazo: Date | null }>(tarefas: T[], aba: AbaDeTarefas): T[] {
  if (aba === "abertas") return tarefas.filter(aberta);
  if (aba === "concluidas") return tarefas.filter(encerrada).sort((a, b) => (b.prazo?.getTime() ?? 0) - (a.prazo?.getTime() ?? 0));
  return [...tarefas.filter(aberta), ...tarefas.filter((tarefa) => !aberta(tarefa))];
}

export function contagemDasAbas(tarefas: TarefaParaAba[]): Record<AbaDeTarefas, number> {
  return { abertas: tarefas.filter(aberta).length, concluidas: tarefas.filter(encerrada).length, todas: tarefas.length };
}

/** Responsável da tarefa como a tela recebe: usuário do sistema (com perfil) ou pessoa envolvida da empresa. */
export type ResponsavelDaTarefa =
  | { tipo: "usuario"; perfil: Perfil }
  | { tipo: "pessoa"; temAcesso: boolean; cargo: string | null };

/** Linha de baixo do responsável: "Equipe", "Administração", "Colaborador externo" ou o cargo da pessoa da empresa. */
export function papelDoResponsavel(responsavel: ResponsavelDaTarefa): string {
  if (responsavel.tipo === "usuario") {
    return { ADMIN: "Administração", ADMIN_INTERNO: "Equipe", ADMIN_EXTERNO: "Colaborador externo", CLIENTE: "Cliente" }[responsavel.perfil];
  }
  if (responsavel.temAcesso) return "Colaborador externo";
  return responsavel.cargo?.trim() || "Pessoa da empresa";
}

export const ROTULO_PERIODICIDADE: Record<Periodicidade, string> = {
  SEMANAL: "Semanal", MENSAL: "Mensal", TRIMESTRAL: "Trimestral", SEMESTRAL: "Semestral", ANUAL: "Anual",
};

/** "1/3 subtarefas" no protótipo: concluídas sobre as ativas que não foram canceladas. */
export function contagemDeSubtarefas(subtarefas: Array<{ ativo: boolean; status: string }>): { concluidas: number; total: number } {
  const validas = subtarefas.filter((s) => s.ativo && s.status !== "CANCELADO");
  return { concluidas: validas.filter((s) => s.status === "CONCLUIDO").length, total: validas.length };
}

export function textoDoAlertaDeSubtarefas(atrasadas: number): string | null {
  return atrasadas > 0 ? plural(atrasadas, "subtarefa atrasada", "subtarefas atrasadas") : null;
}

/** Ícone do documento: pasta para link de pasta do Drive, arquivo para o resto. */
export function tipoDoDocumento(link: string): "pasta" | "arquivo" {
  try {
    const url = new URL(link);
    return /(^|\.)drive\.google\.com$/.test(url.hostname) && /\/folders\//.test(url.pathname) ? "pasta" : "arquivo";
  } catch {
    return "arquivo";
  }
}

/** Onde o documento abre, ao lado do nome: "Drive" para o Google Drive e Docs; senão, o domínio. */
export function origemDoDocumento(link: string): string {
  try {
    const host = new URL(link).hostname.replace(/^www\./, "");
    return /(^|\.)(drive|docs)\.google\.com$/.test(host) ? "Drive" : host;
  } catch {
    return "Link";
  }
}

/** Limites da quantidade de parcelas do valor contratado; o banco confere o mesmo intervalo (CHECK em valores_projeto). */
export const PARCELAS = { minimo: 1, maximo: 120 } as const;

/** Lê o campo "Parcelas" do formulário: vazio é "não informado"; fora de 1 a 120 ou não inteiro é recusado. */
export function interpretarQuantidadeParcelas(valor: string | null | undefined): number | null {
  const texto = (valor ?? "").trim();
  if (!texto) return null;
  const numero = /^\d+$/.test(texto) ? Number(texto) : NaN;
  if (!Number.isInteger(numero) || numero < PARCELAS.minimo || numero > PARCELAS.maximo) {
    throw new Error(`Informe as parcelas como um número inteiro de ${PARCELAS.minimo} a ${PARCELAS.maximo}.`);
  }
  return numero;
}

/**
 * Linha abaixo do valor contratado: "12 parcelas de R$ 6.800,00" (parcelas iguais, arredondadas a centavos), "Pagamento
 * único" com uma parcela e nada quando não informado. Recebe o valor já em centavos para não depender do Decimal.
 */
export function textoDasParcelas(valorEmCentavos: number, quantidade: number | null | undefined, formatar: (reais: number) => string): string | null {
  if (!quantidade) return null;
  if (quantidade === 1) return "Pagamento único";
  return `${quantidade} parcelas de ${formatar(Math.round(valorEmCentavos / quantidade) / 100)}`;
}
