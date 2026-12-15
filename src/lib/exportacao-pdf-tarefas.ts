import path from "node:path";
import PDFDocument from "pdfkit";
import { calcularDiasRestantes } from "@/ui/indicador-dias-restantes";
import { formatarDataCadastro, formatarDataHoraBrasilia } from "@/lib/datas";
import { interpretarResponsavel, type ResponsavelFiltro } from "@/lib/filtro-responsavel";
import { numeroCliente } from "@/lib/formatacao";
import { rotuloEnviadoEm } from "@/lib/prazo-em-conferencia";
import {
  buscarProjeto,
  listarClientesParaProjeto,
  listarItensAgenda,
  listarPrazos,
  listarProjetos,
  listarProjetosParaFiltro,
  listarResponsaveisParaFiltro,
  listarSubtarefasPrazos,
  listarTarefasParaFiltro,
  type FiltrosPrazos,
} from "@/lib/projetos-tarefas";
import { buscarLimitesSemaforo } from "@/lib/semaforo";
import { codigoProjeto, codigoTarefa } from "@/lib/identificadores-hierarquicos";
import { ehVisitaDaAgenda, rotuloDoEvento, type TipoEventoAgenda } from "@/lib/agenda-itens";
import { formatarHoraVisita } from "@/lib/horario-visita";
import { CHAVES_ORDEM_PROJETOS, ORDEM_PADRAO_PROJETOS, prepararListaProjetos } from "@/lib/lista-projetos";
import { calcularPercentualConclusao } from "@/lib/regras-projetos-tarefas";
import { intervaloDoMes } from "@/lib/agenda-periodo";
import { interpretarSituacao, rotulosSituacao, type FiltroSituacao } from "@/lib/situacao-prazo";
import { buscarEOrdenarSubtarefas, buscarEOrdenarTarefas, CHAVES_ORDEM_SUBTAREFAS, CHAVES_ORDEM_TAREFAS, filtrarPorSituacao } from "@/lib/lista-tarefas";
import { interpretarOrdem, type OrdemLista } from "@/lib/ordenacao-lista";
import type { ContextoUsuario } from "@/lib/prisma-app";

type TipoLista = "tarefas" | "subtarefas";
type TipoExportacao = TipoLista | "projetos" | "agenda" | "projeto";
type TomPrazo = "normal" | "atrasado" | "hoje" | "neutro";
type Celula = {
  texto: string;
  detalhe?: string;
  negrito?: boolean;
  centralizada?: boolean;
  algarismos?: boolean;
  tom?: TomPrazo;
};
export type Linha = Celula[];
type FiltrosExportacao = FiltrosPrazos & { incluirConcluidas: boolean; responsavel?: string | string[]; busca: string; ordem: OrdemLista; situacaoPrazo: FiltroSituacao };

const CORES = {
  tinta: "#0B2530",
  tinta2: "#12394A",
  verde: "#0E7A3C",
  cinza: "#5D7079",
  linha: "#DCE6E9",
  azulClaro: "#E8F4FC",
  vermelho: "#9A2A1E",
  ambar: "#B45309",
  branco: "#FFFFFF",
};
const MARGEM = 40;
const FONTES = path.join(process.cwd(), "src", "app", "fonts", "pdf-exportacao");
const LOGO = path.join(process.cwd(), "public", "logo-multiplus.png");

export function validarIdParametro(params: URLSearchParams, nome: string): string | undefined {
  const valores = params.getAll(nome);
  if (valores.length > 1) throw new Error(`O filtro ${nome} foi informado mais de uma vez.`);
  const valor = valores[0]?.trim();
  if (!valor) return undefined;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(valor)) throw new Error(`O filtro ${nome} é inválido.`);
  return valor;
}

function lerFiltros(params: URLSearchParams, tipo: TipoLista): FiltrosExportacao {
  const clienteId = validarIdParametro(params, "cliente");
  const projetoId = validarIdParametro(params, "projeto");
  const tarefaId = validarIdParametro(params, "tarefa");
  const responsaveis = params.getAll("responsavel");
  const responsavel = responsaveis.length > 1 ? responsaveis : responsaveis[0];
  const todos = params.getAll("todos");
  // Como na tela, concluídas e canceladas ficam fora, a menos que `todos=1` peça a lista completa.
  const incluirConcluidas = todos.length === 1 && todos[0] === "1";
  const busca = valorUnico(params, "busca") ?? "";
  if (busca.length > 120) throw new Error("O filtro busca é inválido.");
  return {
    clienteId,
    projetoId,
    tarefaId,
    responsavel,
    pendentes: !incluirConcluidas,
    incluirConcluidas,
    busca,
    // Como na tela, o botão de situação do prazo (Atrasados, Vencem em até N dias...) vale para a lista exportada.
    situacaoPrazo: interpretarSituacao(valorUnico(params, "situacao")),
    ordem: interpretarOrdem(valorUnico(params, "ordem"), tipo === "tarefas" ? CHAVES_ORDEM_TAREFAS : CHAVES_ORDEM_SUBTAREFAS),
  };
}

