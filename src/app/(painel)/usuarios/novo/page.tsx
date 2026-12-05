import { exigirAcessoARota } from "@/server/auth/contexto";
import { buscarPessoaParaAcesso, listarEmpresasDoCadastro, listarOpcoesDeAtribuicao } from "@/lib/usuarios";
import { listarPrestadoresDoCadastro } from "@/lib/prestadores";
import { UsuarioForm } from "../usuario-form";
import { criarUsuarioAction } from "./actions";

export default async function NovoUsuarioPage({
  searchParams,
}: {
  searchParams: Promise<{ pessoa?: string }>;
}) {
  const ctx = await exigirAcessoARota("/usuarios");
  const { pessoa: pessoaId } = await searchParams;

  // As listas vêm de uma vez porque a troca de empresa e de perfil acontece no cliente; buscar de
  // novo a cada troca faria o formulário piscar. O formulário mostra ao externo só as tarefas da empresa escolhida.
  const [opcoesProjeto, opcoesTarefa, empresas, prestadores, pessoa] = await Promise.all([
    listarOpcoesDeAtribuicao(ctx, "ADMIN_INTERNO"),
    listarOpcoesDeAtribuicao(ctx, "ADMIN_EXTERNO"),
    listarEmpresasDoCadastro(ctx),
    listarPrestadoresDoCadastro(ctx),
    // "Dar acesso" da ficha do cliente (Fase 4): a pessoa envolvida chega preenchida e com a empresa travada. Pessoa que já tem
    // acesso, desativada ou de cliente desativado é ignorada, e o formulário abre em branco.
    pessoaId ? buscarPessoaParaAcesso(ctx, pessoaId) : null,
  ]);

  return (
    <UsuarioForm
      acao={criarUsuarioAction}
      titulo="Novo usuário"
      rotuloEnvio="Salvar e enviar convite"
      empresas={empresas}
      prestadores={prestadores}
      pessoa={pessoa ?? undefined}
      opcoesProjeto={opcoesProjeto}
      opcoesTarefa={opcoesTarefa}
    />
  );
}
