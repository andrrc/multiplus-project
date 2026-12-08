/**
 * Página da rota `src/app/(painel)/clientes/novo/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import { listarResponsaveisLaudo } from "@/lib/laudos-tecnicos";
import { listarEstados } from "@/lib/localidades";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { NovoClienteForm } from "./novo-cliente-form";

export default async function NovoClientePage() {
  const ctx = await exigirAcessoARota("/clientes");
  // Sem await: a lista de estados chega por streaming e não segura a página nem o "Salvar".
  const estados = listarEstados();

  const responsaveisLaudo = await listarResponsaveisLaudo(ctx);
  return (
    <div>
      <h1 className="text-[28px]">Novo cliente</h1>
      <div className="mt-8">
        <NovoClienteForm estados={estados} responsaveisLaudo={responsaveisLaudo} />
      </div>
    </div>
  );
}