function labelFiltro(valor: string | undefined, opcoes: Array<{ id: string; nome: string }>, todos: string): string {
  if (!valor) return todos;
  return opcoes.find(opcao => opcao.id === valor)?.nome ?? "Sem correspondência";
}

function labelResponsavel(valor: string | string[] | undefined, opcoes: Array<{ valor: string; nome: string }>): string {
  const filtro: ResponsavelFiltro = interpretarResponsavel(valor);
  if (filtro.tipo === "todos") return "Todos os responsáveis";
  if (filtro.tipo === "sem") return "Sem responsável";
  if (filtro.tipo === "invalido") return "Filtro inválido";
  const chave = `${filtro.tipo}:${filtro.id}`;
  return opcoes.find(opcao => opcao.valor === chave)?.nome ?? "Sem correspondência";
}

function textoFiltros(
  filtros: FiltrosExportacao,
  clientes: Array<{ id: string; razaoSocial: string }>,
  projetos: Array<{ id: string; nome: string }>,
  tarefas: Array<{ id: string; nome: string }>,
  responsaveis: Array<{ valor: string; nome: string }>,
  limites: { diasAmareloAte: number },
) {
  const partes = [
    `Cliente: ${labelFiltro(filtros.clienteId, clientes.map(item => ({ id: item.id, nome: item.razaoSocial })), "Todos")}`,
    `Projeto: ${labelFiltro(filtros.projetoId, projetos, "Todos")}`,
    `Tarefa: ${labelFiltro(filtros.tarefaId, tarefas, "Todas")}`,
    `Responsável: ${labelResponsavel(filtros.responsavel, responsaveis)}`,
  ];
  partes.push(`Situação: ${filtros.incluirConcluidas ? "Todas" : "Pendentes"}`);
  if (filtros.situacaoPrazo !== "todos") {
    partes.push(`Situação do prazo: ${rotulosSituacao(limites.diasAmareloAte).find(([valor]) => valor === filtros.situacaoPrazo)?.[1] ?? "Todos"}`);
  }
  if (filtros.busca) partes.push(`Busca: "${filtros.busca}"`);
  return partes.join("  ·  ");
}

export function indicadorPrazo(prazo: Date | null, status: string, limites: { diasAmareloAte: number }, emConferenciaDesde?: Date | null): Celula {
  if (status === "CONCLUIDO") return { texto: "Concluído", tom: "normal", detalhe: prazo ? formatarDataCadastro(prazo) : undefined, algarismos: !!prazo };
  if (status === "CANCELADO") return { texto: "Cancelado", tom: "neutro", detalhe: prazo ? formatarDataCadastro(prazo) : undefined, algarismos: !!prazo };
  // Envio com comprovante aguardando conferência: o prazo não conta (a tela mostra o mesmo texto).
  if (emConferenciaDesde) return { texto: rotuloEnviadoEm(emConferenciaDesde), tom: "neutro", detalhe: prazo ? formatarDataCadastro(prazo) : undefined, algarismos: true };
  if (!prazo) return { texto: "Sem prazo", tom: "neutro" };

  const dias = calcularDiasRestantes(prazo);
  const texto = dias < 0
    ? `Atrasado ${Math.abs(dias)} ${Math.abs(dias) === 1 ? "dia" : "dias"}`
    : dias === 0
      ? "Vence hoje"
      : `${dias} ${dias === 1 ? "dia" : "dias"}`;
  return {
    texto,
    tom: dias < 0 ? "atrasado" : dias <= limites.diasAmareloAte ? "hoje" : "normal",
    detalhe: formatarDataCadastro(prazo),
    algarismos: true,
  };
}

export const STATUS_TAREFA: Record<string, string> = {
  A_INICIAR: "A iniciar",
  EM_ANDAMENTO: "Em andamento",
  AGUARDANDO_DOCUMENTO_CLIENTE: "Aguardando documento do cliente",
  VISITA_REUNIAO_AGENDADA: "Visita/reunião agendada",
  PROTOCOLADO: "Protocolado",
  SOB_ANALISE_ORGAO_AMBIENTAL: "Sob análise do órgão",
  COM_EXIGENCIA_A_CUMPRIR: "Com exigência a cumprir",
  CONCLUIDO: "Concluída",
  CANCELADO: "Cancelada",
};

export const STATUS_PROJETO: Record<string, string> = {
  A_INICIAR: "A iniciar",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
};

export const STATUS_SUBTAREFA: Record<string, string> = {
  A_INICIAR: "A iniciar",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDO: "Concluída",
  CANCELADO: "Cancelada",
};

