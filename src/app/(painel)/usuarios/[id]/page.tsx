/**
 * Página da rota `src/app/(painel)/usuarios/[id]/page.tsx`. Recebe os parâmetros da URL ou da rota, valida o acesso no servidor, obtém os dados necessários e compõe a resposta visual; as regras de negócio permanecem nas funções de domínio chamadas por ela.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Perfil } from "@prisma/client";
import { exigirAcessoARota } from "@/server/auth/contexto";
import {
  buscarEmpresaDoUsuario,
  buscarUsuario,
  granularidadeDoPerfil,
  listarAtribuicoesDetalhadas,
  listarOpcoesDeAtribuicao,
  ROTULO_STATUS,
  statusAcesso,
  type AtribuicaoDetalhada,
} from "@/lib/usuarios";
import { formatarCnpj, formatarCpf, formatarTelefone } from "@/lib/formatacao";
import { descreverUltimoAcesso } from "@/lib/ultimo-acesso";
import { Etiqueta } from "@/ui/campo";
import { botaoSecundario } from "@/ui/botoes";
import { Avatar, Trilha } from "@/ui/cartao";
import { StatusPonto } from "@/ui/status-ponto";
import { BotaoRemoverAtribuicao } from "../acoes-usuario";
import { AdicionarAtribuicao } from "./adicionar-atribuicao";

const NOME_PERFIL: Record<Perfil, string> = {
  ADMIN: "Administração",
  ADMIN_INTERNO: "Colaborador interno",
  ADMIN_EXTERNO: "Colaborador externo",
  CLIENTE: "Cliente",
};

const GRANULARIDADE: Record<Perfil, string> = {
  ADMIN: "Acesso total — não recebe atribuição",
  ADMIN_INTERNO: "Atribuído por projeto (RN-005)",
  ADMIN_EXTERNO: "Atribuído por tarefa (RN-005)",
  CLIENTE: "Vinculado ao próprio cadastro",
};

/** Mesmo par rótulo/valor da tela de Detalhe do Cliente, para as duas telas se parecerem. */
function DadoCadastral({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div>
      <p className="font-[family-name:var(--font-interface)] text-[11.5px] font-medium tracking-[0.04em] text-cinza uppercase">
        {rotulo}
      </p>
      <p className="mt-1 font-[family-name:var(--font-interface)] text-[14.5px] text-tinta">
        {valor}
      </p>
    </div>
  );
}

function LinhaAtribuicao({
  atribuicao,
  usuarioId,
}: {
  atribuicao: AtribuicaoDetalhada;
  usuarioId: string;
}) {
  const automatica = atribuicao.origem === "AUTOMATICA";

  return (
    <li className="flex flex-col gap-2 border-b border-linha px-5 py-4 last:border-b-0 sm:flex-row sm:items-center sm:gap-5">
      <div className="min-w-0 flex-1">
        <p className="font-[family-name:var(--font-interface)] text-[14.5px] font-medium text-tinta">
          {atribuicao.entidadeNome ?? "(registro removido)"}
        </p>
        <p className="text-[13.5px] text-cinza">
          {atribuicao.cliente ?? "—"} · {atribuicao.entidadeTipo === "PROJETO" ? "Projeto" : "Tarefa"}
        </p>
      </div>

      <div className="shrink-0 sm:w-[230px]">
        <Etiqueta tom={automatica ? "neutro" : "positivo"}>
          {automatica ? "Automática (responsável)" : "Manual"}
        </Etiqueta>
      </div>

      <div className="shrink-0 sm:w-[210px] sm:text-right">
        {automatica ? (
          <p className="text-[13px] text-cinza">
            Para remover, troque o responsável da tarefa.
          </p>
        ) : (
          <BotaoRemoverAtribuicao usuarioId={usuarioId} atribuicaoId={atribuicao.id} />
        )}
      </div>
    </li>
  );
}

