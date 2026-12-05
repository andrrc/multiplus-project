"use client";
/**
 * Fase 5.4 — partes interativas da página de relatórios. A montagem funciona sem JavaScript (formulário GET
 * com "Atualizar prévia"); com ele, a prévia muda assim que o cliente troca o período, a unidade ou uma seção.
 */
import type { ReactNode } from "react";
import { botaoSecundario } from "@/ui/botoes";

export function FormularioMontagem({ children, className, acao }: { children: ReactNode; className?: string; acao: string }) {
  return (
    <form
      action={acao}
      aria-label="Montar relatório"
      className={className}
      onChange={(evento) => evento.currentTarget.requestSubmit()}
    >
      {children}
    </form>
  );
}

export function BotaoImprimir() {
  return (
    <button type="button" onClick={() => window.print()} className={`${botaoSecundario} max-sm:w-full`}>
      Imprimir
    </button>
  );
}
