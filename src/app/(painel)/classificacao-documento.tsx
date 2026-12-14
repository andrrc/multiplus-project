import { rotulosClassificacao } from "@/lib/classificacao-documento";
import { inputClass } from "@/ui/campo";

export function CampoClassificacaoDocumento() {
  return <label className="grid gap-1 text-[13px]">Classificação
    <select name="classificacao" defaultValue="PENDENTE" className={inputClass}>
      {Object.entries(rotulosClassificacao).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
    </select>
  </label>;
}
