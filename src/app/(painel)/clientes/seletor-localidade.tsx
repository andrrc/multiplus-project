"use client";

import { Suspense, use, useEffect, useState, useTransition } from "react";
import { Campo, inputClass } from "@/ui/campo";
import { listarMunicipiosAction } from "./novo/actions";
import type { Estado, Municipio } from "@/lib/localidades";

type Props = {
  /** Consulta iniciada pela página no servidor; `null` quando o serviço está indisponível. */
  estados: Promise<Estado[] | null>;
  estado: string;
  municipio: string;
  onChangeEstado: (uf: string) => void;
  onChangeMunicipio: (nome: string) => void;
};

/**
 * RF-002c — Estado/Município via API de localidades (IBGE). Se a consulta falhar, cai pra
 * texto livre manual (mesmo espírito do fallback de CNPJ, RF-001) — os campos são opcionais,
 * então indisponibilidade nunca bloqueia o cadastro.
 *
 * A lista de estados vem da página no servidor, como promessa lida aqui com `use`. Antes ela era
 * pedida por server action ao abrir o formulário; como o Next roda as actions da página uma de cada
 * vez, um "Salvar" clicado com o IBGE lento ficava na fila atrás da consulta (até 5 s).
 */
export function SeletorLocalidade(props: Props) {
  return (
    <Suspense fallback={<CamposCarregando />}>
      <CamposLocalidade {...props} />
    </Suspense>
  );
}

function CamposCarregando() {
  return (
    <>
      <Campo label="Estado">
        <select disabled className={inputClass}>
          <option value="">Carregando…</option>
        </select>
      </Campo>
      <Campo label="Município">
        <select disabled className={inputClass}>
          <option value="">Selecione o estado primeiro</option>
        </select>
      </Campo>
    </>
  );
}

function CamposLocalidade({ estados: consultaEstados, estado, municipio, onChangeEstado, onChangeMunicipio }: Props) {
  const estados = use(consultaEstados);
  const estadosIndisponiveis = estados === null;
  const [municipios, setMunicipios] = useState<Municipio[] | null>(null);
  const [municipiosIndisponiveis, setMunicipiosIndisponiveis] = useState(false);
  const [, startCarregarMunicipios] = useTransition();

  useEffect(() => {
    if (!estado || estadosIndisponiveis) return;
    startCarregarMunicipios(async () => {
      setMunicipios(null);
      const resultado = await listarMunicipiosAction(estado);
      if (resultado.disponivel) setMunicipios(resultado.municipios);
      else setMunicipiosIndisponiveis(true);
    });
  }, [estado, estadosIndisponiveis, startCarregarMunicipios]);

  function trocarEstado(valor: string) {
    onChangeEstado(valor);
    onChangeMunicipio("");
  }

  return (
    <>
      <Campo label="Estado">
        {estadosIndisponiveis ? (
          <input
            value={estado}
            onChange={(e) => trocarEstado(e.target.value)}
            placeholder="UF (serviço de localidades indisponível)"
            className={inputClass}
          />
        ) : (
          <select value={estado} onChange={(e) => trocarEstado(e.target.value)} className={inputClass}>
            <option value="">Selecione</option>
            {estados.map((e) => (
              <option key={e.sigla} value={e.sigla}>
                {e.nome}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo label="Município">
        {estadosIndisponiveis || municipiosIndisponiveis ? (
          <input
            value={municipio}
            onChange={(e) => onChangeMunicipio(e.target.value)}
            placeholder="Serviço de localidades indisponível"
            className={inputClass}
          />
        ) : (
          <select
            value={municipio}
            disabled={!estado}
            onChange={(e) => onChangeMunicipio(e.target.value)}
            className={inputClass}
          >
            <option value="">{!estado ? "Selecione o estado primeiro" : municipios ? "Selecione" : "Carregando…"}</option>
            {municipios?.map((m) => (
              <option key={m.nome} value={m.nome}>
                {m.nome}
              </option>
            ))}
          </select>
        )}
      </Campo>
    </>
  );
}
