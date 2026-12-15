/**
 * Formulário de edição da tarefa pela administração.
 */
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefa, listarPessoasParaProjeto } from "@/lib/projetos-tarefas";
import { atualizarTarefaERedirecionarAction } from "@/app/(painel)/projetos/actions";
import { Campo, inputClass } from "@/ui/campo";
import { CamposComprovante } from "@/ui/campos-comprovante";
import { CamposRecorrencia } from "@/app/(painel)/projetos/campos-recorrencia";
import { CamposStatusTarefa } from "@/app/(painel)/projetos/campos-status-tarefa";

export default async function EditarTarefaPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/tarefas");
  const { id } = await params;
  const tarefa = await buscarTarefa(ctx, id, true);
  if (!tarefa) notFound();
  const { pessoas: pessoasCliente, usuarios } = await listarPessoasParaProjeto(ctx, tarefa.projeto.clienteId);
  const pessoas = [...pessoasCliente, ...usuarios.map((u) => ({
    id: `usuario:${u.id}`, nome: `${u.nome} · ${u.perfil === "ADMIN" ? "Administração" : "Equipe"}`,
  }))];
  const responsavelAtual = tarefa.responsavelId ?? (tarefa.responsavelUsuarioId ? `usuario:${tarefa.responsavelUsuarioId}` : "");
  return (
    <div className="w-full max-w-[820px]">
      <h1 className="text-[28px]">Editar tarefa</h1>
      <p className="mt-1.5 text-[15px] text-cinza">{tarefa.projeto.nome}</p>
      <form action={atualizarTarefaERedirecionarAction.bind(null, id)} className="mt-8 space-y-5">
        <Campo label="Nome" obrigatorio><input name="nome" required defaultValue={tarefa.nome} className={inputClass} /></Campo>
        <Campo label="Descrição"><textarea name="descricao" rows={4} defaultValue={tarefa.descricao ?? ""} className={inputClass} /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Responsável">
            <select name="responsavelId" defaultValue={responsavelAtual} className={inputClass}>
              <option value="">Sem responsável</option>
              {pessoas.map((pessoa) => <option key={pessoa.id} value={pessoa.id}>{pessoa.nome}</option>)}
            </select>
          </Campo>
          <CamposStatusTarefa statusInicial={tarefa.status} horaMinutos={tarefa.horaVisitaMinutos} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="Antecedência (dias)"><input type="number" min="1" name="diasAntecedencia" defaultValue={tarefa.diasAntecedencia ?? ""} className={inputClass} /></Campo>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <CamposRecorrencia prazoInicial={tarefa.prazo?.toISOString().slice(0, 10) ?? ""} periodicidadeInicial={tarefa.periodicidade ?? ""} diaSemanaInicial={tarefa.diaSemana} />
        </div>
        <CamposComprovante
          exigidoInicial={tarefa.comprovanteExigido}
          quantidadeInicial={tarefa.comprovanteQuantidade}
          instrucoesIniciais={tarefa.comprovanteInstrucoes}
          fotoExemploUrl={tarefa.comprovanteExemploChave ? `/api/comprovantes/exemplo/tarefa/${tarefa.id}` : null}
        />
        <div className="flex gap-3">
          <button className="min-h-11 rounded-controle bg-tinta px-5 text-[14px] font-semibold text-branco">Salvar alterações</button>
          <a href={`/tarefas/${id}`} className="flex min-h-11 items-center rounded-controle border border-linha px-5 text-[14px]">Cancelar</a>
        </div>
      </form>
    </div>
  );
}
