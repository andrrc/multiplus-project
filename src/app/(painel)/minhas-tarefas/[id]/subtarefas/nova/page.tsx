/**
 * Página da rota `src/app/(painel)/minhas-tarefas/[id]/subtarefas/nova/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarTarefaParaColaborador } from "@/lib/projetos-tarefas";
import { listarEtiquetas } from "@/lib/etiquetas";
import { listarResponsaveisDoProjeto } from "@/lib/escrita-do-interno";
import { FormNovaSubtarefa } from "@/app/(painel)/tarefas/[id]/subtarefas/form-nova-subtarefa";

export default async function NovaSubtarefaColaboradorPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirAcessoARota("/minhas-tarefas");
  const { id } = await params;
  const tarefa = await buscarTarefaParaColaborador(ctx, id);
  if (!tarefa || !tarefa.podeCriarSubtarefas) notFound();
  const etiquetas = await listarEtiquetas(ctx);
  // O interno escolhe o responsável entre as pessoas do projeto; o externo continua como responsável da própria subtarefa.
  const opcoes = ctx.perfil === "ADMIN_INTERNO" ? await listarResponsaveisDoProjeto(ctx, tarefa.projetoId) : null;

  return <FormNovaSubtarefa
    tarefaId={tarefa.id}
    tarefaNome={tarefa.nome}
    ehAdmin={false}
    etiquetas={etiquetas}
    opcoesResponsavel={opcoes ? {
      usuarios: opcoes.usuarios.map((usuario) => ({ id: usuario.id, nome: usuario.externo ? `${usuario.nome} · externo` : usuario.nome })),
      pessoas: opcoes.pessoas,
    } : undefined}
    responsavelPadrao={opcoes ? `usuario:${ctx.usuarioId}` : undefined}
  />;
}
