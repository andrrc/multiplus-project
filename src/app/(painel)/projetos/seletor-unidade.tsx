import Link from "next/link";
import { Campo, inputClass } from "@/ui/campo";

export type OpcaoUnidade = { id: string; nome: string };

export function SeletorUnidade({
  clienteId,
  unidades,
  unidadeId,
  unidadeDesativada,
  permiteSemUnidade = false,
}: {
  clienteId: string;
  unidades: OpcaoUnidade[];
  unidadeId?: string | null;
  unidadeDesativada?: OpcaoUnidade;
  permiteSemUnidade?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Campo label="Unidade" obrigatorio={!permiteSemUnidade}>
        <select name="unidadeId" required={!permiteSemUnidade} defaultValue={unidadeId ?? ""} className={inputClass}>
          <option value="">{permiteSemUnidade ? "Sem unidade vinculada" : "Selecione a unidade"}</option>
          {unidadeDesativada && <option value={unidadeDesativada.id}>{unidadeDesativada.nome} (desativada)</option>}
          {unidades.map((unidade) => <option key={unidade.id} value={unidade.id}>{unidade.nome}</option>)}
        </select>
      </Campo>
      {unidades.length === 0 && (
        <p className="text-sm text-cinza">
          Nenhuma unidade ativa. <Link href={`/clientes/${clienteId}#unidades`} className="text-azul-esc underline">Ver unidades do cliente</Link>
        </p>
      )}
    </div>
  );
}