function fontes(documento: PDFKit.PDFDocument) {
  documento.registerFont("Raleway", path.join(FONTES, "Raleway-Regular.ttf"));
  documento.registerFont("Raleway-Bold", path.join(FONTES, "Raleway-Bold.ttf"));
  documento.registerFont("Montserrat", path.join(FONTES, "Montserrat-Regular.ttf"));
  documento.registerFont("Montserrat-Bold", path.join(FONTES, "Montserrat-Bold.ttf"));
  documento.registerFont("DroidSerif", path.join(process.cwd(), "src", "app", "fonts", "droid-serif", "DroidSerif-Regular.ttf"));
  documento.registerFont("DroidSerif-Bold", path.join(process.cwd(), "src", "app", "fonts", "droid-serif", "DroidSerif-Bold.ttf"));
}

function largurasColunas(tipo: TipoLista, progresso: boolean) {
  if (tipo === "tarefas" && progresso) return [118, 112, 101, 40, 100, 62, 120, 109];
  if (tipo === "tarefas") return [130, 129, 118, 40, 120, 115, 110];
  return [100, 95, 101, 106, 40, 100, 115, 105];
}

function cabecalhoColunas(tipo: TipoLista, progresso: boolean) {
  if (tipo === "tarefas") return ["Tarefa", "Projeto", "Cliente", "ID", "Responsável", ...(progresso ? ["Subtarefas"] : []), "Prazo", "Status"];
  return ["Subtarefa", "Tarefa", "Projeto", "Cliente", "ID", "Responsável", "Prazo", "Status"];
}

function linhaTarefa(tarefa: Awaited<ReturnType<typeof listarPrazos>>[number], limites: { diasAmareloAte: number }, progresso: boolean): Linha {
  const qtdSemAtribuicao = tarefa._count.subtarefas;
  const linha: Linha = [
    {
      texto: tarefa.nome,
      negrito: true,
      ...(qtdSemAtribuicao > 0 ? { detalhe: `${qtdSemAtribuicao} ${qtdSemAtribuicao === 1 ? "subtarefa aguarda" : "subtarefas aguardam"} atribuição` } : {}),
    },
    { texto: tarefa.projeto.nome },
    { texto: tarefa.projeto.cliente.razaoSocial },
    { texto: numeroCliente(tarefa.projeto.cliente.numeroIdentificacao), centralizada: true, algarismos: true },
    { texto: tarefa.responsavel?.nome ?? tarefa.responsavelUsuario?.nome ?? "—" },
  ];
  if (progresso) {
    const total = tarefa.progressoSubtarefas?.total ?? 0;
    const concluidas = tarefa.progressoSubtarefas?.concluidas ?? 0;
    linha.push({ texto: `${concluidas}/${total}`, centralizada: true, algarismos: true });
  }
  linha.push(indicadorPrazo(tarefa.prazo, tarefa.status, limites, tarefa.emConferenciaDesde));
  linha.push({ texto: STATUS_TAREFA[tarefa.status] ?? tarefa.status });
  return linha;
}

function linhaSubtarefa(subtarefa: Awaited<ReturnType<typeof listarSubtarefasPrazos>>[number], limites: { diasAmareloAte: number }): Linha {
  return [
    { texto: subtarefa.titulo, negrito: true },
    { texto: subtarefa.tarefa.nome },
    { texto: subtarefa.tarefa.projeto.nome },
    { texto: subtarefa.tarefa.projeto.cliente.razaoSocial },
    { texto: numeroCliente(subtarefa.tarefa.projeto.cliente.numeroIdentificacao), centralizada: true, algarismos: true },
    { texto: subtarefa.atribuidoA?.nome ?? subtarefa.atribuidoAUsuario?.nome ?? "—" },
    indicadorPrazo(subtarefa.prazo, subtarefa.status, limites, subtarefa.emConferenciaDesde),
    { texto: STATUS_SUBTAREFA[subtarefa.status] ?? subtarefa.status },
  ];
}

function alturaTexto(doc: PDFKit.PDFDocument, texto: string, largura: number, fonte: string, tamanho: number) {
  doc.font(fonte).fontSize(tamanho);
  return doc.heightOfString(texto || "—", { width: largura, lineGap: 1 });
}

function desenharTextoComAlgarismos(doc: PDFKit.PDFDocument, texto: string, x: number, y: number, largura: number, tamanho: number, cor: string, centralizado = false) {
  const partes = texto.match(/\d+|\D+/g) ?? [texto];
  const partesMedidas = partes.map(parte => {
    const fonte = /^\d+$/.test(parte) ? "DroidSerif" : "Montserrat";
    doc.font(fonte).fontSize(tamanho);
    return { parte, fonte, largura: doc.widthOfString(parte) };
  });
  const total = partesMedidas.reduce((soma, parte) => soma + parte.largura, 0);
  let cursor = centralizado ? x + Math.max(0, (largura - total) / 2) : x;
  for (const parte of partesMedidas) {
    doc.font(parte.fonte).fontSize(tamanho).fillColor(cor).text(parte.parte, cursor, y, { lineBreak: false });
    cursor += parte.largura;
  }
}

