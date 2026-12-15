import { describe, expect, it } from "vitest";
import { mapearEsperasDoInterno } from "@/lib/aguardando-outras-pessoas";
import { selecionarMinhas as selecionar, type ParametrosMinhas, type SubtarefaMinha } from "@/lib/minhas-tarefas-selecao";
import { papelNaEquipe } from "@/lib/itens-da-equipe";

const projeto = { id: "p1", nome: "Projeto", numeroLocal: 1, cliente: { id: "c1", razaoSocial: "Cliente", numeroIdentificacao: 1 } };
let numero = 0;
/** Subtarefa mínima para a seleção: só os campos que `selecionarMinhas` lê. */
const subtarefa = (titulo: string, prazo: string | null, extra: { status?: string; pedidoPendente?: boolean } = {}) => ({
  id: titulo, titulo, numeroLocal: ++numero, prazo: prazo ? new Date(prazo) : null, status: extra.status ?? "PENDENTE",
  emConferenciaDesde: null, pedidoPendente: extra.pedidoPendente ?? false,
  tarefa: { id: "t1", nome: "Tarefa", numeroLocal: 1, projeto },
}) as unknown as SubtarefaMinha;

const semFiltros: ParametrosMinhas = { busca: "", clienteId: "", projetoId: "", tipo: "todos", situacao: "todos", soAguardando: false };
const titulos = (lista: ReturnType<typeof selecionar>["visiveis"]) => lista.map(({ item }) => (item.tipo === "subtarefa" ? item.subtarefa.titulo : item.tarefa.nome));

describe("lista Minhas de Minhas tarefas", () => {
  const itens = [
    subtarefa("concluida", "2030-01-01T00:00:00Z", { status: "CONCLUIDO" }),
    subtarefa("aguardando", "2030-01-02T00:00:00Z", { pedidoPendente: true }),
    subtarefa("depois", "2030-01-05T00:00:00Z"),
    subtarefa("antes", "2030-01-03T00:00:00Z"),
  ];
  const esperas = mapearEsperasDoInterno([{
    id: "t1", ativo: true, status: "EM_ANDAMENTO", solicitacoesConclusao: [],
    subtarefas: [{ id: "aguardando", ativo: true, status: "A_INICIAR", minha: true, atribuidoAId: null, atribuidoAUsuarioId: "eu", solicitacoesConclusao: [{ id: "pedido" }] }],
  }], new Set());
  const selecionarMinhas = (...args: [Parameters<typeof selecionar>[0], SubtarefaMinha[], ParametrosMinhas, number]) => selecionar(...args, esperas);

  it("esconde concluídas e canceladas, a menos que o filtro as mostre", () => {
    expect(titulos(selecionarMinhas([], itens, semFiltros, 3).visiveis)).not.toContain("concluida");
    expect(titulos(selecionarMinhas([], itens, { ...semFiltros, mostrarConcluidas: true }, 3).visiveis)).toContain("concluida");
  });

  it("põe os que aguardam confirmação depois dos abertos e os fechados no fim, por prazo dentro de cada grupo", () => {
    expect(titulos(selecionarMinhas([], itens, { ...semFiltros, mostrarConcluidas: true }, 3).visiveis)).toEqual(["antes", "depois", "aguardando", "concluida"]);
  });

  it("a contagem de \"Todos\" acompanha o que está escondido", () => {
    expect(selecionarMinhas([], itens, semFiltros, 3).contagens.todos).toBe(3);
    expect(selecionarMinhas([], itens, { ...semFiltros, mostrarConcluidas: true }, 3).contagens.todos).toBe(4);
  });

  it("combina a espera da subtarefa com o tipo e o prazo selecionados", () => {
    const filtro = { ...semFiltros, soAguardando: true, tipo: "subtarefas" } as const;
    const resultado = selecionarMinhas([], itens, filtro, 3);
    expect(titulos(resultado.visiveis)).toEqual(["aguardando"]);
    expect(resultado.totalAguardando).toBe(1);
    expect(selecionarMinhas([], itens, { ...filtro, tipo: "tarefas" }, 3).totalAguardando).toBe(0);
    expect(selecionarMinhas([], itens, { ...filtro, situacao: "sem" }, 3).totalAguardando).toBe(0);
  });
});

describe("papel do responsável na aba da equipe", () => {
  it("diz quem é cada responsável sem expor mais nada", () => {
    expect(papelNaEquipe({ valor: "usuario:eu", nome: "André", externo: false, voce: true })).toBe("Colaborador interno");
    expect(papelNaEquipe({ valor: "usuario:x", nome: "Carlos", externo: true, voce: false })).toBe("Colaborador externo");
    expect(papelNaEquipe({ valor: "pessoa:p1", nome: "Prestador", externo: false, voce: false })).toBe("Sem acesso ao sistema");
    expect(papelNaEquipe({ valor: "usuario:i", nome: "Colega", externo: false, voce: false })).toBe("Equipe Múltiplus");
  });
});
