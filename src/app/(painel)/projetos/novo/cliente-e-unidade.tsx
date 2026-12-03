"use client";

import { useState } from "react";
import { Campo, inputClass } from "@/ui/campo";
import { SeletorUnidade, type OpcaoUnidade } from "../seletor-unidade";

export function ClienteEUnidade({
  clientes,
  clienteInicial,
}: {
  clientes: { id: string; razaoSocial: string; tipo: string; unidades: OpcaoUnidade[] }[];
  clienteInicial?: string;
}) {
  const [clienteId, setClienteId] = useState(clientes.some(({ id }) => id === clienteInicial) ? clienteInicial : "");
  const cliente = clientes.find(({ id }) => id === clienteId);

  return (
    <>
      <Campo label="Cliente" obrigatorio>
        <select name="clienteId" required value={clienteId} onChange={(evento) => setClienteId(evento.target.value)} className={inputClass}>
          <option value="">Selecione o cliente</option>
          {clientes.map(({ id, razaoSocial }) => <option key={id} value={id}>{razaoSocial}</option>)}
        </select>
      </Campo>
      {cliente?.tipo === "PESSOA_JURIDICA" && (
        <SeletorUnidade
          key={cliente.id}
          clienteId={cliente.id}
          unidades={cliente.unidades}
          unidadeId={cliente.unidades.length === 1 ? cliente.unidades[0].id : undefined}
        />
      )}
    </>
  );
}
