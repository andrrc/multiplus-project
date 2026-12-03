/** Cancelar subtarefa (colaborador interno do projeto, Fase 3b-3): pede o motivo e avisa a administração e quem responde por ela. */
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { MOTIVO_DO_CANCELAMENTO } from "@/lib/escrita-do-interno";
import { botaoPerigo, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Trilha } from "@/ui/cartao";
import { subtarefaAberta } from "@/lib/situacao-subtarefa";
import { cancelarSubtarefaDoInternoAction } from "../../../../escrita-actions";

export default async function CancelarSubtarefaPage({ params }: { params: Promise<{ id: string; subtarefaId: string }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const { id, subtarefaId } = await params;
  const tarefa = await buscarTarefaParaColaborador(ctx, id);
  const subtarefa = tarefa?.subtarefas.find((item) => item.id === subtarefaId);
  if (!tarefa || !subtarefa || !tarefa.internoDoProjeto || !subtarefaAberta(subtarefa.status) || tarefa.status === "CONCLUIDO" || tarefa.status === "CANCELADO") notFound();
  const voltar = `/minhas-tarefas/${tarefa.id}?subtarefa=${subtarefa.id}`;

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: tarefa.nome, href: voltar }, { rotulo: "Cancelar subtarefa" }]} />
      <h1 className="text-[26px]">Cancelar subtarefa</h1>
      <p className="mt-1 break-words text-[15px] text-cinza">{subtarefa.titulo} · {tarefa.nome}</p>
      {tarefa.periodicidade !== null ? (
        <p role="alert" className="mt-6 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-3.5 text-sm text-ambar">
          A tarefa se repete: só a administração cancela os itens dela.
        </p>
      ) : (
        <form action={cancelarSubtarefaDoInternoAction.bind(null, subtarefa.id)} className="mt-6 grid gap-4 rounded-cartao border border-linha bg-branco p-5">
          <p className="text-sm leading-6 text-ink">A subtarefa será cancelada. A administração e quem responde por ela são avisados, e o motivo fica no histórico. Não dá para desfazer.</p>
          <Campo label="Motivo do cancelamento" obrigatorio>
            <textarea name="motivo" required rows={4} minLength={MOTIVO_DO_CANCELAMENTO.minimo} maxLength={MOTIVO_DO_CANCELAMENTO.maximo} className={inputClass} />
          </Campo>
          <p className="-mt-2 text-[13px] text-cinza">De {MOTIVO_DO_CANCELAMENTO.minimo} a {MOTIVO_DO_CANCELAMENTO.maximo.toLocaleString("pt-BR")} caracteres.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Link href={voltar} className={botaoSecundario}>Voltar</Link>
            <button className={botaoPerigo}>Cancelar subtarefa</button>
          </div>
        </form>
      )}
    </div>
  );
}
