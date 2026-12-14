/** Detalhe do projeto da administração (protótipo 04-projeto): textos, abas e marcações das tarefas. */
import { describe, expect, it } from "vitest";
import {
  categoriaDePendencia, detalheDasPendencias, pendenciasDoProjetoInterno,
  contagemDasAbas, contagemDeSubtarefas, interpretarAbaDeTarefas, interpretarQuantidadeParcelas, origemDoDocumento, papelDoResponsavel,
  tarefasDaAba, textoDasAtrasadas, textoDasParcelas, textoDoAlertaDeSubtarefas, tipoDoDocumento,
} from "@/lib/projeto-detalhe-regras";

const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

describe("pendências do projeto do interno", () => {
  const prazo = dia("2026-12-10");
  const aberta = { status: "A_INICIAR", ativo: true, prazo, emConferenciaDesde: null, categoria: "suas" as const };

  it("vira o prazo à meia-noite de Brasília e conta a tarefa e a subtarefa separadamente", () => {
    const itens = [{ ...aberta, subtarefas: [{ ...aberta, categoria: "externas" as const }] }];
    expect(pendenciasDoProjetoInterno(itens, new Date("2026-12-11T02:59:59Z")).total).toBe(0);
    expect(pendenciasDoProjetoInterno(itens, new Date("2026-12-11T03:00:00Z"))).toEqual({ total: 2, suas: 1, externas: 1, outras: 0 });
  });

  it("exclui ramos encerrados ou desativados e avalia o prazo e a conferência de cada item aberto", () => {
    const fora = [{ ...aberta, ativo: false }, { ...aberta, status: "CONCLUIDO" }, { ...aberta, status: "CANCELADO" }];
    const itens = [
      ...fora.map(tarefa => ({ ...tarefa, subtarefas: [aberta] })),
      { ...aberta, prazo: null, subtarefas: [...fora, { ...aberta, emConferenciaDesde: prazo }, { ...aberta, prazo: null }] },
      { ...aberta, emConferenciaDesde: prazo, subtarefas: [{ ...aberta, categoria: "outras" as const }] },
    ];
    expect(pendenciasDoProjetoInterno(itens, dia("2026-12-12"))).toEqual({ total: 1, suas: 0, externas: 0, outras: 1 });
  });

  it("prioriza a própria responsabilidade, depois a externa visível, e só descreve categorias positivas", () => {
    const misto = [{ externo: false }, { externo: true }];
    expect(categoriaDePendencia(true, misto)).toBe("suas");
    expect(categoriaDePendencia(false, misto)).toBe("externas");
    expect(categoriaDePendencia(false, [])).toBe("outras");
    expect(detalheDasPendencias({ suas: 2, externas: 1, outras: 0 })).toBe("2 suas e 1 de colaborador externo");
    expect(detalheDasPendencias({ suas: 0, externas: 0, outras: 1 })).toBe("1 outra");
    expect(detalheDasPendencias({ suas: 0, externas: 0, outras: 0 })).toBe("");
  });
});

describe("pendências do resumo", () => {
  it("diz se o atraso é de tarefa, de subtarefa ou dos dois", () => {
    expect(textoDasAtrasadas(0, 0)).toBeNull();
    expect(textoDasAtrasadas(0, 1)).toBe("1 subtarefa atrasada");
    expect(textoDasAtrasadas(2, 0)).toBe("2 tarefas atrasadas");
    expect(textoDasAtrasadas(1, 0)).toBe("1 tarefa atrasada");
    expect(textoDasAtrasadas(1, 1)).toBe("1 tarefa e 1 subtarefa atrasadas");
    expect(textoDasAtrasadas(1, 2)).toBe("1 tarefa e 2 subtarefas atrasadas");
  });
});

describe("abas de tarefas", () => {
  const tarefas = [
    { nome: "aberta", ativo: true, status: "EM_ANDAMENTO", prazo: dia("2026-12-10") },
    { nome: "concluida-antiga", ativo: true, status: "CONCLUIDO", prazo: dia("2026-10-01") },
    { nome: "cancelada-recente", ativo: true, status: "CANCELADO", prazo: dia("2026-11-20") },
    { nome: "desativada", ativo: false, status: "A_INICIAR", prazo: null },
  ];

  it("separa abertas, concluídas (mais recente primeiro) e todas", () => {
    expect(tarefasDaAba(tarefas, "abertas").map((t) => t.nome)).toEqual(["aberta"]);
    expect(tarefasDaAba(tarefas, "concluidas").map((t) => t.nome)).toEqual(["cancelada-recente", "concluida-antiga"]);
    expect(tarefasDaAba(tarefas, "todas").map((t) => t.nome)).toEqual(["aberta", "concluida-antiga", "cancelada-recente", "desativada"]);
    expect(contagemDasAbas(tarefas)).toEqual({ abertas: 1, concluidas: 2, todas: 4 });
  });

  it("valor desconhecido na URL volta para Abertas", () => {
    expect(interpretarAbaDeTarefas("concluidas")).toBe("concluidas");
    expect(interpretarAbaDeTarefas("qualquer")).toBe("abertas");
    expect(interpretarAbaDeTarefas(undefined)).toBe("abertas");
  });
});