function desenharLinha(doc: PDFKit.PDFDocument, linha: Linha, larguras: number[], x: number, y: number, altura: number) {
  let cursorX = x;
  for (let indice = 0; indice < linha.length; indice++) {
    const celula = linha[indice];
    const largura = larguras[indice];
    const recuo = 6;
    const textoX = cursorX + recuo;
    const textoW = largura - recuo * 2;
    const fonte = celula.negrito ? "Montserrat-Bold" : "Montserrat";
    const fonteTamanho = 7.8;
    const cor = celula.tom === "atrasado" ? CORES.vermelho : celula.tom === "hoje" ? CORES.ambar : celula.tom === "neutro" ? CORES.cinza : CORES.tinta;
    if (celula.algarismos) {
      desenharTextoComAlgarismos(doc, celula.texto, textoX, y + 5, textoW, fonteTamanho, cor, celula.centralizada);
    } else {
      doc.font(fonte).fontSize(fonteTamanho).fillColor(cor).text(celula.texto, textoX, y + 5, {
        width: textoW,
        height: Math.max(8, altura - 10),
        lineGap: 1,
        ellipsis: true,
        align: celula.centralizada ? "center" : undefined,
      });
    }
    if (celula.detalhe) {
      const textoPrincipalAltura = alturaTexto(doc, celula.texto, textoW, fonte, fonteTamanho);
      const detalheY = y + 5 + Math.min(textoPrincipalAltura, altura - 20) + 2;
      const detalheCor = celula.tom === "atrasado" ? CORES.vermelho : celula.tom === "hoje" ? CORES.ambar : celula.detalhe.endsWith("atribuição") ? CORES.ambar : CORES.cinza;
      if (celula.algarismos && /^\d{2}\/\d{2}\/\d{4}$/.test(celula.detalhe)) {
        doc.font("DroidSerif").fontSize(6.8).fillColor(CORES.cinza).text(celula.detalhe, textoX, detalheY, { width: textoW, lineBreak: false });
      } else {
        doc.font(celula.detalhe.endsWith("atribuição") ? "Montserrat" : "Montserrat").fontSize(6.6).fillColor(detalheCor).text(celula.detalhe, textoX, detalheY, {
          width: textoW,
          height: Math.max(7, altura - (detalheY - y) - 3),
          lineGap: 1,
          ellipsis: true,
          align: celula.centralizada ? "center" : "left",
        });
      }
    }
    cursorX += largura;
  }
}

function desenharCabecalhoPagina(
  doc: PDFKit.PDFDocument,
  titulo: string,
  contagem: string,
  filtros: string,
  colunas: string[],
  larguras: number[],
  continuacao: boolean,
) {
  const larguraPagina = doc.page.width;
  doc.rect(0, 0, larguraPagina, 66).fill(CORES.tinta);
  doc.image(LOGO, MARGEM, 10, { fit: [166, 45], valign: "center" });
  doc.rect(0, 66, larguraPagina, 4).fill("#1EBD1F");

  doc.font("Raleway-Bold").fontSize(20).fillColor(CORES.tinta).text(titulo, MARGEM, 82, { lineBreak: false });
  const subtitulo = continuacao ? "Continuação da listagem · filtros mantidos" : "Compromissos organizados conforme os filtros selecionados";
  doc.font("Montserrat").fontSize(8.2).fillColor(CORES.cinza).text(subtitulo, MARGEM, 109, { lineBreak: false });
  doc.font("Raleway-Bold").fontSize(9).fillColor(CORES.tinta).text(contagem, MARGEM, 88, { width: larguraPagina - MARGEM * 2, align: "right", lineBreak: false });

  const filtroY = 128;
  const filtroLargura = larguraPagina - MARGEM * 2;
  const filtroTextoAltura = Math.min(26, alturaTexto(doc, filtros, filtroLargura - 26, "Montserrat", 8.1));
  const filtroAltura = Math.max(42, 27 + filtroTextoAltura);
  doc.roundedRect(MARGEM, filtroY, filtroLargura, filtroAltura, 4).fill(CORES.azulClaro);
  doc.font("Raleway-Bold").fontSize(7).fillColor(CORES.tinta2).text("FILTROS APLICADOS", MARGEM + 13, filtroY + 7, { lineBreak: false });
  doc.font("Montserrat").fontSize(8.1).fillColor(CORES.tinta).text(filtros, MARGEM + 13, filtroY + 19, {
    width: filtroLargura - 26,
    height: filtroAltura - 22,
    lineGap: 1,
    ellipsis: true,
  });

  const tabelaY = filtroY + filtroAltura + 14;
  const alturaCabecalho = 25;
  const tabelaLargura = larguras.reduce((soma, valor) => soma + valor, 0);
  doc.roundedRect(MARGEM, tabelaY, tabelaLargura, alturaCabecalho, 3).fill(CORES.azulClaro);
  let x = MARGEM;
  for (let indice = 0; indice < colunas.length; indice++) {
    doc.font("Raleway-Bold").fontSize(7).fillColor(CORES.tinta).text(colunas[indice], x + 6, tabelaY + 8, {
      width: larguras[indice] - 12,
      lineBreak: false,
      align: indice === 3 ? "center" : "left",
      ellipsis: true,
    });
    x += larguras[indice];
  }
  doc.strokeColor(CORES.linha).lineWidth(0.6).moveTo(MARGEM, tabelaY + alturaCabecalho).lineTo(MARGEM + tabelaLargura, tabelaY + alturaCabecalho).stroke();
  return tabelaY + alturaCabecalho;
}

