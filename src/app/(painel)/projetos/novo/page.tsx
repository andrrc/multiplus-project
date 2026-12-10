/* eslint-disable @next/next/no-html-link-for-pages */
import { exigirAcessoARota } from "@/server/auth/contexto";
import { listarClientesComUnidadesParaProjeto } from "@/lib/projetos-tarefas";
import { criarProjetoERedirecionarAction } from "../actions";
import { Campo, SecaoNumerada, inputClass } from "@/ui/campo";
import { CampoValorMonetario } from "@/ui/campo-valor-monetario";
import { ClienteEUnidade } from "./cliente-e-unidade";

export default async function NovoProjetoPage({
  searchParams,
}: {
  searchParams: Promise<{ clienteId?: string | string[] }>;
}) {
  const ctx = await exigirAcessoARota("/projetos/novo");
  const clientes = await listarClientesComUnidadesParaProjeto(ctx);
  const parametros = await searchParams;
  const clienteId = Array.isArray(parametros.clienteId) ? parametros.clienteId[0] : parametros.clienteId;

  return (
    <div className="w-full max-w-[820px]">
      <p className="font-[family-name:var(--font-interface)] text-[11px] font-semibold uppercase tracking-[0.12em] text-azul-esc">Projetos</p>
      <h1 className="mt-1 text-[28px]">Novo projeto</h1>
      <p className="mt-1.5 text-[15px] text-cinza">Defina o cliente, o valor contratado e a janela de entrega para começar.</p>
      <form action={criarProjetoERedirecionarAction} className="mt-8 space-y-8">
        <SecaoNumerada numero="01" titulo="Identificação e contrato">
          <div className="grid gap-4 sm:grid-cols-2">
            <ClienteEUnidade key={clienteId} clientes={clientes} clienteInicial={clienteId} />
            <Campo label="Nome do projeto" obrigatorio><input name="nome" required className={inputClass} placeholder="Ex.: Renovação da licença ambiental" /></Campo>
          </div>
          <div className="mt-4 max-w-md">
            <p className="mb-1.5 font-[family-name:var(--font-interface)] text-[13px] font-medium text-tinta">Proposta comercial</p>
            <div className="flex items-center gap-2">
              <input name="propostaNumero" inputMode="numeric" pattern="[0-9]+" aria-label="Número da proposta" className={inputClass} placeholder="109" />
              <span aria-hidden="true" className="text-cinza">/</span>
              <input name="propostaAno" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} aria-label="Ano da proposta" className={inputClass} placeholder="2026" />
            </div>
            <p className="mt-1 text-[12px] text-cinza">Informe o número e o ano, por exemplo 109/2026.</p>
          </div>
          <div className="mt-4 grid max-w-md grid-cols-[minmax(0,1fr)_120px] gap-3"><Campo label="Valor contratado" obrigatorio><CampoValorMonetario required /></Campo><Campo label="Parcelas"><input name="quantidadeParcelas" type="number" min={1} max={120} step={1} inputMode="numeric" placeholder="12" className={inputClass} /></Campo></div>
          <Campo label="Descrição"><textarea name="descricao" rows={4} className={inputClass} /></Campo>
        </SecaoNumerada>
        <SecaoNumerada numero="02" titulo="Prazo e status"><div className="grid gap-4 sm:grid-cols-3"><Campo label="Data de início"><input type="date" name="dataInicio" className={inputClass} /></Campo><Campo label="Conclusão prevista"><input type="date" name="dataPrevistaConclusao" className={inputClass} /></Campo><Campo label="Status"><select name="status" defaultValue="A_INICIAR" className={inputClass}><option value="A_INICIAR">A iniciar</option><option value="EM_ANDAMENTO">Em andamento</option><option value="CONCLUIDO">Concluído</option><option value="CANCELADO">Cancelado</option></select></Campo></div></SecaoNumerada>
        <div className="flex flex-wrap gap-3"><button className="min-h-11 rounded-controle bg-tinta px-5 text-[14px] font-semibold text-branco hover:bg-tinta2 hover:text-branco">Criar projeto</button><a href="/projetos" className="flex min-h-11 items-center rounded-controle border border-linha px-5 text-[14px] hover:border-azul">Cancelar</a></div>
      </form>
    </div>
  );
}