describe("linha da tarefa", () => {
  it("papel do responsável", () => {
    expect(papelDoResponsavel({ tipo: "usuario", perfil: "ADMIN_INTERNO" })).toBe("Equipe");
    expect(papelDoResponsavel({ tipo: "usuario", perfil: "ADMIN" })).toBe("Administração");
    expect(papelDoResponsavel({ tipo: "pessoa", temAcesso: true, cargo: "Manutenção" })).toBe("Colaborador externo");
    expect(papelDoResponsavel({ tipo: "pessoa", temAcesso: false, cargo: "Manutenção" })).toBe("Manutenção");
    expect(papelDoResponsavel({ tipo: "pessoa", temAcesso: false, cargo: null })).toBe("Pessoa da empresa");
  });

  it("subtarefas: contagem sem as canceladas e texto do alerta", () => {
    const subtarefas = [
      { ativo: true, status: "CONCLUIDO", prazo: dia("2026-12-01") },
      { ativo: true, status: "A_INICIAR", prazo: dia("2026-12-08") },
      { ativo: true, status: "A_INICIAR", prazo: dia("2026-12-08"), emConferenciaDesde: dia("2026-12-07") },
      { ativo: true, status: "CANCELADO", prazo: dia("2026-12-01") },
      { ativo: false, status: "A_INICIAR", prazo: dia("2026-12-01") },
      { ativo: true, status: "EM_ANDAMENTO", prazo: dia("2026-12-09") },
    ];
    expect(contagemDeSubtarefas(subtarefas)).toEqual({ concluidas: 1, total: 4 });
    expect(textoDoAlertaDeSubtarefas(1)).toBe("1 subtarefa atrasada");
    expect(textoDoAlertaDeSubtarefas(0)).toBeNull();
  });
});

describe("documentos", () => {
  it("pasta do Drive ganha ícone de pasta; Drive e Docs aparecem como Drive", () => {
    expect(tipoDoDocumento("https://drive.google.com/drive/folders/abc")).toBe("pasta");
    expect(tipoDoDocumento("https://drive.google.com/file/d/abc/view")).toBe("arquivo");
    expect(tipoDoDocumento("não é link")).toBe("arquivo");
    expect(origemDoDocumento("https://docs.google.com/document/d/abc")).toBe("Drive");
    expect(origemDoDocumento("https://www.exemplo.com.br/arquivo.pdf")).toBe("exemplo.com.br");
  });
});

describe("parcelas do valor contratado", () => {
  const formatar = (reais: number) => `R$ ${reais.toFixed(2)}`;

  it("aceita vazio como não informado e inteiros de 1 a 120", () => {
    expect(interpretarQuantidadeParcelas("")).toBeNull();
    expect(interpretarQuantidadeParcelas("  ")).toBeNull();
    expect(interpretarQuantidadeParcelas("1")).toBe(1);
    expect(interpretarQuantidadeParcelas("120")).toBe(120);
  });

  it("recusa zero, acima de 120, decimal e texto", () => {
    for (const valor of ["0", "121", "2.5", "3,0", "-2", "doze"]) {
      expect(() => interpretarQuantidadeParcelas(valor), valor).toThrow("Informe as parcelas como um número inteiro de 1 a 120.");
    }
  });

  it("mostra parcelas iguais arredondadas, pagamento único ou nada", () => {
    expect(textoDasParcelas(8_160_000, 12, formatar)).toBe("12 parcelas de R$ 6800.00");
    expect(textoDasParcelas(10_000, 3, formatar)).toBe("3 parcelas de R$ 33.33");
    expect(textoDasParcelas(10_000, 1, formatar)).toBe("Pagamento único");
    expect(textoDasParcelas(10_000, null, formatar)).toBeNull();
  });
});