function desenharRodape(doc: PDFKit.PDFDocument, pagina: number, total: number, instante: Date) {
  const altura = doc.page.height;
  const largura = doc.page.width;
  doc.strokeColor(CORES.linha).lineWidth(0.7).moveTo(MARGEM, altura - 35).lineTo(largura - MARGEM, altura - 35).stroke();
  doc.font("Montserrat").fontSize(7).fillColor(CORES.cinza).text(`Gerado em ${formatarDataHoraBrasilia(instante)} (Brasília)`, MARGEM, altura - 24, { lineBreak: false });
  const rotulo = `Página ${pagina} de ${total}`;
  desenharTextoComAlgarismos(doc, rotulo, largura - MARGEM - 105, altura - 24, 105, 7, CORES.cinza, true);
}

export function gerarBufferPdf(
  titulo: string,
  contagem: string,
  resumoFiltros: string,
  colunas: string[],
  larguras: number[],
  linhas: Linha[],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const documento = new PDFDocument({ size: "A4", layout: "landscape", margin: 0, bufferPages: true, compress: true, autoFirstPage: false });
    fontes(documento);
    const partes: Buffer[] = [];
    documento.on("data", parte => partes.push(Buffer.from(parte)));
    documento.on("error", reject);
    documento.on("end", () => resolve(Buffer.concat(partes)));

    let y = 0;
    const iniciarPagina = (continuacao: boolean) => {
      documento.addPage({ size: "A4", layout: "landscape", margin: 0 });
      y = desenharCabecalhoPagina(documento, titulo, contagem, resumoFiltros, colunas, larguras, continuacao) + 2;
    };
    iniciarPagina(false);

    if (linhas.length === 0) {
      const larguraPagina = documento.page.width;
      documento.font("Montserrat").fontSize(10).fillColor(CORES.cinza).text("Nenhum item encontrado", MARGEM, y + 28, {
        width: larguraPagina - MARGEM * 2,
        align: "center",
      });
    } else {
      const larguraUtil = larguras.map(largura => largura - 12);
      const limiteY = documento.page.height - 52;
      for (const linha of linhas) {
        const alturas = linha.map((celula, indice) => {
          const fonte = celula.negrito ? "Montserrat-Bold" : "Montserrat";
          const tamanho = 7.8;
          let altura = alturaTexto(documento, celula.texto, larguraUtil[indice], fonte, tamanho);
          if (celula.detalhe) altura += 8;
          return altura;
        });
        const alturaLinha = Math.max(27, Math.min(100, Math.max(...alturas) + 10));
        if (y + alturaLinha > limiteY) {
          iniciarPagina(true);
        }
        desenharLinha(documento, linha, larguras, MARGEM, y, alturaLinha);
        y += alturaLinha;
        documento.strokeColor(CORES.linha).lineWidth(0.55).moveTo(MARGEM, y).lineTo(MARGEM + larguras.reduce((soma, valor) => soma + valor, 0), y).stroke();
      }
    }

    const intervalo = documento.bufferedPageRange();
    const instanteGeracao = new Date();
    for (let indice = 0; indice < intervalo.count; indice++) {
      documento.switchToPage(intervalo.start + indice);
      desenharRodape(documento, indice + 1, intervalo.count, instanteGeracao);
    }
    documento.end();
  });
}

const COLUNAS_PROJETOS = ["Projeto", "Cliente", "Proposta", "ID", "Progresso", "Prazo", "Status"];
const LARGURAS_PROJETOS = [170, 140, 70, 78, 70, 120, 114];

