/**
 * Painel do colaborador interno: lista "Fazer agora", filtros, faixa da semana e contagens.
 */
import { describe, expect, it } from "vitest";
import {
  contarEsperasPorProjeto, contarFiltros, corDoPrazo, interpretarDiaDaSemana, interpretarFiltroFazerAgora, itensFazerAgora as montarFazerAgora,
  itensAguardando as montarAguardando, noFiltro, rotulosFiltros, semanaDoPainel,
} from "@/lib/painel-interno";
import { mapearEsperasDoInterno } from "@/lib/aguardando-outras-pessoas";
import type { SubtarefaMinha, TarefaMinha } from "@/lib/minhas-tarefas-selecao";

// Sexta-feira, 11/12/2026, meio-dia em Brasília.
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const projeto = { id: "p1", nome: "Licença de operação", numeroLocal: 1, cliente: { id: "c1", razaoSocial: "Fazenda Boa Vista", numeroIdentificacao: 1 } };

const tarefa = (sobre: Partial<Record<string, unknown>> = {}) => ({
  id: "t1", nome: "Protocolar pedido", prazo: dia("2026-12-12"), status: "EM_ANDAMENTO", ativo: true, meu: true,
  solicitacoesConclusao: [], comprovanteExigido: false, emConferenciaDesde: null, projeto, subtarefas: [],
  ...sobre,
}) as unknown as TarefaMinha;

const subtarefa = (sobre: Partial<Record<string, unknown>> = {}) => ({
  id: "s1", titulo: "Coletar assinatura", prazo: dia("2026-12-10"), status: "A_INICIAR", ativo: true, comprovanteExigido: false,
  pedidoPendente: false, emConferenciaDesde: null, tarefa: { id: "t9", nome: "Tarefa de origem", projeto: { ...projeto, id: "p2" } },
  ...sobre,
}) as unknown as SubtarefaMinha;

const itensFazerAgora = (tarefas: TarefaMinha[], subtarefas: SubtarefaMinha[], agora: Date) =>
  montarFazerAgora(tarefas, subtarefas, mapearEsperasDoInterno(tarefas, new Set()), agora);
const itensAguardando = (tarefas: TarefaMinha[], responsaveis: Parameters<typeof montarAguardando>[1], pedidos: ReadonlySet<string>) =>
  montarAguardando(tarefas, responsaveis, mapearEsperasDoInterno(tarefas, pedidos));

describe("itensFazerAgora", () => {
  it("junta tarefas e subtarefas dele em ordem de prazo, sem prazo no fim", () => {
    const itens = itensFazerAgora(
      [tarefa(), tarefa({ id: "t2", nome: "Sem prazo", prazo: null })],
      [subtarefa()],
      AGORA,
    );
    expect(itens.map((i) => i.chave)).toEqual(["subtarefa:s1", "tarefa:t1", "tarefa:t2"]);
    expect(itens.map((i) => i.dias)).toEqual([-1, 1, null]);
  });

  it("monta o endereço e o contexto de cada tipo", () => {
    const [sub, tar] = itensFazerAgora([tarefa()], [subtarefa()], AGORA);
    expect(tar).toMatchObject({ tipo: "Tarefa", href: "/minhas-tarefas/t1", contexto: "Fazenda Boa Vista · Licença de operação", projetoId: "p1", acao: "concluir" });
    expect(sub).toMatchObject({ tipo: "Subtarefa", tarefaId: "t9", href: "/minhas-tarefas/t9?subtarefa=s1#subtarefa-s1", projetoId: "p2" });
  });

  it("deixa de fora o que aguarda outras pessoas, o que já tem pedido pendente e o que não é dele", () => {
    const itens = itensFazerAgora(
      [
        tarefa({ id: "aguarda", status: "AGUARDANDO_DOCUMENTO_CLIENTE" }),
        tarefa({ id: "pedido", solicitacoesConclusao: [{ id: "x" }] }),
        tarefa({ id: "alheia", meu: false }),
        tarefa({ id: "feita", status: "CONCLUIDO" }),
      ],
      [subtarefa({ id: "sp", pedidoPendente: true }), subtarefa({ id: "sc", status: "CONCLUIDO" })],
      AGORA,
    );
    expect(itens).toEqual([]);
  });

  it("leva ao envio do comprovante quando o item exige", () => {
    const [item] = itensFazerAgora([tarefa({ comprovanteExigido: true })], [], AGORA);
    expect(item.acao).toBe("comprovante");
  });
});

