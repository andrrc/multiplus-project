/**
 * Página da rota `src/app/(painel)/projetos/[id]/editar/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarProjetoParaFormulario } from "@/lib/projetos-tarefas";
import { atualizarProjetoERedirecionarAction } from "../../actions";
import { Campo, SecaoNumerada, inputClass } from "@/ui/campo";
import { CampoValorMonetario } from "@/ui/campo-valor-monetario";
import { SeletorUnidade } from "../../seletor-unidade";

const iso = (v: Date | null) => v ? v.toISOString().slice(0, 10) : "";
const partesProposta = (valor: string | null) => {
  const [numero = "", ano = ""] = valor?.split("/") ?? [];
  return { numero, ano };
};
export default async function EditarProjetoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/projetos"); const { id } = await params; const p = await buscarProjetoParaFormulario(ctx, id, true); if (!p) notFound();
  const proposta = partesProposta(p.numeroProposta);
  return <div className="w-full max-w-[820px]"><h1 className="text-[28px]">Editar projeto</h1><p className="mt-1.5 text-[15px] text-cinza">{p.cliente.razaoSocial}</p><form action={atualizarProjetoERedirecionarAction.bind(null, id)} className="mt-8 space-y-8"><SecaoNumerada numero="01" titulo="Identificação e contrato"><Campo label="Nome do projeto" obrigatorio><input name="nome" required defaultValue={p.nome} className={inputClass} /></Campo>
    {p.cliente.tipo === "PESSOA_JURIDICA" && (
      <div className="mt-4 max-w-md">
        <SeletorUnidade clienteId={p.clienteId} unidades={p.cliente.unidades} unidadeId={p.unidadeId}
          unidadeDesativada={p.unidade && !p.unidade.ativo ? p.unidade : undefined} permiteSemUnidade={!p.unidadeId} />
      </div>
    )}
    <div className="mt-4 max-w-md"><p className="mb-1.5 font-[family-name:var(--font-interface)] text-[13px] font-medium text-tinta">Proposta comercial</p><div className="flex items-center gap-2"><input name="propostaNumero" inputMode="numeric" pattern="[0-9]+" aria-label="Número da proposta" defaultValue={proposta.numero} className={inputClass} placeholder="109" /><span aria-hidden="true" className="text-cinza">/</span><input name="propostaAno" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} aria-label="Ano da proposta" defaultValue={proposta.ano} className={inputClass} placeholder="2026" /></div><p className="mt-1 text-[12px] text-cinza">Informe o número e o ano, por exemplo 109/2026.</p></div><div className="mt-4 grid max-w-md grid-cols-[minmax(0,1fr)_120px] gap-3"><Campo label="Valor contratado" obrigatorio><CampoValorMonetario required defaultValue={p.valorContratado?.valorContratado.toString() ?? ""} /></Campo><Campo label="Parcelas"><input name="quantidadeParcelas" type="number" min={1} max={120} step={1} inputMode="numeric" placeholder="12" defaultValue={p.valorContratado?.quantidadeParcelas ?? ""} className={inputClass} /></Campo></div><Campo label="Descrição"><textarea name="descricao" rows={4} defaultValue={p.descricao ?? ""} className={inputClass} /></Campo></SecaoNumerada><SecaoNumerada numero="02" titulo="Prazo e status"><div className="grid gap-4 sm:grid-cols-3"><Campo label="Data de início"><input type="date" name="dataInicio" defaultValue={iso(p.dataInicio)} className={inputClass} /></Campo><Campo label="Conclusão prevista"><input type="date" name="dataPrevistaConclusao" defaultValue={iso(p.dataPrevistaConclusao)} className={inputClass} /></Campo><Campo label="Status"><select name="status" defaultValue={p.status} className={inputClass}><option value="A_INICIAR">A iniciar</option><option value="EM_ANDAMENTO">Em andamento</option><option value="CONCLUIDO">Concluído</option><option value="CANCELADO">Cancelado</option></select></Campo></div></SecaoNumerada><div className="flex gap-3"><button className="min-h-11 rounded-controle bg-tinta px-5 text-[14px] font-semibold text-branco">Salvar alterações</button><a href={`/projetos/${id}`} className="flex min-h-11 items-center rounded-controle border border-linha px-5 text-[14px]">Cancelar</a></div></form></div>;
}