export function valorUnico(params: URLSearchParams, nome: string): string | undefined {
  const valores = params.getAll(nome);
  if (valores.length > 1) throw new Error(`O filtro ${nome} foi informado mais de uma vez.`);
  return valores[0]?.trim() || undefined;
}

/** Lista de Projetos em PDF, com os mesmos filtros e a mesma ordem da tela (cliente, busca, situação do prazo, concluídos e cancelados, desativados). */
async function gerarExportacaoProjetosPdf(ctx: ContextoUsuario, params: URLSearchParams) {
  const clienteId = validarIdParametro(params, "cliente");
  const busca = valorUnico(params, "busca");
  if (busca && busca.length > 120) throw new Error("O filtro busca é inválido.");
  const desativados = valorUnico(params, "desativados") === "1";
  const mostrarFechados = valorUnico(params, "todos") === "1";
  const ordem = interpretarOrdem(valorUnico(params, "ordem"), CHAVES_ORDEM_PROJETOS);
  const [projetos, clientes, limites] = await Promise.all([
    listarProjetos(ctx, desativados, busca, clienteId),
    listarClientesParaProjeto(ctx),
    buscarLimitesSemaforo(ctx),
  ]);
  const { situacaoFiltro, visiveis } = prepararListaProjetos(projetos, limites, valorUnico(params, "situacao"), { mostrarFechados, ordem: ordem ?? ORDEM_PADRAO_PROJETOS });
  const rotuloSituacao = rotulosSituacao(limites.diasAmareloAte).find(([valor]) => valor === situacaoFiltro)?.[1] ?? "Todos";
  const resumo = [
    `Cliente: ${labelFiltro(clienteId, clientes.map(item => ({ id: item.id, nome: item.razaoSocial })), "Todos")}`,
    `Busca: ${busca ? `"${busca}"` : "Nenhuma"}`,
    `Situação do prazo: ${rotuloSituacao}`,
    `Concluídos e cancelados: ${mostrarFechados ? "Incluídos" : "Não incluídos"}`,
    `Desativados: ${desativados ? "Incluídos" : "Não incluídos"}`,
  ].join("  ·  ");

  const linhas: Linha[] = visiveis.map(({ projeto: p }) => {
    const { conclusao } = p;
    return [
      { texto: p.nome, negrito: true },
      { texto: p.cliente.razaoSocial },
      { texto: p.numeroProposta ?? "—", algarismos: !!p.numeroProposta },
      { texto: codigoProjeto(p.cliente.numeroIdentificacao, p.numeroLocal), centralizada: true, algarismos: true },
      { texto: conclusao.total === 0 ? "—" : `${conclusao.concluidas}/${conclusao.total}`, centralizada: true, algarismos: conclusao.total > 0 },
      p.ativo
        ? indicadorPrazo(p.dataPrevistaConclusao, p.status, limites)
        : { texto: "—", tom: "neutro", detalhe: p.dataPrevistaConclusao ? formatarDataCadastro(p.dataPrevistaConclusao) : undefined, algarismos: !!p.dataPrevistaConclusao },
      { texto: p.ativo ? STATUS_PROJETO[p.status] ?? p.status : "Desativado" },
    ];
  });
  return gerarBufferPdf("Projetos", `${linhas.length} ${linhas.length === 1 ? "projeto" : "projetos"}`, resumo, COLUNAS_PROJETOS, LARGURAS_PROJETOS, linhas);
}

const COLUNAS_PROJETO = ["Tarefa", "ID", "Responsável", "Subtarefas", "Prazo", "Status"];
const LARGURAS_PROJETO = [210, 100, 140, 66, 126, 120];

/**
 * Um projeto em PDF: o resumo (cliente, proposta, ID, status, prazo e progresso) e as suas tarefas ativas, abertas primeiro.
 * Não leva o valor contratado nem comentários: é um resumo para circular, como a lista de projetos.
 */
async function gerarExportacaoProjetoPdf(ctx: ContextoUsuario, params: URLSearchParams) {
  const id = validarIdParametro(params, "id");
  if (!id) throw new Error("O filtro id é obrigatório.");
  const [projeto, limites] = await Promise.all([buscarProjeto(ctx, id), buscarLimitesSemaforo(ctx)]);
  if (!projeto) throw new Error("O filtro id não corresponde a um projeto ativo.");
  const conclusao = calcularPercentualConclusao(projeto.tarefas);
  const resumo = [
    `Cliente: ${projeto.cliente.razaoSocial}`,
    `Proposta: ${projeto.numeroProposta ?? "não informada"}`,
    `ID: ${codigoProjeto(projeto.cliente.numeroIdentificacao, projeto.numeroLocal)}`,
    `Status: ${STATUS_PROJETO[projeto.status] ?? projeto.status}`,
    `Previsão de conclusão: ${projeto.dataPrevistaConclusao ? formatarDataCadastro(projeto.dataPrevistaConclusao) : "sem previsão"}`,
    `Tarefas concluídas: ${conclusao.total === 0 ? "—" : `${conclusao.concluidas}/${conclusao.total}`}`,
  ].join("  ·  ");
  const linhas = linhasDoProjeto(projeto, limites);
  return gerarBufferPdf(projeto.nome, `${linhas.length} ${linhas.length === 1 ? "tarefa" : "tarefas"}`, resumo, COLUNAS_PROJETO, LARGURAS_PROJETO, linhas);
}

