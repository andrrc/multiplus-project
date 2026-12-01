/**
 * Nova subtarefa pelo "Novo" do colaborador interno (Fase 3b): escolhe a tarefa entre as abertas dos projetos atribuídos a ele e
 * segue para o formulário da subtarefa, o mesmo de quem abre a tarefa e clica em "Nova subtarefa".
 */
import Link from "next/link";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { listarTarefasParaSubtarefa } from "@/lib/escrita-do-interno";
import { Trilha } from "@/ui/cartao";

export default async function NovaSubtarefaDoInternoPage() {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const tarefas = await listarTarefasParaSubtarefa(ctx);

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Meus projetos", href: "/meus-projetos" }, { rotulo: "Nova subtarefa" }]} />
      <h1 className="text-[26px]">Nova subtarefa</h1>
      <p className="mt-1 text-[15px] text-cinza">Escolha a tarefa em que a subtarefa será criada.</p>
      {tarefas.length === 0 ? (
        <p className="mt-6 rounded-cartao border border-linha bg-branco p-5 text-sm text-cinza">Não há tarefas abertas nos seus projetos.</p>
      ) : (
        <ul className="mt-6 grid gap-2">
          {tarefas.map((tarefa) => (
            <li key={tarefa.id}>
              <Link href={`/minhas-tarefas/${tarefa.id}/subtarefas/nova`} className="block rounded-cartao border border-linha bg-branco px-5 py-3.5 hover:bg-papel">
                <span className="block break-words text-base font-medium">{tarefa.nome}</span>
                <span className="block text-[13px] text-cinza">{tarefa.projetoNome} · {tarefa.clienteNome}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
