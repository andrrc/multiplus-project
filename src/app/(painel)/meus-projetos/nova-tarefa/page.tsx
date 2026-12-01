/**
 * Nova tarefa do colaborador interno (Fase 3b): primeiro escolhe o projeto entre os atribuídos a ele, depois preenche a tarefa.
 * É uma tarefa simples: recorrência e comprovante exigido continuam sendo da administração. O banco confere o projeto e o responsável.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { listarProjetosParaCriar, listarResponsaveisDoProjeto, STATUS_INTERMEDIARIOS_DO_INTERNO } from "@/lib/escrita-do-interno";
import { ROTULOS_STATUS_LISTA } from "@/lib/minhas-tarefas-lista";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Trilha } from "@/ui/cartao";
import { criarTarefaDoInternoAction } from "../../minhas-tarefas/escrita-actions";
import { SelectResponsavel } from "../../minhas-tarefas/select-responsavel";

export default async function NovaTarefaDoInternoPage({ searchParams }: { searchParams: Promise<{ projeto?: string }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const { projeto: projetoParametro } = await searchParams;
  const projetos = await listarProjetosParaCriar(ctx);
  const projeto = projetos.find((item) => item.id === projetoParametro);
  if (!projeto && projetos.length === 1) redirect(`/meus-projetos/nova-tarefa?projeto=${projetos[0].id}`);

  if (!projeto) {
    return (
      <div className="w-full max-w-[760px]">
        <Trilha itens={[{ rotulo: "Meus projetos", href: "/meus-projetos" }, { rotulo: "Nova tarefa" }]} />
        <h1 className="text-[26px]">Nova tarefa</h1>
        <p className="mt-1 text-[15px] text-cinza">Escolha o projeto em que a tarefa será criada.</p>
        {projetos.length === 0 ? (
          <p className="mt-6 rounded-cartao border border-linha bg-branco p-5 text-sm text-cinza">Você ainda não tem projetos atribuídos.</p>
        ) : (
          <ul className="mt-6 grid gap-2">
            {projetos.map((item) => (
              <li key={item.id}>
                <Link href={`/meus-projetos/nova-tarefa?projeto=${item.id}`} className="block rounded-cartao border border-linha bg-branco px-5 py-3.5 hover:bg-papel">
                  <span className="block text-base font-medium">{item.nome}</span>
                  <span className="block text-[13px] text-cinza">{item.clienteNome}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const opcoes = await listarResponsaveisDoProjeto(ctx, projeto.id);

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Meus projetos", href: "/meus-projetos" }, { rotulo: projeto.nome, href: `/meus-projetos/${projeto.id}` }, { rotulo: "Nova tarefa" }]} />
      <h1 className="text-[26px]">Nova tarefa</h1>
      <p className="mt-1 text-[15px] text-cinza">{projeto.nome} · {projeto.clienteNome}</p>
      <form action={criarTarefaDoInternoAction} className="mt-6 grid gap-4 rounded-cartao border border-linha bg-branco p-5">
        <input type="hidden" name="projetoId" value={projeto.id} />
        <Campo label="Nome da tarefa" obrigatorio><input name="nome" required maxLength={200} className={inputClass} placeholder="Ex.: Protocolar renovação" /></Campo>
        <Campo label="Descrição"><textarea name="descricao" rows={4} className={inputClass} /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Prazo" obrigatorio><input type="date" name="prazo" required className={inputClass} /></Campo>
          <Campo label="Status">
            <select name="status" defaultValue="A_INICIAR" className={inputClass}>
              {STATUS_INTERMEDIARIOS_DO_INTERNO.map((status) => <option key={status} value={status}>{ROTULOS_STATUS_LISTA[status] ?? status}</option>)}
            </select>
          </Campo>
        </div>
        <Campo label="Responsável"><SelectResponsavel opcoes={opcoes} /></Campo>
        <p className="text-[13px] text-cinza">A tarefa criada aqui é simples. Recorrência e comprovante exigido são definidos pela administração.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={`/meus-projetos/${projeto.id}`} className={botaoSecundario}>Cancelar</Link>
          <button className={botaoPrimario}>Criar tarefa</button>
        </div>
      </form>
    </div>
  );
}