/** Linhas do PDF do projeto: as tarefas abertas primeiro. Separada para o texto do prazo (inclusive "Enviado em") ser testável. */
export function linhasDoProjeto(
  projeto: {
    numeroLocal: number;
    cliente: { numeroIdentificacao: number };
    tarefas: Array<{
      nome: string;
      numeroLocal: number;
      prazo: Date | null;
      status: string;
      emConferenciaDesde?: Date | null;
      responsavel: { nome: string } | null;
      subtarefas: Array<{ status: string }>;
    }>;
  },
  limites: { diasAmareloAte: number },
): Linha[] {
  const fechada = (status: string) => status === "CONCLUIDO" || status === "CANCELADO";
  const tarefas = [...projeto.tarefas].sort((a, b) => Number(fechada(a.status)) - Number(fechada(b.status)));
  return tarefas.map(tarefa => {
    const subtarefas = tarefa.subtarefas.filter(item => item.status !== "CANCELADO");
    const concluidas = subtarefas.filter(item => item.status === "CONCLUIDO").length;
    return [
      { texto: tarefa.nome, negrito: true },
      { texto: codigoTarefa(projeto.cliente.numeroIdentificacao, projeto.numeroLocal, tarefa.numeroLocal), algarismos: true },
      { texto: tarefa.responsavel?.nome ?? "—" },
      { texto: subtarefas.length === 0 ? "—" : `${concluidas}/${subtarefas.length}`, centralizada: true, algarismos: subtarefas.length > 0 },
      indicadorPrazo(tarefa.prazo, tarefa.status, limites, tarefa.emConferenciaDesde),
      { texto: STATUS_TAREFA[tarefa.status] ?? tarefa.status },
    ];
  });
}

export const COLUNAS_AGENDA = ["Data", "Item", "Projeto", "Cliente", "Responsável", "Situação"];
export const LARGURAS_AGENDA = [68, 190, 135, 135, 120, 114];
export const NOMES_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/**
 * Agenda do mês em PDF, com os mesmos filtros da tela (mês, cliente, projeto, responsável e só visitas e reuniões).
 * O mês vem da mesma conta da tela (`intervaloDoMes`); uma ocorrência futura de tarefa recorrente sai marcada como tal.
 */
async function gerarExportacaoAgendaPdf(ctx: ContextoUsuario, params: URLSearchParams) {
  const clienteId = validarIdParametro(params, "cliente");
  const projetoId = validarIdParametro(params, "projeto");
  const responsaveis = params.getAll("responsavel");
  const responsavel = responsaveis.length > 1 ? responsaveis : responsaveis[0];
  const mes = valorUnico(params, "mes");
  if (mes && !/^\d{4}-\d{2}$/.test(mes)) throw new Error("O filtro mes é inválido.");
  const apenasVisitas = valorUnico(params, "visitas") === "1";
  const periodo = intervaloDoMes(mes);
  const [itens, clientes, projetos, responsaveisOpcoes, limites] = await Promise.all([
    listarItensAgenda(ctx, periodo.inicio, periodo.fim, { clienteId, projetoId, responsavel, visitas: apenasVisitas }),
    listarClientesParaProjeto(ctx),
    listarProjetosParaFiltro(ctx),
    listarResponsaveisParaFiltro(ctx, "tarefas", { clienteId, projetoId, pendentes: false }),
    buscarLimitesSemaforo(ctx),
  ]);
  const resumo = [
    `Mês: ${NOMES_MESES[periodo.atual.mes]} de ${periodo.atual.ano}`,
    `Cliente: ${labelFiltro(clienteId, clientes.map(item => ({ id: item.id, nome: item.razaoSocial })), "Todos")}`,
    `Projeto: ${labelFiltro(projetoId, projetos.map(item => ({ id: item.id, nome: item.nome })), "Todos")}`,
    `Responsável: ${labelResponsavel(responsavel, responsaveisOpcoes)}`,
    `Tipo: ${apenasVisitas ? "Só visitas e reuniões" : "Todos"}`,
  ].join("  ·  ");
  const linhas = linhasDaAgenda(itens, limites);
  return gerarBufferPdf("Agenda", `${linhas.length} ${linhas.length === 1 ? "item" : "itens"}`, resumo, COLUNAS_AGENDA, LARGURAS_AGENDA, linhas);
}

