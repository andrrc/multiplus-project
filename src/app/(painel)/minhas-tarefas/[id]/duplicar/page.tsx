/**
 * Duplicar tarefa (colaborador interno do projeto, Fase 3b). A função do banco copia só o que a administração configurou, mais as
 * subtarefas não canceladas, e nunca copia recorrência, datas das subtarefas, responsáveis das subtarefas nem envios de comprovante.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { listarResponsaveisDoProjeto } from "@/lib/escrita-do-interno";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Trilha } from "@/ui/cartao";
import { duplicarTarefaDoInternoAction } from "../../escrita-actions";
import { SelectResponsavel } from "../../select-responsavel";

export default async function DuplicarTarefaPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/meus-projetos");
  const { id } = await params;
  const tarefa = await buscarTarefaParaColaborador(ctx, id);
  if (!tarefa || !tarefa.internoDoProjeto) notFound();
  const opcoes = await listarResponsaveisDoProjeto(ctx, tarefa.projetoId);
  // Mantém o responsável da tarefa original só quando ele ainda está entre as pessoas do projeto.
  const original = tarefa.responsavelUsuarioId ? `usuario:${tarefa.responsavelUsuarioId}` : tarefa.responsavelId ?? "";
  const padrao = opcoes.usuarios.some((usuario) => `usuario:${usuario.id}` === original) || opcoes.pessoas.some((pessoa) => pessoa.id === original) ? original : "";
  const nomeSugerido = `Cópia de ${tarefa.nome}`.slice(0, 200);

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Minhas tarefas", href: "/minhas-tarefas" }, { rotulo: tarefa.nome, href: `/minhas-tarefas/${tarefa.id}` }, { rotulo: "Duplicar" }]} />
      <h1 className="break-words text-[26px]">Duplicar tarefa</h1>
      <p className="mt-1 text-[15px] text-cinza">{tarefa.projeto.nome} · {tarefa.projeto.cliente.razaoSocial}</p>
      <form action={duplicarTarefaDoInternoAction.bind(null, tarefa.id)} className="mt-6 grid gap-4 rounded-cartao border border-linha bg-branco p-5">
        <Campo label="Nome da nova tarefa" obrigatorio><input name="nome" required maxLength={200} defaultValue={nomeSugerido} className={inputClass} /></Campo>
        <Campo label="Prazo" obrigatorio><input type="date" name="prazo" required className={inputClass} /></Campo>
        <Campo label="Responsável"><SelectResponsavel opcoes={opcoes} padrao={padrao} /></Campo>
        <p className="text-[13px] text-cinza">
          A cópia nasce &ldquo;A iniciar&rdquo; e leva a descrição, o comprovante exigido e as subtarefas não canceladas, sem datas, sem responsáveis e sem envios.
          A recorrência e os documentos de apoio não são copiados.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={`/minhas-tarefas/${tarefa.id}`} className={botaoSecundario}>Cancelar</Link>
          <button className={botaoPrimario}>Duplicar tarefa</button>
        </div>
      </form>
    </div>
  );
}
