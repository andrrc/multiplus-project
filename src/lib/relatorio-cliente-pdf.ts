/**
 * Fase 5.4 — PDF do relatório do cliente e do resumo mensal, gerados no servidor com `pdfkit` (decisão 4a).
 * O relatório recebe o mesmo `RelatorioCliente` da prévia. Cada texto escrito na folha é guardado em `textos`,
 * para os testes conferirem que o PDF traz o mesmo conteúdo da prévia.
 */
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatarDataCadastro } from "@/lib/datas";
import { ROTULO_SELO } from "@/lib/etapas-portal-regras";
import type { RelatorioCliente } from "@/lib/relatorio-cliente";
import { AVISO_DOCUMENTOS_OFICIAIS, ROTULO_SECAO, rodapeDoRelatorio, rotuloDoMes } from "@/lib/relatorio-cliente-regras";
import type { DadosResumoMensal } from "@/lib/resumo-mensal-regras";
import { descreverResponsavel, rotuloDaPendencia, textosDaSituacao } from "@/lib/painel-cliente-regras";

const FONTES = path.join(process.cwd(), "src", "app", "fonts", "pdf-exportacao");
const LOGO = path.join(process.cwd(), "public", "logo-multiplus.png");
const MARGEM = 42;
const RODAPE_RESERVADO = 70;
const CORES = { tinta: "#0B2530", cinza: "#5D7079", linha: "#DCE6E9", fundo: "#F4F7F8", vermelho: "#9A2A1E", verde: "#1EBD1F" };

type Coluna = { titulo: string; largura: number };

class Folha {
  readonly doc: PDFKit.PDFDocument;
  readonly textos: string[] = [];
  y = 0;

  constructor() {
    this.doc = new PDFDocument({ size: "A4", margin: MARGEM, bufferPages: true, info: { Title: "Relatório Múltiplus", Author: "Múltiplus" } });
    this.doc.registerFont("Raleway-Bold", path.join(FONTES, "Raleway-Bold.ttf"));
    this.doc.registerFont("Montserrat", path.join(FONTES, "Montserrat-Regular.ttf"));
    this.doc.registerFont("Montserrat-Bold", path.join(FONTES, "Montserrat-Bold.ttf"));
  }

  get largura() {
    return this.doc.page.width - MARGEM * 2;
  }

  escrever(texto: string, opcoes: { fonte?: string; tamanho?: number; cor?: string; x?: number; largura?: number; avancar?: boolean } = {}) {
    const { fonte = "Montserrat", tamanho = 9, cor = CORES.tinta, x = MARGEM, largura = this.largura, avancar = true } = opcoes;
    this.textos.push(texto);
    this.doc.font(fonte).fontSize(tamanho).fillColor(cor).text(texto, x, this.y, { width: largura, lineGap: 1.5 });
    const altura = this.doc.heightOfString(texto, { width: largura, lineGap: 1.5 });
    if (avancar) this.y += altura;
    return altura;
  }

  cabecalho(titulo: string, subtitulo: string, detalhe?: string) {
    const largura = this.doc.page.width;
    this.doc.rect(0, 0, largura, 62).fill(CORES.tinta);
    this.doc.image(LOGO, MARGEM, 10, { fit: [150, 42], valign: "center" });
    this.doc.rect(0, 62, largura, 4).fill(CORES.verde);
    this.y = 86;
    this.escrever(titulo, { fonte: "Raleway-Bold", tamanho: 17 });
    this.y += 4;
    this.escrever(subtitulo, { tamanho: 9.5, cor: CORES.cinza });
    if (detalhe) this.escrever(detalhe, { tamanho: 8.5, cor: CORES.cinza });
    this.y += 14;
  }

  garantirEspaco(altura: number) {
    if (this.y + altura <= this.doc.page.height - RODAPE_RESERVADO) return false;
    this.doc.addPage();
    this.y = MARGEM;
    return true;
  }

  secao(titulo: string) {
    this.garantirEspaco(60);
    this.y += 6;
    this.escrever(titulo, { fonte: "Raleway-Bold", tamanho: 12 });
    this.y += 6;
  }

  vazio(texto: string) {
    this.escrever(texto, { tamanho: 9, cor: CORES.cinza });
    this.y += 8;
  }

