/**
 * Página da rota `src/app/(painel)/usuarios/[id]/editar/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import { notFound } from "next/navigation";
import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarEmpresaDoUsuario, buscarUsuario, listarEmpresasDoCadastro, listarOpcoesDeAtribuicao } from "@/lib/usuarios";
import { EMPRESA_EQUIPE, SEM_EMPRESA, valorEmpresaPrestador } from "@/lib/empresa-usuario";
import { listarPrestadoresDoCadastro } from "@/lib/prestadores";
import { UsuarioForm } from "../../usuario-form";
import { atualizarUsuarioAction } from "./actions";

export default async function EditarUsuarioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await exigirAcessoARota("/usuarios");

  const usuario = await buscarUsuario(ctx, id);
  if (!usuario) notFound();

  const [opcoesProjeto, opcoesTarefa, empresas, empresaDoExterno, prestadores] = await Promise.all([
    listarOpcoesDeAtribuicao(ctx, "ADMIN_INTERNO"),
    listarOpcoesDeAtribuicao(ctx, "ADMIN_EXTERNO"),
    listarEmpresasDoCadastro(ctx),
    buscarEmpresaDoUsuario(ctx, id),
    // O prestador atual aparece mesmo desativado, para a edição não trocar a empresa sem querer.
    listarPrestadoresDoCadastro(ctx, usuario.prestadorId),
  ]);
  // A equipe é da Múltiplus; o externo, do cliente da pessoa envolvida dele, do prestador de serviço ou "Sem empresa" se for
  // anterior à Fase 4.
  const empresa = usuario.perfil !== "ADMIN_EXTERNO"
    ? EMPRESA_EQUIPE
    : empresaDoExterno?.tipo === "CLIENTE"
      ? empresaDoExterno.clienteId
      : empresaDoExterno?.tipo === "PRESTADOR"
        ? valorEmpresaPrestador(empresaDoExterno.prestadorId)
        : SEM_EMPRESA;

  return (
    <UsuarioForm
      acao={atualizarUsuarioAction.bind(null, id)}
      titulo="Editar usuário"
      rotuloEnvio="Salvar alterações"
      inicial={{
        nome: usuario.nome,
        email: usuario.email,
        perfil: usuario.perfil,
        cargo: usuario.cargo,
        telefone: usuario.telefone,
        cpf: usuario.cpf,
        cnpj: usuario.cnpj,
        observacoes: usuario.observacoes,
        empresa,
      }}
      empresas={empresas}
      prestadores={prestadores}
      opcoesProjeto={opcoesProjeto}
      opcoesTarefa={opcoesTarefa}
      // As atribuições deste usuário têm tela própria (A3), com a origem de cada uma —
      // repeti-las aqui como caixas de seleção esconderia quais não podem ser removidas.
      mostrarAtribuicoes={false}
    />
  );
}
