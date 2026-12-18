/**
 * Meu perfil (protótipos 09 do interno, 04 do externo e 04 do cliente): a mesma tela para os quatro
 * perfis. Cartões "Meus dados", "Senha" e os itens e acessos do próprio perfil. Cada pessoa vê e edita só a própria
 * linha, identificada pela sessão (RF-042), por isso não usa `exigirAcessoARota` com restrição de perfil.
 * "Avisos que você recebe" (Fase 6.3) mostra, só para leitura, o que a administração configurou para o perfil.
 * O nome e o telefone podem ser editados em Meus dados. Para o cliente, "O que você acessa" mostra o painel da
 * empresa, as unidades e a pasta do Drive (Fase 5.2).
 */
import Link from "next/link";
import type { EventoNotificacao, Perfil } from "@prisma/client";
import { obterContexto } from "@/server/auth/contexto";
import { buscarUsuario, listarAtribuicoesDetalhadas } from "@/lib/usuarios";
import { listarAvisosQueVoceRecebe } from "@/lib/notificacoes";
import { listarItensAtribuidosDoExterno } from "@/lib/itens-do-externo";
import { rotaDaSubtarefaNoAviso } from "@/lib/notificacoes-rotas";
import { buscarPastasDriveDoCliente } from "@/lib/pasta-drive";
import { pastasVisiveis } from "@/lib/pasta-drive-regras";
import { listarUnidadesDoClienteLogado } from "@/lib/portal-cliente";
import { formatarCnpj, formatarCpf } from "@/lib/formatacao";
import { Cartao, Avatar } from "@/ui/cartao";
import { Etiqueta } from "@/ui/campo";
import { FormularioDados, FormularioSenha } from "./formularios";
import estilos from "./perfil.module.css";

const NOME_PERFIL: Record<Perfil, string> = {
  ADMIN: "Administração",
  ADMIN_INTERNO: "Colaborador interno",
  ADMIN_EXTERNO: "Colaborador externo",
  CLIENTE: "Cliente",
};

const AVISOS_DO_EXTERNO: Partial<Record<EventoNotificacao, { rotulo: string; descricao: string }>> = {
  ATRIBUICAO_RECEBIDA: { rotulo: "Nova atribuição", descricao: "Quando você recebe uma tarefa ou subtarefa." },
  PRAZO_PROXIMO: { rotulo: "Prazo próximo", descricao: "Quando o prazo de um item seu se aproxima." },
  PRAZO_VENCIDO: { rotulo: "Prazo vencido", descricao: "Quando uma tarefa ou subtarefa sua está atrasada." },
  CONCLUSAO_SOLICITADA: { rotulo: "Resultado do pedido de conclusão", descricao: "Quando a Múltiplus confirma a conclusão ou devolve o item para correção." },
  PEDIDO_PRAZO_RESPONDIDO: { rotulo: "Resposta ao pedido de prazo", descricao: "Quando a Múltiplus responde ao seu pedido de prazo ou impedimento." },
  MENSAGEM_ITEM: { rotulo: "Mensagem da Múltiplus", descricao: "Quando a equipe escreve na conversa de um item seu." },
};

