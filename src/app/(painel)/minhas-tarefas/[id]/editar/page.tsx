/**
 * Editar tarefa (colaborador interno do projeto, Fase 3b-2): nome, descrição, prazo e responsável de uma tarefa aberta. O status
 * tem ação própria na página da tarefa. O prazo de tarefa recorrente só a administração altera.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { listarResponsaveisDoProjeto } from "@/lib/escrita-do-interno";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Trilha } from "@/ui/cartao";
import { CampoHoraVisita } from "@/app/(painel)/projetos/campos-status-tarefa";
import { STATUS_VISITA } from "@/lib/horario-visita";
import { editarTarefaDoInternoAction } from "../../escrita-actions";
import { SelectResponsavel } from "../../select-responsavel";

export default async function EditarTarefaDoInternoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const { id } = await params;
  const tarefa = await buscarTarefaParaColaborador(ctx, id);
  if (!tarefa || !tarefa.internoDoProjeto || tarefa.status === "CONCLUIDO" || tarefa.status === "CANCELADO") notFound();
  const opcoes = await listarResponsaveisDoProjeto(ctx, tarefa.projetoId);
  const responsavelAtual = tarefa.responsavelUsuarioId ? `usuario:${tarefa.responsavelUsuarioId}` : tarefa.responsavelId ?? "";
  const recorrente = tarefa.periodicidade !== null || tarefa.serieId !== null;

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: tarefa.nome, href: `/minhas-tarefas/${tarefa.id}` }, { rotulo: "Editar" }]} />
      <h1 className="text-[26px]">Editar tarefa</h1>
      <p className="mt-1 text-[15px] text-cinza">{tarefa.projeto.nome} · {tarefa.projeto.cliente.razaoSocial}</p>
      <form action={editarTarefaDoInternoAction.bind(null, tarefa.id)} className="mt-6 grid gap-4 rounded-cartao border border-linha bg-branco p-5">
        <Campo label="Nome da tarefa" obrigatorio><input name="nome" required maxLength={200} defaultValue={tarefa.nome} className={inputClass} /></Campo>
        <Campo label="Descrição"><textarea name="descricao" rows={4} defaultValue={tarefa.descricao ?? ""} className={inputClass} /></Campo>
        <Campo label="Prazo" obrigatorio>
          <input type="date" name="prazo" required readOnly={recorrente} defaultValue={tarefa.prazo ? tarefa.prazo.toISOString().slice(0, 10) : ""} className={inputClass} />
        </Campo>
        {recorrente && <p className="-mt-2 text-[13px] text-cinza">Esta tarefa se repete: o prazo só a administração altera. Para pedir mais prazo, use o pedido de prazo da tarefa.</p>}
        {tarefa.status === STATUS_VISITA && !recorrente && !tarefa.solicitacaoConclusao && <CampoHoraVisita horaMinutos={tarefa.horaVisitaMinutos} />}
        <Campo label="Responsável"><SelectResponsavel opcoes={opcoes} padrao={responsavelAtual} /></Campo>
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={`/minhas-tarefas/${tarefa.id}`} className={botaoSecundario}>Cancelar</Link>
          <button className={botaoPrimario}>Salvar alterações</button>
        </div>
      </form>
    </div>
  );
}