export default async function DetalheUsuarioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ atribuicoesRemovidas?: string }>;
}) {
  const { id } = await params;
  const { atribuicoesRemovidas } = await searchParams;
  const ctx = await exigirAcessoARota("/usuarios");

  const usuario = await buscarUsuario(ctx, id);
  if (!usuario) notFound();

  const granularidade = granularidadeDoPerfil(usuario.perfil);
  // O externo de cliente só recebe tarefas da própria empresa (Fase 4); sem empresa, nenhuma nova até a administração escolher uma.
  // O de prestador recebe de qualquer cliente, enquanto o prestador estiver ativo.
  const empresaDoExterno = usuario.perfil === "ADMIN_EXTERNO" ? await buscarEmpresaDoUsuario(ctx, id) : null;
  const semEmpresa = usuario.perfil === "ADMIN_EXTERNO" && !empresaDoExterno;
  const prestadorInativo = empresaDoExterno?.tipo === "PRESTADOR" && !empresaDoExterno.ativo;
  const [atribuicoes, opcoes] = await Promise.all([
    listarAtribuicoesDetalhadas(ctx, id),
    semEmpresa || prestadorInativo
      ? []
      : listarOpcoesDeAtribuicao(ctx, usuario.perfil, empresaDoExterno?.tipo === "CLIENTE" ? empresaDoExterno.clienteId : undefined),
  ]);

  const jaAtribuidos = new Set(atribuicoes.map((a) => a.entidadeId));
  const disponiveis = opcoes.filter((o) => !jaAtribuidos.has(o.entidadeId));
  const status = statusAcesso(usuario);

  return (
    <div className="w-full max-w-[1000px]">
      <Trilha itens={[{ rotulo: "Usuários", href: "/usuarios" }, { rotulo: usuario.nome }]} />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar nome={usuario.nome} tamanho={44} />
          <div className="min-w-0">
            <h1 className="break-words text-[26px]">{usuario.nome}</h1>
            <p className="mt-0.5 break-all text-sm text-cinza">{usuario.email}</p>
          </div>
        </div>
        <Link href={`/usuarios/${id}/editar`} className={botaoSecundario}>
          Editar
        </Link>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="text-sm font-medium text-ink">{NOME_PERFIL[usuario.perfil]}</span>
        <StatusPonto status={status}>{ROTULO_STATUS[status]}</StatusPonto>
        <span className="text-[13.5px] text-cinza">{GRANULARIDADE[usuario.perfil]}</span>
        {usuario.perfil === "ADMIN_EXTERNO" && (
          empresaDoExterno
            ? (
              <span className="flex flex-wrap items-center gap-2 text-[13.5px] text-cinza">
                Empresa: {empresaDoExterno.nome}
                {empresaDoExterno.tipo === "PRESTADOR" && <Etiqueta tom="neutro">Prestador</Etiqueta>}
                {prestadorInativo && <Etiqueta tom="atencao">Prestador desativado</Etiqueta>}
              </span>
            )
            : <Etiqueta tom="atencao">Sem empresa</Etiqueta>
        )}
        {/* Só a administração chega a esta página; o último acesso de outras pessoas não sai daqui. */}
        <span className="text-[13.5px] text-cinza">
          Último acesso: {descreverUltimoAcesso({ ultimoAcessoEm: usuario.ultimoAcessoEm, temSenha: usuario.senhaHash !== null })}
        </span>
      </div>

      {(usuario.cargo ||
        usuario.telefone ||
        usuario.cpf ||
        usuario.cnpj ||
        usuario.observacoes) && (
        <section className="mt-6 rounded-cartao border border-linha bg-branco px-5 py-4">
          <h2 className="text-base font-semibold">Dados de cadastro</h2>
          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {usuario.cargo && <DadoCadastral rotulo="Cargo ou função" valor={usuario.cargo} />}
            {usuario.telefone && (
              <DadoCadastral
                rotulo="Telefone"
                valor={<span className="tabular-nums">{formatarTelefone(usuario.telefone)}</span>}
              />
            )}
            {usuario.cpf && (
              <DadoCadastral
                rotulo="CPF"
                valor={<span className="tabular-nums">{formatarCpf(usuario.cpf)}</span>}
              />
            )}
            {usuario.cnpj && (
              <DadoCadastral
                rotulo="CNPJ"
                valor={<span className="tabular-nums">{formatarCnpj(usuario.cnpj)}</span>}
              />
            )}
          </div>
          {usuario.observacoes && (
            <div className="mt-5 border-t border-linha pt-4">
              <p className="font-[family-name:var(--font-interface)] text-[11.5px] font-medium tracking-[0.04em] text-cinza uppercase">
                Observações
              </p>
              <p className="mt-1.5 max-w-[70ch] text-[15px] whitespace-pre-line">
                {usuario.observacoes}
              </p>
            </div>
          )}
        </section>
      )}

      {atribuicoesRemovidas && (
        <p className="mt-5 rounded-cartao border border-ambar/25 bg-ambar-cl px-4 py-3 text-[14.5px] text-ambar">
          A troca de perfil ou de empresa removeu {atribuicoesRemovidas}{" "}
          {Number(atribuicoesRemovidas) === 1 ? "atribuição que não valia mais" : "atribuições que não valiam mais"}.
        </p>
      )}

      <section className="mt-6">
        <h2 className="text-base font-semibold">Atribuições</h2>

        {usuario.perfil === "ADMIN" ? (
          <p className="mt-4 rounded-cartao border border-linha bg-branco px-5 py-4 text-[14.5px] text-cinza">
            A administração enxerga todos os clientes, projetos e tarefas sem precisar de
            atribuição.
          </p>
        ) : (
          <>
            {atribuicoes.length === 0 ? (
              <p className="mt-4 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-4 text-[14.5px] text-ambar">
                Nenhuma atribuição — este usuário não visualiza nada ao entrar.
              </p>
            ) : (
              <ul className="mt-4 overflow-hidden rounded-cartao border border-linha bg-branco">
                {atribuicoes.map((atribuicao) => (
                  <LinhaAtribuicao key={atribuicao.id} atribuicao={atribuicao} usuarioId={id} />
                ))}
              </ul>
            )}

            {semEmpresa && (
              <p className="mt-4 rounded-cartao border border-ambar/25 bg-ambar-cl px-5 py-4 text-[14.5px] text-ambar">
                Este colaborador externo ainda não tem empresa. As atribuições atuais continuam valendo, mas uma nova só pode
                ser feita depois de escolher a empresa em{" "}
                <Link href={`/usuarios/${id}/editar`} className="font-medium underline">Editar</Link>.
              </p>
            )}

            <div className="mt-4">
              <AdicionarAtribuicao
                usuarioId={id}
                opcoes={disponiveis}
                vazioTexto={
                  granularidade === "PROJETO"
                    ? "Não há projetos disponíveis para atribuir. O módulo de Projetos entra na próxima sprint."
                    : semEmpresa
                      ? "Escolha a empresa deste colaborador para atribuir tarefas."
                      : prestadorInativo
                        ? "O prestador deste colaborador está desativado. Reative-o em Configurações para atribuir tarefas."
                        : empresaDoExterno?.tipo === "PRESTADOR"
                          ? "Não há outras tarefas para atribuir."
                          : `Não há outras tarefas de ${empresaDoExterno?.nome ?? "esta empresa"} para atribuir.`
                }
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