export default async function MeuPerfilPage() {
  const ctx = await obterContexto();

  const ehCliente = ctx.perfil === "CLIENTE";
  const ehInterno = ctx.perfil === "ADMIN_INTERNO";
  const ehExterno = ctx.perfil === "ADMIN_EXTERNO";
  const [usuario, atribuicoes, itensDoExterno, avisosRecebidos, unidades, todasAsPastas] = await Promise.all([
    buscarUsuario(ctx, ctx.usuarioId),
    ehInterno ? listarAtribuicoesDetalhadas(ctx, ctx.usuarioId) : [],
    ehExterno ? listarItensAtribuidosDoExterno(ctx) : [],
    listarAvisosQueVoceRecebe(ctx),
    ehCliente ? listarUnidadesDoClienteLogado(ctx) : [],
    buscarPastasDriveDoCliente(ctx),
  ]);
  // Fase 5.2b: a pasta da empresa e a de cada unidade com pasta própria.
  const pastas = pastasVisiveis(todasAsPastas);

  if (!usuario) return null;

  const ehAdministrador = ctx.perfil === "ADMIN";
  const ehColaborador = ehInterno || ehExterno;
  const largura = ehExterno ? "max-w-[760px]" : "max-w-[860px]";
  const documentos = [
    usuario.cpf ? { rotulo: "CPF", valor: formatarCpf(usuario.cpf) } : null,
    usuario.cnpj ? { rotulo: "CNPJ", valor: formatarCnpj(usuario.cnpj) } : null,
  ].filter((item): item is { rotulo: string; valor: string } => item !== null);

  return (
    <div className={`w-full ${largura} ${ehColaborador ? estilos.colaborador : ""}`}>
      <h1 className="text-2xl">Meu perfil</h1>

      <div className="mt-6 flex flex-col gap-4">
        <Cartao titulo="Meus dados">
          <div className={`flex items-center gap-4 pb-5 ${ehColaborador ? estilos.identidade : ""}`}>
            <Avatar nome={usuario.nome} tamanho={52} />
            <div className="min-w-0">
              <p className="truncate font-[family-name:var(--font-interface)] text-lg font-semibold">{usuario.nome}</p>
              <p className="mt-1">
                <Etiqueta tom="info">{NOME_PERFIL[usuario.perfil]}</Etiqueta>
                {ehInterno && <span className="text-[13px] text-cinza"> · Múltiplus Ambiental</span>}
              </p>
            </div>
          </div>
          <FormularioDados
            nome={usuario.nome}
            email={usuario.email}
            emailEditavel={ehAdministrador}
            cargo={usuario.cargo ?? null}
            telefone={usuario.telefone}
            mostraDicaTelefone={ehAdministrador || ctx.perfil === "ADMIN_INTERNO"}
          />
          {documentos.length > 0 && (
            <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-linha pt-4 text-[13px] sm:grid-cols-2">
              {documentos.map((documento) => (
                <div key={documento.rotulo}>
                  <dt className="text-cinza">{documento.rotulo}</dt>
                  <dd className="mt-0.5 tabular-nums">{documento.valor}</dd>
                </div>
              ))}
              <p className="text-cinza sm:col-span-2">Para corrigir estes dados, fale com a administração.</p>
            </dl>
          )}
        </Cartao>

        <Cartao titulo="Senha" acao={<span className="text-[13px] text-cinza">Para trocar, informe a senha atual.</span>}>
          <FormularioSenha />
        </Cartao>

        {ehInterno && (
          <Cartao titulo="O que você acessa" semMargem acao={<span className="text-[13px] text-cinza">Para mudar, fale com a administração.</span>}>
            {atribuicoes.length === 0 ? (
              <p className="px-5 py-4 text-sm text-cinza">
                Você ainda não tem nada atribuído. Fale com a administração para receber acesso a um projeto ou tarefa.
              </p>
            ) : (
              <ul>
                {atribuicoes.map((atribuicao) => (
                  <li
                    key={atribuicao.id}
                    className={`${estilos.atribuicao} flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-linha px-5 py-3 text-sm last:border-b-0`}
                  >
                    <span className="min-w-0 break-words font-[family-name:var(--font-interface)] font-medium">
                      {atribuicao.entidadeNome ?? "(registro removido)"}
                      <span className="ml-2 text-xs font-normal text-cinza">
                        {atribuicao.entidadeTipo === "PROJETO" ? "Projeto" : "Tarefa"}
                      </span>
                    </span>
                    <span className="min-w-0 break-words text-cinza">{atribuicao.cliente ?? "Cliente não informado"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        )}

        {ehExterno && (
          <Cartao titulo="Itens atribuídos a você" semMargem acao={
            <span className="text-[13px] text-cinza">
              Para mudar, fale com o coordenador. <Link href="/instrucoes#contatos" className="text-azul-esc underline">Ver contatos</Link>
            </span>
          }>
            {itensDoExterno.length === 0 ? (
              <p className="px-5 py-4 text-sm text-cinza">Você não tem itens em aberto.</p>
            ) : (
              <ul>
                {itensDoExterno.map((item) => {
                  const href = item.tipo === "SUBTAREFA"
                    ? rotaDaSubtarefaNoAviso(item.tarefaId, item.id, "/minhas-tarefas")
                    : `/minhas-tarefas/${item.tarefaId}`;
                  return (
                    <li key={`${item.tipo}:${item.id}`} className="border-b border-linha last:border-b-0">
                      <Link href={href} className={`${estilos.atribuicao} flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-5 py-3 text-sm hover:bg-cabecalho`}>
                        <span className="min-w-0 wrap-anywhere">
                          <span className="block font-medium text-azul-esc">{item.nome}</span>
                          <span className="block text-[13px] text-cinza">{item.contexto}</span>
                        </span>
                        <span className="text-[13px] text-cinza">{item.rotulo}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Cartao>
        )}

        {ehCliente && (
          <Cartao titulo="O que você acessa" semMargem acao={<span className="text-[13px] text-cinza">Para mudar, fale com a Múltiplus.</span>}>
            <ul>
              <li className="border-b border-linha px-5 py-3 text-sm">
                <Link href="/portal" className="font-[family-name:var(--font-interface)] font-medium text-azul-esc hover:underline">Painel da empresa</Link>
                <span className="mt-0.5 block break-words text-cinza">
                  Projetos, progresso e prazos{unidades.length > 0 ? ` · unidades: ${unidades.map(({ nome }) => nome).join(", ")}` : ""}.
                </span>
              </li>
              {pastas.length > 0 ? pastas.map((pasta, indice) => (
                <li key={pasta.unidadeId ?? "empresa"} className={`px-5 py-3 text-sm${indice < pastas.length - 1 ? " border-b border-linha" : ""}`}>
                  <a href={pasta.url} target="_blank" rel="noopener noreferrer" className="font-[family-name:var(--font-interface)] font-medium text-azul-esc hover:underline">
                    {pastas.length === 1 ? "Pasta de documentos no Google Drive" : `${pasta.rotulo} no Google Drive`} <span aria-hidden="true">↗</span><span className="sr-only">(abre em nova aba)</span>
                  </a>
                  <span className="mt-0.5 block text-cinza">O acesso à pasta é liberado no próprio Drive, para os e-mails da diretoria.</span>
                </li>
              )) : (
                <li className="px-5 py-3 text-sm">
                  <span className="font-[family-name:var(--font-interface)] font-medium">Pasta de documentos no Google Drive</span>
                  <span className="mt-0.5 block text-cinza">Ainda não cadastrada pela Múltiplus.</span>
                </li>
              )}
            </ul>
          </Cartao>
        )}

        <Cartao
          id="avisos"
          titulo="Avisos que você recebe"
          semMargem
          acao={<span className="text-[13px] text-cinza">{ehAdministrador ? "Definidos em Configurações." : "Definidos pela administração para o seu perfil."}</span>}
        >
          <table className="w-full table-fixed text-sm">
            <caption className="sr-only">Avisos que você recebe</caption>
            <thead>
              <tr className="border-b border-linha text-left font-[family-name:var(--font-interface)] text-xs font-semibold text-cinza">
                <th scope="col" className="px-5 py-2.5">Aviso</th>
                <th scope="col" className="w-20 px-2 py-2.5 text-center sm:w-28">E-mail</th>
                {avisosRecebidos.mostraSistema && <th scope="col" className="w-20 px-2 py-2.5 pr-5 text-center sm:w-28">No sistema</th>}
              </tr>
            </thead>
            <tbody>
              {avisosRecebidos.avisos.map((aviso) => {
                const texto = (ehExterno && AVISOS_DO_EXTERNO[aviso.evento]) || aviso;
                return (
                  <tr key={aviso.evento} className="border-b border-linha last:border-b-0">
                    <th scope="row" className="px-5 py-3 text-left font-normal">
                      <span className="block break-words font-[family-name:var(--font-interface)] font-medium">{texto.rotulo}</span>
                      <span className="mt-0.5 block break-words text-xs text-cinza">{texto.descricao}</span>
                    </th>
                    <td className="px-2 py-3 text-center"><SimNao ligado={aviso.email} /></td>
                    {avisosRecebidos.mostraSistema && <td className="px-2 py-3 pr-5 text-center"><SimNao ligado={aviso.inApp} /></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {ehAdministrador
            ? <p className="border-t border-linha px-5 py-3 text-[13px] text-cinza">Para mudar, use <Link href="/configuracoes?aba=notificacoes" className="font-medium text-azul-esc hover:underline">Configurações → Notificações por perfil</Link>.</p>
            : <p className="border-t border-linha px-5 py-3 text-[13px] text-cinza">A escolha de avisos por pessoa ainda não existe: para mudar, fale com a administração.</p>}
        </Cartao>
      </div>
    </div>
  );
}

function SimNao({ ligado }: { ligado: boolean }) {
  return ligado
    ? <span className="font-medium text-verde-esc">Sim</span>
    : <span className="text-faint">Não</span>;
}
