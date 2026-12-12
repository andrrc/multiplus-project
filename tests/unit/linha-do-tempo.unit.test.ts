import { describe, expect, it } from "vitest";
import {
  eventoDoDocumento, eventoDoHistorico, eventosDaConclusao, eventosDoPedidoDePrazo, filtroDaLinha, juntarLinhaDoTempo, limiteDaLinha,
  LIMITE_INICIAL_DA_LINHA, LIMITE_MAXIMO_DA_LINHA, type EventoDaLinha, type PedidoPrazoParaLinha, type SolicitacaoParaLinha,
} from "@/lib/linha-do-tempo";

const hora = (texto: string) => new Date(`2030-05-10T${texto}:00.000Z`);
const comentario = (id: string, quando: string) => ({ id, criadoEm: hora(quando) });
const evento = (id: string, quando: string): EventoDaLinha => ({
  id, rotulo: "Status", contexto: null, antes: null, depois: null, detalhe: null, motivo: null, autorNome: "Ana", criadoEm: hora(quando),
});

describe("linha do tempo: junção, filtro e corte", () => {
  const comentarios = [comentario("c1", "10:00"), comentario("c2", "12:00")];
  const eventos = [evento("e1", "11:00"), evento("e2", "13:00")];

  it("junta comentários e eventos do mais novo para o mais antigo", () => {
    const { itens, total, temMais } = juntarLinhaDoTempo(comentarios, eventos);
    expect(itens.map((item) => item.id)).toEqual(["e2", "c2", "e1", "c1"]);
    expect(itens.map((item) => item.tipo)).toEqual(["EVENTO", "COMENTARIO", "EVENTO", "COMENTARIO"]);
    expect(total).toBe(4);
    expect(temMais).toBe(false);
  });

  it("o filtro mostra só comentários ou só histórico, e conta só o que passa", () => {
    expect(juntarLinhaDoTempo(comentarios, eventos, { filtro: "comentarios" })).toMatchObject({ total: 2 });
    expect(juntarLinhaDoTempo(comentarios, eventos, { filtro: "comentarios" }).itens.every((item) => item.tipo === "COMENTARIO")).toBe(true);
    expect(juntarLinhaDoTempo(comentarios, eventos, { filtro: "historico" }).itens.map((item) => item.id)).toEqual(["e2", "e1"]);
  });

  it("corta no limite e diz que há mais", () => {
    const resultado = juntarLinhaDoTempo(comentarios, eventos, { limite: 3 });
    expect(resultado.itens.map((item) => item.id)).toEqual(["e2", "c2", "e1"]);
    expect(resultado).toMatchObject({ total: 4, temMais: true });
  });

  it("no empate de horário, o id maior vem primeiro, de forma estável", () => {
    const { itens } = juntarLinhaDoTempo([comentario("a", "10:00")], [evento("b", "10:00"), evento("c", "10:00")]);
    expect(itens.map((item) => item.id)).toEqual(["c", "b", "a"]);
  });

  it("com só os comentários mais novos lidos, usa o total informado para contar e dizer que há mais", () => {
    const resultado = juntarLinhaDoTempo([comentario("c2", "12:00")], eventos, { limite: 3, totalDeComentarios: 5 });
    expect(resultado.itens.map((item) => item.id)).toEqual(["e2", "c2", "e1"]);
    expect(resultado).toMatchObject({ total: 7, temMais: true });
    expect(juntarLinhaDoTempo([comentario("c2", "12:00")], eventos, { filtro: "comentarios", limite: 3, totalDeComentarios: 5 })).toMatchObject({ total: 5, temMais: true });
    expect(juntarLinhaDoTempo([comentario("c2", "12:00")], eventos, { filtro: "historico", limite: 3, totalDeComentarios: 5 })).toMatchObject({ total: 2, temMais: false });
  });

  it("sem nada, devolve lista vazia", () => {
    expect(juntarLinhaDoTempo([], [])).toEqual({ itens: [], total: 0, temMais: false });
  });
});

