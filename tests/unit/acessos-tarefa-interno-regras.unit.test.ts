import { describe, expect, it } from "vitest";
import { descreverAcessoATarefa, type AcessoATarefa } from "@/lib/acessos-tarefa-interno-regras";

describe("rótulos de quem acessa a tarefa", () => {
  it.each<[AcessoATarefa["perfil"], AcessoATarefa["alcance"], number, string]>([
    ["ADMIN", "ADMINISTRACAO", 0, "Administração"],
    ["ADMIN_INTERNO", "PROJETO", 0, "Colaborador interno · Pelo projeto"],
    ["ADMIN_EXTERNO", "TAREFA", 0, "Colaborador externo · Só esta tarefa"],
    ["ADMIN_INTERNO", "SUBTAREFAS", 1, "Colaborador interno · 1 subtarefa"],
    ["ADMIN_EXTERNO", "SUBTAREFAS", 2, "Colaborador externo · 2 subtarefas"],
    ["CLIENTE", "PORTAL", 0, "Portal do cliente · Visão resumida"],
  ])("formata %s com alcance %s e %i subtarefas", (perfil, alcance, subtarefas, rotulo) => {
    expect(descreverAcessoATarefa({ nome: "Nome", perfil, voce: false, alcance, subtarefas })).toBe(rotulo);
  });
});