describe("filtros de Fazer agora", () => {
  const itens = [-3, -1, 0, 1, 2, 5, 6, null].map((dias) => ({ dias }));

  it("separa atrasados, hoje e amanhã e os próximos N dias", () => {
    expect(contarFiltros(itens, 5)).toEqual({ todos: 8, atrasados: 2, "hoje-amanha": 2, proximos: 4 });
    expect(noFiltro({ dias: null }, "todos", 5)).toBe(true);
    expect(noFiltro({ dias: null }, "proximos", 5)).toBe(false);
    expect(noFiltro({ dias: 6 }, "proximos", 5)).toBe(false);
  });

  it("aceita só filtros conhecidos na URL", () => {
    expect(interpretarFiltroFazerAgora("atrasados")).toBe("atrasados");
    expect(interpretarFiltroFazerAgora("hoje-amanha")).toBe("hoje-amanha");
    expect(interpretarFiltroFazerAgora("qualquer")).toBe("todos");
    expect(interpretarFiltroFazerAgora(["atrasados"])).toBe("todos");
    expect(interpretarFiltroFazerAgora(undefined)).toBe("todos");
  });

  it("nomeia o filtro dos próximos pelo amarelo do semáforo", () => {
    expect(rotulosFiltros(5).proximos).toBe("Próximos 5 dias");
    expect(rotulosFiltros(1).proximos).toBe("Até amanhã");
    expect(rotulosFiltros(0).proximos).toBe("Hoje");
  });
});

describe("corDoPrazo", () => {
  it("segue a régua do selo de prazo", () => {
    expect(corDoPrazo(-1, 5)).toBe("atrasado");
    expect(corDoPrazo(0, 5)).toBe("proximo");
    expect(corDoPrazo(5, 5)).toBe("proximo");
    expect(corDoPrazo(6, 5)).toBe("prazo");
    expect(corDoPrazo(null, 5)).toBe("sem");
  });
});

describe("faixa da semana", () => {
  it("mostra 7 dias a partir de hoje, em Brasília, com uma entrega por item do dia", () => {
    const semana = semanaDoPainel([{ dias: 0 }, { dias: 0 }, { dias: 6 }, { dias: -2 }, { dias: null }], 5, AGORA);
    expect(semana).toHaveLength(7);
    expect(semana[0]).toMatchObject({ rotulo: "Hoje", iso: "2026-12-11", numero: 11, entregas: ["proximo", "proximo"] });
    expect(semana[1]).toMatchObject({ rotulo: "sáb", iso: "2026-12-12", entregas: [] });
    expect(semana[6]).toMatchObject({ iso: "2026-12-17", entregas: ["prazo"] });
  });

  it("usa o dia de Brasília mesmo depois das 21h", () => {
    const noite = new Date("2026-12-12T01:30:00.000Z"); // 22h30 de 11/12 em Brasília
    expect(semanaDoPainel([], 5, noite)[0].iso).toBe("2026-12-11");
  });

  it("aceita na URL só um dia da faixa", () => {
    expect(interpretarDiaDaSemana("2026-12-11", AGORA)).toBe(0);
    expect(interpretarDiaDaSemana("2026-12-17", AGORA)).toBe(6);
    expect(interpretarDiaDaSemana("2026-12-18", AGORA)).toBeNull();
    expect(interpretarDiaDaSemana("2026-12-10", AGORA)).toBeNull();
    expect(interpretarDiaDaSemana("11/12/2026", AGORA)).toBeNull();
    expect(interpretarDiaDaSemana(undefined, AGORA)).toBeNull();
  });
});

