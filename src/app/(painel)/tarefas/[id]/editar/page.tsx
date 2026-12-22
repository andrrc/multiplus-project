/**
 * Formulário de edição da tarefa pela administração.
 */
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarSolicitacaoConclusaoPendente, buscarTarefa, listarPessoasParaProjeto } from "@/lib/projetos-tarefas";
import { atualizarTarefaERedirecionarAction } from "@/app/(painel)/projetos/actions";
import { CamposComprovante } from "@/ui/campos-comprovante";
import { FormularioEdicaoTarefa } from "./formulario-edicao";

export default async function EditarTarefaPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/tarefas");
  const { id } = await params;
  const tarefa = await buscarTarefa(ctx, id, true);
  if (!tarefa) notFound();
  const [{ pessoas: pessoasCliente, usuarios }, pedido] = await Promise.all([
    listarPessoasParaProjeto(ctx, tarefa.projeto.clienteId),
    buscarSolicitacaoConclusaoPendente(ctx, "TAREFA", id),
  ]);
  const pessoas = [...pessoasCliente, ...usuarios.map((u) => ({
    id: `usuario:${u.id}`, nome: `${u.nome} · ${u.perfil === "ADMIN" ? "Administração" : "Equipe"}`,
  }))];
  const responsavelAtual = tarefa.responsavelId ?? (tarefa.responsavelUsuarioId ? `usuario:${tarefa.responsavelUsuarioId}` : "");
  return (
    <div className="w-full max-w-[820px]">
      <h1 className="text-[28px]">Editar tarefa</h1>
      <p className="mt-1.5 text-[15px] text-cinza">{tarefa.projeto.nome}</p>
      <FormularioEdicaoTarefa
        tarefa={{
          id, nome: tarefa.nome, descricao: tarefa.descricao, responsavelId: responsavelAtual,
          status: tarefa.status, horaVisitaMinutos: tarefa.horaVisitaMinutos, diasAntecedencia: tarefa.diasAntecedencia,
          prazo: tarefa.prazo?.toISOString().slice(0, 10) ?? "", prazoOriginal: tarefa.prazoOriginal?.toISOString().slice(0, 10) ?? null,
          periodicidade: tarefa.periodicidade, diaSemana: tarefa.diaSemana, serieEncerrada: tarefa.serieEncerradaEm !== null,
        }}
        pessoas={pessoas}
        temPedidoPendente={pedido !== null}
        salvar={atualizarTarefaERedirecionarAction.bind(null, id, pedido?.id ?? null)}
      >
        <CamposComprovante
          exigidoInicial={tarefa.comprovanteExigido}
          quantidadeInicial={tarefa.comprovanteQuantidade}
          instrucoesIniciais={tarefa.comprovanteInstrucoes}
          fotoExemploUrl={tarefa.comprovanteExemploChave ? `/api/comprovantes/exemplo/tarefa/${tarefa.id}` : null}
        />
      </FormularioEdicaoTarefa>
    </div>
  );
}
