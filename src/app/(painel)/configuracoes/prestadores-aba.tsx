/**
 * Aba "Prestadores de serviço" de Configurações (docs/analises/externo-prestador-de-servico.md, decisão 3a): a empresa dos
 * colaboradores externos que não são funcionários de um cliente. Desativar não desativa as contas (decisão 4a).
 */
import { listarPrestadores } from "@/lib/prestadores";
import { formatarCnpj } from "@/lib/formatacao";
import type { ContextoUsuario } from "@/lib/prisma-app";
import { Cartao } from "@/ui/cartao";
import { Etiqueta } from "@/ui/campo";
import { FormularioAlternarPrestador, FormularioEditarPrestador, FormularioNovoPrestador } from "./prestadores-formularios";

export async function AbaPrestadores({ ctx }: { ctx: ContextoUsuario }) {
  const prestadores = await listarPrestadores(ctx);
  return (
    <div className="space-y-6">
      <Cartao titulo="Novo prestador">
        <p className="mb-4 text-[13px] leading-5 text-cinza">
          Empresa que presta serviço à Múltiplus e atende vários clientes, como um laboratório. As pessoas do prestador são
          cadastradas em Usuários, como colaborador externo, e podem receber tarefas de qualquer cliente.
        </p>
        <FormularioNovoPrestador />
      </Cartao>
      <Cartao titulo="Prestadores de serviço">
        <p className="text-[13px] leading-5 text-cinza">
          Prestador desativado não aparece no cadastro de usuários, e as pessoas dele deixam de receber tarefas novas. As contas e as
          tarefas que já têm continuam: para tirar o acesso, desative cada pessoa em Usuários.
        </p>
        {prestadores.length ? (
          <ul aria-label="Prestadores cadastrados" className="mt-4 divide-y divide-linha border-t border-linha">
            {prestadores.map((prestador) => (
              <li key={prestador.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3 last:pb-0">
                <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {prestador.nome}
                    {!prestador.ativo && <Etiqueta tom="apagado">Desativado</Etiqueta>}
                  </p>
                  <p className="text-xs text-cinza">
                    {prestador.cnpj ? `CNPJ ${formatarCnpj(prestador.cnpj)}` : "Sem CNPJ"} · {prestador.totalUsuarios}{" "}
                    {prestador.totalUsuarios === 1 ? "pessoa ativa" : "pessoas ativas"}
                  </p>
                </div>
                <FormularioAlternarPrestador id={prestador.id} nome={prestador.nome} ativo={prestador.ativo} />
                <FormularioEditarPrestador id={prestador.id} nome={prestador.nome} cnpj={prestador.cnpj} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-cinza">Nenhum prestador cadastrado.</p>
        )}
      </Cartao>
    </div>
  );
}
