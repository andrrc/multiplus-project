import { describe, expect, it } from "vitest";
import { proximoPrazoDoCliente } from "@/lib/pendencias-clientes-regras";
import { descreverAcessoDaPessoa } from "@/lib/pessoas-cliente-interno";

const agora = new Date("2026-12-16T02:59:00Z");
const tarefa = (prazo: string | null, emConferencia = false) => ({
  prazo: prazo ? new Date(prazo) : null,
  emConferenciaDesde: emConferencia ? agora : null,
  ativo: true,
  status: "A_INICIAR",
});

describe("próximo prazo do cliente", () => {
  it("aceita hoje em Brasília e ignora os prazos vencidos ou em conferência", () => {
    const hoje = tarefa("2026-12-15");
    const amanha = tarefa("2026-12-16");
    const ontem = tarefa("2026-12-14");
    expect(proximoPrazoDoCliente([amanha, ontem, tarefa("2026-12-15", true), hoje], agora).tarefa).toBe(hoje);
    expect(proximoPrazoDoCliente([hoje, amanha], new Date("2026-12-16T03:00:00Z")).tarefa).toBe(amanha);
  });

  it("distingue prazos vencidos, itens em conferência, tarefas sem prazo e lista vazia", () => {
    expect(proximoPrazoDoCliente([tarefa("2026-12-14")], agora).descricao).toBe("Sem prazo a vencer");
    expect(proximoPrazoDoCliente([tarefa("2026-12-16", true)], agora).descricao).toBe("Aguardando conferência");
    expect(proximoPrazoDoCliente([tarefa(null)], agora).descricao).toBe("Há tarefas abertas sem prazo");
    expect(proximoPrazoDoCliente([], agora).descricao).toBe("Nenhuma tarefa em aberto");
  });
});

it("descreve a situação da conta e as contagens por tipo de item", () => {
  const pessoa = { nome: "Eva", cargo: null, tarefas: 0, subtarefas: 0 };
  expect(descreverAcessoDaPessoa({ ...pessoa, acesso: "PORTAL" })).toBe("Portal do cliente");
  expect(descreverAcessoDaPessoa({ ...pessoa, acesso: "PENDENTE", tarefas: 1, subtarefas: 2 }))
    .toBe("Convite pendente · 1 tarefa · 2 subtarefas");
});
