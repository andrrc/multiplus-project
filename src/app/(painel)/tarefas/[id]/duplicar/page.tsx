/**
 * "Duplicar tarefa" pela administração (protótipo 05-tarefa, análise aprovada em 10/12/2026). Mesmo formulário da
 * duplicação do interno; as opções de responsável são as da criação e edição pela administração (pessoas do cliente e
 * contas da equipe). A função do banco copia só o que a administração configurou e as subtarefas não canceladas.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefa, listarPessoasParaProjeto } from "@/lib/projetos-tarefas";
import { duplicarTarefaAction } from "@/app/(painel)/projetos/actions";
import { botaoPrimario, botaoSecundario } from "@/ui/botoes";
import { Campo, inputClass } from "@/ui/campo";
import { Trilha } from "@/ui/cartao";

export default async function DuplicarTarefaAdministracaoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/tarefas");
  const { id } = await params;
  const tarefa = await buscarTarefa(ctx, id);
  if (!tarefa) notFound();
  const { pessoas, usuarios } = await listarPessoasParaProjeto(ctx, tarefa.projeto.clienteId);
  const opcoes = [
    ...pessoas.map((pessoa) => ({ valor: pessoa.id, nome: pessoa.nome })),
    ...usuarios.map((usuario) => ({ valor: `usuario:${usuario.id}`, nome: `${usuario.nome} · ${usuario.perfil === "ADMIN" ? "Administração" : usuario.perfil === "ADMIN_EXTERNO" ? "Colaborador externo" : "Equipe"}` })),
  ];
  // Sugere o responsável da original quando ele ainda está entre as opções. O colaborador externo não é sugerido: a tarefa
  // nova passa pela conferência da empresa dele, que pode recusá-lo; quem duplica o escolhe de propósito.
  const externo = tarefa.responsavelUsuario?.perfil === "ADMIN_EXTERNO";
  const original = tarefa.responsavelUsuarioId ? (externo ? "" : `usuario:${tarefa.responsavelUsuarioId}`) : tarefa.responsavelId ?? "";
  const padrao = opcoes.some((opcao) => opcao.valor === original) ? original : "";
  const nomeSugerido = `Cópia de ${tarefa.nome}`.slice(0, 200);

  return (
    <div className="w-full max-w-[760px]">
      <Trilha itens={[{ rotulo: "Tarefas", href: "/tarefas" }, { rotulo: tarefa.nome, href: `/tarefas/${tarefa.id}` }, { rotulo: "Duplicar" }]} />
      <h1 className="break-words text-[26px]">Duplicar tarefa</h1>
      <p className="mt-1 text-[15px] text-cinza">{tarefa.projeto.nome} · {tarefa.projeto.cliente.razaoSocial}</p>
      <form action={duplicarTarefaAction.bind(null, tarefa.id)} className="mt-6 grid gap-4 rounded-cartao border border-linha bg-branco p-5">
        <Campo label="Nome da nova tarefa" obrigatorio><input name="nome" required maxLength={200} defaultValue={nomeSugerido} className={inputClass} /></Campo>
        <Campo label="Prazo" obrigatorio><input type="date" name="prazo" required className={inputClass} /></Campo>
        <Campo label="Responsável">
          <select name="responsavelId" defaultValue={padrao} className={inputClass}>
            <option value="">Sem responsável</option>
            {opcoes.map((opcao) => <option key={opcao.valor} value={opcao.valor}>{opcao.nome}</option>)}
          </select>
        </Campo>
        <p className="text-[13px] text-cinza">
          A cópia nasce &ldquo;A iniciar&rdquo; e leva a descrição, o comprovante exigido e as subtarefas não canceladas, sem datas, sem responsáveis e sem envios.
          A recorrência e os documentos de apoio não são copiados.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={`/tarefas/${tarefa.id}`} className={botaoSecundario}>Cancelar</Link>
          <button className={botaoPrimario}>Duplicar tarefa</button>
        </div>
      </form>
    </div>
  );
}