describe("itensAguardando", () => {
  const pendente = (id: string, iso: string) => [{ id, status: "PENDENTE", solicitadoEm: new Date(iso) }];
  const sub = (sobre: Record<string, unknown>) => ({
    id: "s1", titulo: "Coleta", prazo: dia("2026-12-14"), status: "EM_ANDAMENTO", ativo: true, atribuidoAId: null,
    atribuidoAUsuarioId: "colega", minha: false, solicitacoesConclusao: [], ...sobre,
  });

  it("mostra a subtarefa com outra pessoa, com o nome e Cobrar quando ela tem conta", () => {
    const itens = itensAguardando(
      [tarefa({ subtarefas: [sub({}), sub({ id: "s2", titulo: "Sem conta", atribuidoAUsuarioId: null, atribuidoAId: "pessoa" })] })],
      new Map([["s1", { nome: "Carlos", externo: true }]]),
      new Set(),
    );
    expect(itens).toHaveLength(2);
    expect(itens[0]).toMatchObject({ chave: "subtarefa:s1", quem: "Carlos", papel: "Colaborador externo", cobrar: { tarefaId: "t1", itemId: "s1" } });
    expect(itens[0].href).toBe("/minhas-tarefas/t1?subtarefa=s1#subtarefa-s1");
    expect(itens[1]).toMatchObject({ chave: "subtarefa:s2", quem: "Outra pessoa", cobrar: null });
  });

  it("põe o pedido de conclusão com a administração, sem Cobrar, depois dos itens com prazo", () => {
    const itens = itensAguardando(
      [
        tarefa({ id: "tp", emConferenciaDesde: AGORA, solicitacoesConclusao: pendente("p1", "2026-12-10T13:00:00Z") }),
        tarefa({ id: "ts", subtarefas: [sub({})] }),
      ],
      new Map([["s1", { nome: "Ana", externo: false }]]),
      new Set(),
    );
    expect(itens.map((i) => i.chave)).toEqual(["subtarefa:s1", "tarefa:tp"]);
    expect(itens[0].papel).toBe("Equipe Múltiplus");
    expect(itens[1]).toMatchObject({ quem: "Administração", papel: "Confirmação da conclusão", cobrar: null });
  });

  it("deixa de fora o que ele mesmo confere, a subtarefa dele, a fechada e a tarefa que não aguarda ninguém", () => {
    const itens = itensAguardando(
      [
        tarefa({ subtarefas: [
          sub({ id: "conf", solicitacoesConclusao: pendente("p9", "2026-12-10T13:00:00Z") }),
          sub({ id: "minha", minha: true, atribuidoAUsuarioId: "eu" }),
          sub({ id: "feita", status: "CONCLUIDO" }),
        ] }),
        tarefa({ id: "fechada", status: "CONCLUIDO", subtarefas: [sub({ id: "x" })] }),
      ],
      new Map(),
      new Set(["p9"]),
    );
    expect(itens).toEqual([]);
  });

  it("conta uma vez por item e projeto, prioriza confirmação e preserva a subtarefa própria executável", () => {
    const cliente = tarefa({ id: "cliente", status: "AGUARDANDO_DOCUMENTO_CLIENTE" });
    const orgao = tarefa({ id: "orgao", status: "SOB_ANALISE_ORGAO_AMBIENTAL", subtarefas: [sub({ id: "s2" })] });
    const pedido = tarefa({ id: "pedido", status: "SOB_ANALISE_ORGAO_AMBIENTAL", solicitacoesConclusao: pendente("p1", "2026-12-10T13:00:00Z"), projeto: { ...projeto, id: "p2" } });
    const tarefas = [cliente, orgao, orgao, pedido];
    const itens = itensAguardando(tarefas, new Map(), new Set());
    expect(contarEsperasPorProjeto(itens)).toEqual(new Map([["p1", 3], ["p2", 1]]));
    expect(itens).toContainEqual(expect.objectContaining({ chave: "tarefa:cliente", quem: "Fazenda Boa Vista" }));
    expect(itens).toContainEqual(expect.objectContaining({ chave: "tarefa:orgao", quem: "Órgão ambiental" }));
    expect(itens).toContainEqual(expect.objectContaining({ chave: "tarefa:pedido", quem: "Administração", prazo: pedido.prazo }));
    expect(itensFazerAgora(tarefas, [subtarefa({ tarefa: { id: "orgao", nome: orgao.nome, projeto } })], AGORA).map((item) => item.chave)).toEqual(["subtarefa:s1"]);
  });
});
