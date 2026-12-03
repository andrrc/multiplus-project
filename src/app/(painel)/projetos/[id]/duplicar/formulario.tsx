"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";

export function FormularioDuplicacao({
  action,
  voltarPara,
  children,
}: {
  action: (estado: string | null, dados: FormData) => Promise<string>;
  voltarPara: string;
  children?: ReactNode;
}) {
  const [erro, enviar, pendente] = useActionState(action, null);

  return (
    <form action={enviar} className="mt-6 space-y-3">
      {children}
      {erro && <p role="alert" className="text-sm text-critico">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        <Link href={voltarPara} className={botaoSecundario}>Cancelar</Link>
        <button type="submit" disabled={pendente} className={botaoPrimario}>
          {pendente ? "Duplicando…" : "Duplicar projeto"}
        </button>
      </div>
    </form>
  );
}