  tabela(colunas: Coluna[], linhas: Array<Array<{ texto: string; cor?: string }>>) {
    const total = colunas.reduce((soma, coluna) => soma + coluna.largura, 0);
    const escala = this.largura / total;
    const larguras = colunas.map((coluna) => coluna.largura * escala);
    const recuo = 5;
    const titulos = () => {
      this.doc.rect(MARGEM, this.y, this.largura, 20).fill(CORES.fundo);
      let x = MARGEM;
      colunas.forEach((coluna, indice) => {
        this.doc.font("Montserrat-Bold").fontSize(7.8).fillColor(CORES.cinza)
          .text(coluna.titulo, x + recuo, this.y + 6, { width: larguras[indice] - recuo * 2, lineBreak: false });
        x += larguras[indice];
      });
      this.y += 20;
    };
    titulos();
    for (const linha of linhas) {
      this.doc.font("Montserrat").fontSize(8.6);
      const altura = Math.max(...linha.map((celula, indice) => this.doc.heightOfString(celula.texto, { width: larguras[indice] - recuo * 2, lineGap: 1 }))) + 10;
      if (this.garantirEspaco(altura)) titulos();
      let x = MARGEM;
      linha.forEach((celula, indice) => {
        this.textos.push(celula.texto);
        this.doc.font("Montserrat").fontSize(8.6).fillColor(celula.cor ?? CORES.tinta)
          .text(celula.texto, x + recuo, this.y + 5, { width: larguras[indice] - recuo * 2, lineGap: 1 });
        x += larguras[indice];
      });
      this.y += altura;
      this.doc.moveTo(MARGEM, this.y).lineTo(MARGEM + this.largura, this.y).lineWidth(0.5).strokeColor(CORES.linha).stroke();
    }
    this.y += 12;
  }

  rodape(texto: string) {
    this.garantirEspaco(40);
    this.y += 10;
    this.doc.moveTo(MARGEM, this.y).lineTo(MARGEM + this.largura, this.y).lineWidth(0.5).strokeColor(CORES.linha).stroke();
    this.y += 8;
    this.escrever(texto, { tamanho: 7.8, cor: CORES.cinza });
  }

  async finalizar(): Promise<{ pdf: Buffer; textos: string[] }> {
    const paginas = this.doc.bufferedPageRange();
    for (let indice = 0; indice < paginas.count; indice++) {
      this.doc.switchToPage(paginas.start + indice);
      // O número fica dentro da margem inferior; sem zerá-la, o pdfkit abriria uma página em branco.
      this.doc.page.margins.bottom = 0;
      this.doc.font("Montserrat").fontSize(7.5).fillColor(CORES.cinza)
        .text(`Página ${indice + 1} de ${paginas.count}`, MARGEM, this.doc.page.height - 30, { width: this.largura, align: "right", lineBreak: false });
    }
    const partes: Buffer[] = [];
    this.doc.on("data", (parte: Buffer) => partes.push(parte));
    const fim = new Promise<void>((resolver) => this.doc.on("end", () => resolver()));
    this.doc.end();
    await fim;
    return { pdf: Buffer.concat(partes), textos: this.textos };
  }
}

const dia = (data: Date) => formatarDataCadastro(data);
const diaCurto = (data: Date) => formatarDataCadastro(data).slice(0, 5);