/** Linhas do PDF da agenda. Separada para o texto do prazo (inclusive "Enviado em") ser testável. */
export function linhasDaAgenda(
  itens: Array<{
    prazo: Date;
    nome: string;
    status: string;
    tipo?: TipoEventoAgenda;
    visita?: boolean;
    horaVisitaMinutos?: number | null;
    tarefaNome?: string;
    codigoVisivel?: string;
    projetada: boolean;
    emConferenciaDesde?: Date | null;
    projeto: { nome: string; cliente: { razaoSocial: string } };
    responsaveis: ReadonlyArray<{ nome: string }>;
  }>,
  limites: { diasAmareloAte: number },
): Linha[] {
  return itens.map((item): Linha => [
    { texto: formatarDataCadastro(item.prazo), algarismos: true },
    {
      texto: item.nome,
      negrito: true,
      ...(item.tipo || ehVisitaDaAgenda(item) ? {
        detalhe: [formatarHoraVisita(item.horaVisitaMinutos), rotuloDoEvento(item), item.codigoVisivel, item.tarefaNome && `em ${item.tarefaNome}`].filter(Boolean).join(" · "),
      } : {}),
    },
    { texto: item.projeto.nome },
    { texto: item.projeto.cliente.razaoSocial },
    // No documento, o nome real de cada responsável, inclusive o de quem exportou: o PDF circula.
    { texto: item.responsaveis.length === 0 ? "—" : item.responsaveis.map((r) => r.nome).join(", ") },
    // A ocorrência futura ainda não existe como tarefa, então não tem situação de prazo.
    item.projetada ? { texto: "Próxima ocorrência", tom: "neutro" } : indicadorPrazo(item.prazo, item.status, limites, item.emConferenciaDesde),
  ]);
}

export async function gerarExportacaoTarefasPdf(ctx: ContextoUsuario, params: URLSearchParams, tipo: TipoExportacao) {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
  if (tipo === "projetos") return gerarExportacaoProjetosPdf(ctx, params);
  if (tipo === "agenda") return gerarExportacaoAgendaPdf(ctx, params);
  if (tipo === "projeto") return gerarExportacaoProjetoPdf(ctx, params);
  const filtros = lerFiltros(params, tipo);
  const filtrosConsulta: FiltrosPrazos = {
    clienteId: filtros.clienteId,
    projetoId: filtros.projetoId,
    tarefaId: filtros.tarefaId,
    responsavel: filtros.responsavel,
    pendentes: filtros.pendentes,
  };
  const baseResponsaveis: FiltrosPrazos = { ...filtrosConsulta, responsavel: undefined };
  const [clientes, projetos, tarefasFiltro, responsaveis, limites] = await Promise.all([
    listarClientesParaProjeto(ctx),
    listarProjetosParaFiltro(ctx),
    listarTarefasParaFiltro(ctx),
    listarResponsaveisParaFiltro(ctx, tipo, baseResponsaveis),
    buscarLimitesSemaforo(ctx),
  ]);
  const resumo = textoFiltros(filtros, clientes, projetos.map(item => ({ id: item.id, nome: item.nome })), tarefasFiltro.map(item => ({ id: item.id, nome: `${item.projeto.nome} · ${item.nome}` })), responsaveis, limites);

  if (tipo === "tarefas") {
    const tipoResponsavel = interpretarResponsavel(filtros.responsavel).tipo;
    const mostrarProgresso = tipoResponsavel !== "todos" && tipoResponsavel !== "invalido";
    const tarefas = filtrarPorSituacao(buscarEOrdenarTarefas(await listarPrazos(ctx, filtrosConsulta, mostrarProgresso), filtros.busca, filtros.ordem), filtros.situacaoPrazo, limites.diasAmareloAte);
    const colunas = cabecalhoColunas(tipo, mostrarProgresso);
    const linhas = tarefas.map(tarefa => linhaTarefa(tarefa, limites, mostrarProgresso));
    return gerarBufferPdf("Tarefas", `${tarefas.length} ${tarefas.length === 1 ? "tarefa" : "tarefas"}`, resumo, colunas, largurasColunas(tipo, mostrarProgresso), linhas);
  }

  const subtarefas = filtrarPorSituacao(buscarEOrdenarSubtarefas(await listarSubtarefasPrazos(ctx, filtrosConsulta), filtros.busca, filtros.ordem), filtros.situacaoPrazo, limites.diasAmareloAte);
  const colunas = cabecalhoColunas(tipo, false);
  const linhas = subtarefas.map(subtarefa => linhaSubtarefa(subtarefa, limites));
  return gerarBufferPdf("Subtarefas", `${subtarefas.length} ${subtarefas.length === 1 ? "subtarefa" : "subtarefas"}`, resumo, colunas, largurasColunas(tipo, false), linhas);
}