describe("linha do tempo: parâmetros da URL", () => {
  it("o filtro desconhecido vira tudo", () => {
    expect(filtroDaLinha("historico")).toBe("historico");
    expect(filtroDaLinha("comentarios")).toBe("comentarios");
    expect(filtroDaLinha("qualquer")).toBe("tudo");
    expect(filtroDaLinha(undefined)).toBe("tudo");
  });

  it("o limite fica entre o inicial e o máximo", () => {
    expect(limiteDaLinha(undefined)).toBe(LIMITE_INICIAL_DA_LINHA);
    expect(limiteDaLinha("abc")).toBe(LIMITE_INICIAL_DA_LINHA);
    expect(limiteDaLinha("-5")).toBe(LIMITE_INICIAL_DA_LINHA);
    expect(limiteDaLinha("1.5")).toBe(LIMITE_INICIAL_DA_LINHA);
    expect(limiteDaLinha("60")).toBe(60);
    expect(limiteDaLinha("99999")).toBe(LIMITE_MAXIMO_DA_LINHA);
  });
});

describe("linha do tempo: texto de cada evento", () => {
  it("o histórico traz o rótulo, o antes e o depois, e o contexto da subtarefa", () => {
    const dado = eventoDoHistorico({ id: "h1", evento: "PRAZO", autorNome: "Ana", antes: "10/05/2030", depois: "20/05/2030", motivo: null, criadoEm: hora("09:00"), subtarefaTitulo: "Fotografar" });
    expect(dado).toMatchObject({ rotulo: "Prazo", contexto: "subtarefa Fotografar", antes: "10/05/2030", depois: "20/05/2030", autorNome: "Ana" });
    expect(eventoDoHistorico({ id: "h2", evento: "DESATIVADO", autorNome: "Sistema", antes: null, depois: null, motivo: null, criadoEm: hora("09:00"), subtarefaTitulo: null }).rotulo).toBe("Desativado");
    expect(eventoDoHistorico({ id: "h3", evento: "NOVO", autorNome: "x", antes: null, depois: null, motivo: null, criadoEm: hora("09:00"), subtarefaTitulo: null }).rotulo).toBe("NOVO");
  });

  const solicitacao = (extra: Partial<SolicitacaoParaLinha> = {}): SolicitacaoParaLinha => ({
    id: "s1", status: "PENDENTE", solicitadoPorNome: "Beto", solicitadoEm: hora("08:00"), decididoPorNome: null, decididoEm: null, comentarioDecisao: null, quantidadeArquivos: 0, ...extra,
  });

  it("pedido de conclusão pendente gera só o pedido, com a quantidade de comprovantes", () => {
    const eventos = eventosDaConclusao(solicitacao({ quantidadeArquivos: 3 }));
    expect(eventos.map((e) => e.rotulo)).toEqual(["Conclusão pedida"]);
    expect(eventos[0]).toMatchObject({ detalhe: "3 comprovantes enviados", autorNome: "Beto" });
    expect(eventosDaConclusao(solicitacao({ quantidadeArquivos: 1 }))[0].detalhe).toBe("1 comprovante enviado");
    expect(eventosDaConclusao(solicitacao())[0].detalhe).toBeNull();
  });

  it("a decisão vira um segundo evento, e só a recusa leva o motivo", () => {
    const aprovada = eventosDaConclusao(solicitacao({ status: "APROVADA", decididoPorNome: "Talita", decididoEm: hora("10:00"), comentarioDecisao: "ok" }));
    expect(aprovada.map((e) => e.rotulo)).toEqual(["Conclusão pedida", "Conclusão confirmada"]);
    expect(aprovada[1]).toMatchObject({ autorNome: "Talita", motivo: null });
    const recusada = eventosDaConclusao(solicitacao({ status: "REJEITADA", decididoPorNome: "Talita", decididoEm: hora("10:00"), comentarioDecisao: "Falta a foto" }));
    expect(recusada[1]).toMatchObject({ rotulo: "Conclusão recusada", motivo: "Falta a foto" });
    const retirada = eventosDaConclusao(solicitacao({ status: "CANCELADA", decididoPorNome: "Beto", decididoEm: hora("09:00") }));
    expect(retirada.map((e) => e.rotulo)).toEqual(["Conclusão pedida", "Pedido de conclusão retirado"]);
  });

  it("no projeto só entram as decisões confirmadas e recusadas, com a tarefa como contexto", () => {
    const decididas = eventosDaConclusao(solicitacao({ status: "APROVADA", decididoPorNome: "Talita", decididoEm: hora("10:00") }), "tarefa Vistoria", true);
    expect(decididas.map((e) => e.rotulo)).toEqual(["Conclusão confirmada"]);
    expect(decididas[0].contexto).toBe("tarefa Vistoria");
    expect(eventosDaConclusao(solicitacao({ status: "CANCELADA", decididoPorNome: "Beto", decididoEm: hora("09:00") }), null, true)).toEqual([]);
    expect(eventosDaConclusao(solicitacao(), null, true)).toEqual([]);
  });

  const pedido = (extra: Partial<PedidoPrazoParaLinha> = {}): PedidoPrazoParaLinha => ({
    id: "p1", tipo: "PRAZO", status: "PENDENTE", solicitadoPorNome: "Beto", solicitadoEm: hora("08:00"), prazoAtual: new Date("2030-05-10T00:00:00.000Z"),
    prazoNovo: new Date("2030-05-20T00:00:00.000Z"), motivo: "Aguardando o cliente", decididoPorNome: null, decididoEm: null, respostaDecisao: null, ...extra,
  });

  it("pedido de prazo mostra o prazo atual e o novo, e o motivo do pedido", () => {
    const [pedido1] = eventosDoPedidoDePrazo(pedido());
    expect(pedido1).toMatchObject({ rotulo: "Novo prazo pedido", antes: "10/05/2030", depois: "20/05/2030", motivo: "Aguardando o cliente", autorNome: "Beto" });
  });

  it("a decisão do pedido de prazo traz a resposta só na recusa", () => {
    const aprovado = eventosDoPedidoDePrazo(pedido({ status: "APROVADO", decididoPorNome: "Talita", decididoEm: hora("11:00"), respostaDecisao: "Pode" }));
    expect(aprovado.map((e) => e.rotulo)).toEqual(["Novo prazo pedido", "Novo prazo aprovado"]);
    expect(aprovado[1].motivo).toBeNull();
    const recusado = eventosDoPedidoDePrazo(pedido({ status: "RECUSADO", decididoPorNome: "Talita", decididoEm: hora("11:00"), respostaDecisao: "Já foi dado prazo" }));
    expect(recusado[1]).toMatchObject({ rotulo: "Novo prazo recusado", motivo: "Já foi dado prazo" });
  });

  it("impedimento tem rótulos próprios e não mostra prazo", () => {
    const eventos = eventosDoPedidoDePrazo(pedido({ tipo: "IMPEDIMENTO", status: "APROVADO", decididoPorNome: "Talita", decididoEm: hora("11:00") }));
    expect(eventos.map((e) => e.rotulo)).toEqual(["Impedimento informado", "Impedimento aceito"]);
    expect(eventos[0]).toMatchObject({ antes: null, depois: null });
    expect(eventosDoPedidoDePrazo(pedido({ tipo: "IMPEDIMENTO", status: "CANCELADO", decididoPorNome: "Beto", decididoEm: hora("09:00") })).map((e) => e.rotulo)).toEqual(["Impedimento informado", "Impedimento retirado"]);
  });

  it("documento adicionado mostra o nome e não inventa autor", () => {
    expect(eventoDoDocumento({ id: "d1", nome: "Licença.pdf", criadoEm: hora("07:00") })).toMatchObject({ rotulo: "Documento adicionado", detalhe: "Licença.pdf", autorNome: null });
  });
});
