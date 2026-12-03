/**
 * Editar subtarefa (colaborador interno do projeto, Fase 3b-2): título, descrição, prazo e responsável de uma subtarefa em
 * andamento. Concluir e cancelar têm fluxo próprio.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { listarResponsaveisDoProjeto } from "@/lib/escrita-do-interno";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Trilha } from "@/ui/cartao";
import { editarSubtarefaDoInternoAction } from "../../../../escrita-actions";
import { SelectResponsavel } from "../../../../select-responsavel";
import { subtarefaAberta } from "@/lib/situacao-subtarefa";

export default async function EditarSubtarefaDoInternoPage({ params }: { params: Promise<{ id: string; subtarefaId: string }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const { id, subtarefaId } = await params;
  const tarefa = await buscarTarefaParaColaborador(ctx, id);
  const subtarefa = tarefa?.subtarefas.find((item) => item.id === subtarefaId);
  if (!tarefa || !subtarefa || !tarefa.internoDoProjeto || !subtarefaAberta(subtarefa.status) || tarefa.status === "CONCLUIDO" || tarefa.status === "CANCELADO") notFound();
  const opcoes = await listarResponsaveisDoProjeto(ctx, tarefa.projetoId);
  const responsavelAtual = subtarefa.atribuidoAUsuarioId ? `usuario:${subtarefa.atribuidoAUsuarioId}` : subtarefa.atribuidoAId ?? "";
  const recorrente = tarefa.periodicidade !== null;
  const voltar = `/minhas-tarefas/${tarefa.id}?subtarefa=${subtarefa.id}`;

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: tarefa.nome, href: voltar }, { rotulo: "Editar subtarefa" }]} />
      <h1 className="text-[26px]">Editar subtarefa</h1>
      <p className="mt-1 text-[15px] text-cinza">{tarefa.nome} · {tarefa.projeto.nome}</p>
      <form action={editarSubtarefaDoInternoAction.bind(null, subtarefa.id)} className="mt-6 grid gap-4 rounded-cartao border border-linha bg-branco p-5">
        <Campo label="Título" obrigatorio><input name="titulo" required maxLength={200} defaultValue={subtarefa.titulo} className={inputClass} /></Campo>
        <Campo label="Descrição"><textarea name="descricao" rows={4} defaultValue={subtarefa.descricao ?? ""} className={inputClass} /></Campo>
        <Campo label="Prazo de conclusão (opcional)">
          <input type="date" name="prazo" readOnly={recorrente} defaultValue={subtarefa.prazo ? subtarefa.prazo.toISOString().slice(0, 10) : ""} className={inputClass} />
        </Campo>
        {recorrente && <p className="-mt-2 text-[13px] text-cinza">A tarefa se repete: o prazo dos itens dela só a administração altera.</p>}
        <Campo label="Responsável" obrigatorio><SelectResponsavel opcoes={opcoes} padrao={responsavelAtual} obrigatorio /></Campo>
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={voltar} className={botaoSecundario}>Cancelar</Link>
          <button className={botaoPrimario}>Salvar alterações</button>
        </div>
      </form>
    </div>
  );
}