export async function gerarRelatorioClientePdf(relatorio: RelatorioCliente) {
  const folha = new Folha();
  folha.cabecalho(
    "Relatório de gestão ambiental",
    `${relatorio.empresa} · ${relatorio.unidade} · ${relatorio.periodo}`,
    `Situação em ${dia(relatorio.situacaoEm)}`,
  );
  if (relatorio.secoes.length === 0) folha.vazio("Nenhuma seção escolhida.");
  relatorio.secoes.forEach((secao, indice) => {
    folha.secao(`${indice + 1}. ${ROTULO_SECAO[secao]}`);
    if (secao === "situacao" && relatorio.situacao) {
      const textos = textosDaSituacao(relatorio.situacao);
      const percentual = relatorio.situacao.percentual;
      folha.escrever(percentual === null ? textos.titulo : `${textos.titulo} (${percentual}%)`, { fonte: "Montserrat-Bold", tamanho: 10 });
      folha.escrever(textos.frase, { tamanho: 9, cor: CORES.cinza });
      folha.y += 6;
      folha.tabela(
        textos.quadros.map((quadro) => ({ titulo: quadro.rotulo, largura: 1 })),
        [textos.quadros.map((quadro) => ({ texto: `${quadro.numero} ${quadro.texto}` }))],
      );
    }
    if (secao === "pendencias") {
      if (relatorio.pendencias.length === 0) return folha.vazio("Nada pendente com a sua empresa.");
      folha.tabela(
        [{ titulo: "Item", largura: 36 }, { titulo: "Responsável", largura: 30 }, { titulo: "Prazo", largura: 12 }, { titulo: "Situação", largura: 22 }],
        relatorio.pendencias.map((linha) => [
          { texto: linha.nome },
          { texto: descreverResponsavel(linha, relatorio.mostrarUnidade) },
          { texto: linha.prazo ? dia(linha.prazo) : "—" },
          { texto: rotuloDaPendencia(linha.situacao), cor: linha.situacao.tipo === "atrasado" ? CORES.vermelho : undefined },
        ]),
      );
    }
    if (secao === "projetos") {
      if (relatorio.projetos.length === 0) return folha.vazio("Nenhum projeto em andamento.");
      folha.tabela(
        [{ titulo: "Projeto", largura: 30 }, ...(relatorio.mostrarUnidade ? [{ titulo: "Unidade", largura: 14 }] : []), { titulo: "Etapa atual", largura: 28 }, { titulo: "Com quem", largura: 16 }, { titulo: "Prazo", largura: 12 }],
        relatorio.projetos.map((linha) => [
          { texto: linha.nome },
          ...(relatorio.mostrarUnidade ? [{ texto: linha.unidade ?? "—" }] : []),
          { texto: linha.etapa },
          { texto: linha.comQuem ? ROTULO_SELO[linha.comQuem] : "—" },
          { texto: linha.prazo ? dia(linha.prazo) : "Sem previsão" },
        ]),
      );
    }
    if (secao === "entregas") {
      if (relatorio.entregas.length === 0) return folha.vazio("Nenhuma entrega concluída no período.");
      folha.tabela(
        [{ titulo: "Data", largura: 12 }, { titulo: "Entrega", largura: 48 }, { titulo: "Projeto", largura: 40 }],
        relatorio.entregas.map((linha) => [
          { texto: diaCurto(linha.data) },
          { texto: linha.etapa },
          { texto: relatorio.mostrarUnidade && linha.unidade ? `${linha.projeto} (${linha.unidade})` : linha.projeto },
        ]),
      );
    }
    if (secao === "vencimentos") {
      if (relatorio.vencimentos.length === 0) return folha.vazio("Nenhum vencimento nos próximos 90 dias.");
      folha.tabela(
        [{ titulo: "Data", largura: 16 }, { titulo: "Item", largura: 38 }, { titulo: "Projeto", largura: 28 }, { titulo: "Com quem", largura: 18 }],
        relatorio.vencimentos.map((linha) => [
          { texto: linha.vencido ? `Vencido em ${dia(linha.data)}` : dia(linha.data), cor: linha.vencido ? CORES.vermelho : undefined },
          { texto: linha.item },
          { texto: linha.projeto },
          { texto: linha.comQuem ? ROTULO_SELO[linha.comQuem] : "—" },
        ]),
      );
    }
  });
  folha.rodape(rodapeDoRelatorio(relatorio.geradoPor, relatorio.geradoEm));
  return folha.finalizar();
}

const STATUS_PROJETO: Record<string, string> = { A_INICIAR: "A iniciar", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", CANCELADO: "Cancelado" };
/** PDF do resumo mensal guardado (decisão 5a): o mesmo conteúdo do e-mail. */
export async function gerarResumoMensalPdf(dados: DadosResumoMensal, enviadoEm: Date | null) {
  const folha = new Folha();
  folha.cabecalho(`Resumo mensal · ${rotuloDoMes(dados.mes)}`, dados.empresa, enviadoEm ? `Enviado por e-mail em ${dia(enviadoEm)}` : undefined);
  folha.secao("Projetos");
  if (dados.projetos.length === 0) folha.vazio("Nenhum projeto ativo.");
  else folha.tabela(
    [{ titulo: "Projeto", largura: 50 }, { titulo: "Situação", largura: 25 }, { titulo: "Tarefas concluídas", largura: 25 }],
    dados.projetos.map((projeto) => [{ texto: projeto.nome }, { texto: STATUS_PROJETO[projeto.status] ?? projeto.status }, { texto: `${projeto.concluidas} de ${projeto.total}` }]),
  );
  folha.secao("Entregas do mês");
  if (dados.entregas.length === 0) folha.vazio("Nenhuma entrega concluída no mês.");
  else folha.tabela(
    [{ titulo: "Data", largura: 14 }, { titulo: "Entrega", largura: 46 }, { titulo: "Projeto", largura: 40 }],
    dados.entregas.map((entrega) => [{ texto: diaCurto(new Date(`${entrega.data}T00:00:00.000Z`)) }, { texto: entrega.tarefa }, { texto: entrega.projeto }]),
  );
  folha.secao("Próximos vencimentos");
  if (dados.vencimentos.length === 0) folha.vazio("Nenhum vencimento nos 30 dias seguintes ao envio.");
  else folha.tabela(
    [{ titulo: "Data", largura: 14 }, { titulo: "Item", largura: 46 }, { titulo: "Projeto", largura: 40 }],
    dados.vencimentos.map((item) => [{ texto: dia(new Date(`${item.data}T00:00:00.000Z`)) }, { texto: item.tarefa ?? "Conclusão prevista do projeto" }, { texto: item.projeto }]),
  );
  folha.rodape(`Resumo enviado pelo Sistema de Gestão Múltiplus. ${AVISO_DOCUMENTOS_OFICIAIS}`);
  return folha.finalizar();
}
