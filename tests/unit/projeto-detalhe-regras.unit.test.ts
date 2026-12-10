/** Detalhe do projeto da administração (protótipo 04-projeto): textos, abas e marcações das tarefas. */
import { describe, expect, it } from "vitest";
import {
  contagemDasAbas, contagemDeSubtarefas, interpretarAbaDeTarefas, origemDoDocumento, papelDoResponsavel,
  tarefasDaAba, textoDasAtrasadas, textoDoAlertaDeSubtarefas, tipoDoDocumento,
} from "@/lib/projeto-detalhe-regras";

const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);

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
