/**
 * Cancelar tarefa (colaborador interno do projeto, Fase 3b-3). Pede o motivo, avisa quantas subtarefas em andamento serão
 * canceladas junto e quem será avisado. O banco confere as regras (item aberto, sem pedido de conclusão pendente, tarefa recorrente
 * só da administração).
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusSubtarefa } from "@prisma/client";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { MOTIVO_DO_CANCELAMENTO } from "@/lib/escrita-do-interno";
import { botaoPerigo, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Trilha } from "@/ui/cartao";
import { cancelarTarefaDoInternoAction } from "../../escrita-actions";

export default async function CancelarTarefaPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const { id } = await params;
  const tarefa = await buscarTarefaParaColaborador(ctx, id);
  if (!tarefa || !tarefa.internoDoProjeto || tarefa.status === "CONCLUIDO" || tarefa.status === "CANCELADO") notFound();
  const abertas = tarefa.subtarefas.filter((subtarefa) => subtarefa.status === StatusSubtarefa.EM_ANDAMENTO).length;
  const recorrente = tarefa.periodicidade !== null;

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: tarefa.nome, href: `/minhas-tarefas/${tarefa.id}` }, { rotulo: "Cancelar" }]} />
      <h1 className="break-words text-[26px]">Cancelar tarefa</h1>
      <p className="mt-1 break-words text-[15px] text-cinza">{tarefa.nome} · {tarefa.projeto.nome}</p>
      {recorrente ? (
        <p role="alert" className="mt-6 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-3.5 text-sm text-ambar">
          Esta tarefa se repete: só a administração a cancela.
        </p>
      ) : (
        <form action={cancelarTarefaDoInternoAction.bind(null, tarefa.id)} className="mt-6 grid gap-4 rounded-cartao border border-linha bg-branco p-5">
          <p className="text-sm leading-6 text-ink">
            {abertas > 0
              ? `A tarefa e as ${abertas} ${abertas === 1 ? "subtarefa em andamento" : "subtarefas em andamento"} dela serão canceladas, com o mesmo motivo.`
              : "A tarefa será cancelada."}
            {" "}A administração e quem responde pelos itens são avisados, e o motivo fica no histórico. Não dá para desfazer.
          </p>
          <Campo label="Motivo do cancelamento" obrigatorio>
            <textarea name="motivo" required rows={4} minLength={MOTIVO_DO_CANCELAMENTO.minimo} maxLength={MOTIVO_DO_CANCELAMENTO.maximo} className={inputClass} />
          </Campo>
          <p className="-mt-2 text-[13px] text-cinza">De {MOTIVO_DO_CANCELAMENTO.minimo} a {MOTIVO_DO_CANCELAMENTO.maximo.toLocaleString("pt-BR")} caracteres. O motivo aparece no aviso a quem responde pelo item.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Link href={`/minhas-tarefas/${tarefa.id}`} className={botaoSecundario}>Voltar</Link>
            <button className={botaoPerigo}>Cancelar tarefa</button>
          </div>
        </form>
      )}
    </div>
  );
}
