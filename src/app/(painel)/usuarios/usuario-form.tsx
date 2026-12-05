"use client";
/**
 * Componente de interface `usuario form`. Recebe dados e callbacks de seu chamador, mantém apenas o estado necessário à interação e delega validações e persistência ao servidor.
 */

import Link from "next/link";
import { useActionState, useState } from "react";
import type { Perfil } from "@prisma/client";
import { Campo, SecaoNumerada, inputClass } from "@/ui/campo";
import { CampoTelefone } from "@/ui/campo-telefone";
import type { EmpresaDoCadastro, OpcaoAtribuicao } from "@/lib/usuarios";
import type { OpcaoPrestador } from "@/lib/prestadores";
import {
  EMPRESA_EQUIPE,
  NOVO_PRESTADOR,
  SEM_EMPRESA,
  lerEscolhaEmpresa,
  perfisDaEmpresa,
  resumoDoCadastro,
  valorEmpresaPrestador,
} from "@/lib/empresa-usuario";
import { mascararCnpj, mascararCpf } from "@/lib/formatacao";
import { botaoDiscreto, botaoPrimario } from "@/ui/botoes";
import { Trilha } from "@/ui/cartao";

export type EstadoFormularioUsuario = {
  erro?: string;
  /** Campo a destacar no formulário, para o erro aparecer junto do que precisa mudar. */
  campo?: "email" | "nome" | "cpf" | "cnpj" | "telefone" | "empresa" | "prestadorNome" | "prestadorCnpj";
};

export type AcaoFormularioUsuario = (
  estadoAnterior: EstadoFormularioUsuario,
  formData: FormData,
) => Promise<EstadoFormularioUsuario>;

const PERFIS: { valor: Perfil; rotulo: string; explicacao: string }[] = [
  {
    valor: "ADMIN",
    rotulo: "Administração",
    explicacao: "Acesso total ao sistema — sem atribuição específica.",
  },
  {
    valor: "ADMIN_INTERNO",
    rotulo: "Colaborador interno",
    explicacao: "Vê todas as tarefas e subtarefas dos projetos selecionados.",
  },
  {
    valor: "ADMIN_EXTERNO",
    rotulo: "Colaborador externo",
    explicacao: "Pessoa da empresa cliente. Vê só as tarefas atribuídas a ela e envia os comprovantes, sem visão do projeto nem de valores.",
  },
  {
    valor: "CLIENTE",
    rotulo: "Cliente",
    explicacao: "Diretoria ou contato da empresa. Vê o painel resumido dos projetos da própria empresa.",
  },
];

/** Agrupa as opções por cliente (e, nas tarefas, por projeto), como no wireframe da A2. */
function agrupar(opcoes: OpcaoAtribuicao[]): Map<string, OpcaoAtribuicao[]> {
  const grupos = new Map<string, OpcaoAtribuicao[]>();
  for (const opcao of opcoes) {
    const chave = opcao.projeto ? `${opcao.cliente} › ${opcao.projeto}` : opcao.cliente;
    grupos.set(chave, [...(grupos.get(chave) ?? []), opcao]);
  }
  return grupos;
}

function SelecaoAtribuicoes({
  opcoes,
  selecionadas,
  aoMarcar,
  vazioTexto,
}: {
  opcoes: OpcaoAtribuicao[];
  selecionadas: Set<string>;
  aoMarcar: (entidadeId: string, marcada: boolean) => void;
  vazioTexto: string;
}) {
  if (opcoes.length === 0) {
    return (
      <p className="rounded-cartao border border-linha bg-branco px-4 py-3.5 text-[14.5px] text-cinza">
        {vazioTexto}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-cartao border border-linha bg-branco px-4 py-3.5">
      {[...agrupar(opcoes)].map(([grupo, itens]) => (
        <fieldset key={grupo} className="flex flex-col gap-2">
          <legend className="font-[family-name:var(--font-interface)] text-[13px] font-semibold text-tinta">
            {grupo}
          </legend>
          {itens.map((opcao) => (
            <label key={opcao.entidadeId} className="flex items-center gap-2 text-[14.5px] text-tinta">
              <input
                type="checkbox"
                name="atribuicoes"
                value={`${opcao.entidadeTipo}:${opcao.entidadeId}`}
                checked={selecionadas.has(opcao.entidadeId)}
                onChange={(evento) => aoMarcar(opcao.entidadeId, evento.target.checked)}
                className="h-4 w-4 accent-tinta"
              />
              {opcao.nome}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

export function UsuarioForm({
  acao,
  titulo,
  rotuloEnvio,
  inicial,
  empresas,
  prestadores = [],
  pessoa,
  opcoesProjeto,
  opcoesTarefa,
  mostrarAtribuicoes = true,
}: {
  acao: AcaoFormularioUsuario;
  titulo: string;
  rotuloEnvio: string;
  inicial?: {
    nome: string;
    email: string;
    perfil: Perfil;
    cargo: string | null;
    telefone: string | null;
    cpf: string | null;
    cnpj: string | null;
    observacoes: string | null;
    /** "EQUIPE", o id do cliente, "PRESTADOR:<id>" ou, para o externo antigo, "SEM_EMPRESA". */
    empresa: string;
  };
  /** Clientes ativos que podem ser a empresa da pessoa. */
  empresas: EmpresaDoCadastro[];
  /** Prestadores de serviço ativos (e, na edição, o atual da pessoa, mesmo desativado). */
  prestadores?: OpcaoPrestador[];
  /** "Dar acesso" da ficha do cliente: a pessoa envolvida que vira externo; a empresa fica travada. */
  pessoa?: { id: string; clienteId: string; nome: string; email: string | null; telefone: string | null; cpf: string | null; cnpj: string | null };
  opcoesProjeto: OpcaoAtribuicao[];
  opcoesTarefa: OpcaoAtribuicao[];
  /** A edição usa a Tela A3 para atribuições; só a criação as traz no próprio formulário. */
  mostrarAtribuicoes?: boolean;
}) {
  const [estado, formAction, pendente] = useActionState(acao, {});
  const [empresa, setEmpresa] = useState<string>(inicial?.empresa ?? pessoa?.clienteId ?? EMPRESA_EQUIPE);
  const [perfil, setPerfil] = useState<Perfil>(inicial?.perfil ?? (pessoa ? "ADMIN_EXTERNO" : "ADMIN_INTERNO"));
  const [selecionadas, setSelecionadas] = useState<Set<string>>(() => new Set());
  const [nome, setNome] = useState(inicial?.nome ?? pessoa?.nome ?? "");
  // O "Dar acesso" da ficha preenche com os dados da pessoa envolvida; a edição, com os do usuário.
  const base = inicial ?? (pessoa ? { email: pessoa.email ?? "", telefone: pessoa.telefone, cpf: pessoa.cpf, cnpj: pessoa.cnpj, cargo: null, observacoes: null } : undefined);

  // A empresa limita os perfis (Fase 4). O perfil Cliente só aparece no cadastro novo: ele é criado na ficha do cliente.
  const tipoEmpresa = lerEscolhaEmpresa(empresa)?.tipo ?? "EQUIPE";
  const perfisPermitidos = perfisDaEmpresa(tipoEmpresa).filter((p) => p !== "CLIENTE" || !inicial);
  const ehPrestador = tipoEmpresa === "PRESTADOR" || tipoEmpresa === "NOVO_PRESTADOR";
  const nomeEmpresa = empresas.find((e) => e.id === empresa)?.nome ?? null;
  // O prestador atende qualquer cliente (decisão 2a): o passo 3 lista as tarefas de todos.
  const tarefasDaEmpresa = ehPrestador ? opcoesTarefa : opcoesTarefa.filter((opcao) => opcao.clienteId === empresa);
  const [prestadorCnpj, setPrestadorCnpj] = useState("");

  function trocarEmpresa(valor: string) {
    setEmpresa(valor);
    setSelecionadas(new Set());
    const permitidos = perfisDaEmpresa(lerEscolhaEmpresa(valor)?.tipo ?? "EQUIPE").filter((p) => p !== "CLIENTE" || !inicial);
    if (!permitidos.includes(perfil)) setPerfil(permitidos[0]);
  }

  function trocarPerfil(valor: Perfil) {
    setPerfil(valor);
    setSelecionadas(new Set());
  }

  function marcar(entidadeId: string, marcada: boolean) {
    setSelecionadas((atuais) => {
      const novas = new Set(atuais);
      if (marcada) novas.add(entidadeId);
      else novas.delete(entidadeId);
      return novas;
    });
  }

  // Detectado, não persistido: qual documento vale é dado por qual veio preenchido. Mesmo
  // princípio de `ehSegmentoCustomizado` na Sprint 2 — uma coluna `tipo` aqui seria um
  // terceiro registro da mesma informação, com chance de discordar dos outros dois.
  const [tipoPessoa, setTipoPessoa] = useState<"PESSOA" | "EMPRESA">(
    base?.cnpj ? "EMPRESA" : "PESSOA",
  );
  const [cpf, setCpf] = useState(() => (base?.cpf ? mascararCpf(base.cpf) : ""));
  const [cnpj, setCnpj] = useState(() => (base?.cnpj ? mascararCnpj(base.cnpj) : ""));

  const EXPLICACAO_PRESTADOR =
    "Pessoa de um prestador de serviço. Vê só as tarefas atribuídas a ela, de qualquer cliente, e envia os comprovantes, sem visão do projeto nem de valores.";
  const explicacaoDe = (opcao: (typeof PERFIS)[number]) =>
    opcao.valor === "ADMIN_EXTERNO" && ehPrestador ? EXPLICACAO_PRESTADOR : opcao.explicacao;
  const opcaoPerfil = PERFIS.find((p) => p.valor === perfil);
  const descricaoPerfil = opcaoPerfil ? explicacaoDe(opcaoPerfil) : undefined;

  return (
    <div className="w-full max-w-[860px]">
      <Trilha itens={[{ rotulo: "Usuários", href: "/usuarios" }, { rotulo: titulo }]} />
      <div className="mb-5">
        <h1 className="text-2xl">{titulo}</h1>
        <p className="mt-1 text-sm text-cinza">
          {inicial ? "Altere os dados de cadastro desta pessoa." : "A pessoa recebe um convite por e-mail para criar a senha."}
        </p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
        <SecaoNumerada
          numero={1}
          titulo="Quem é"
          descricao="Só nome, e-mail e empresa são obrigatórios."
        >
          <div className="grid gap-x-[18px] gap-y-3.5 sm:grid-cols-2">
            <Campo label="Nome" obrigatorio>
              <input
                name="nome"
                required
                value={nome}
                onChange={(evento) => setNome(evento.target.value)}
                autoComplete="off"
                className={inputClass}
              />
            </Campo>
            <Campo label="E-mail" obrigatorio>
              <input
                name="email"
                type="email"
                required
                defaultValue={base?.email}
                autoComplete="off"
                className={inputClass}
                aria-invalid={estado.campo === "email" || undefined}
              />
            </Campo>
            {estado.campo === "email" && estado.erro && (
              <p className="text-[14px] text-critico sm:col-span-2">{estado.erro}</p>
            )}

            <Campo label="Empresa" obrigatorio>
              <select
                name={pessoa ? undefined : "empresa"}
                value={empresa}
                onChange={(evento) => trocarEmpresa(evento.target.value)}
                disabled={!!pessoa}
                className={inputClass}
                aria-invalid={estado.campo === "empresa" || undefined}
              >
                {inicial?.empresa === SEM_EMPRESA && <option value={SEM_EMPRESA}>Sem empresa (escolha uma)</option>}
                <option value={EMPRESA_EQUIPE}>Múltiplus Ambiental (equipe)</option>
                {empresas.length > 0 && (
                  <optgroup label="Clientes">
                    {empresas.map((opcao) => (
                      <option key={opcao.id} value={opcao.id}>{opcao.nome}</option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Prestadores de serviço">
                  {prestadores.map((opcao) => (
                    <option key={opcao.id} value={valorEmpresaPrestador(opcao.id)}>
                      {opcao.ativo ? opcao.nome : `${opcao.nome} (desativado)`}
                    </option>
                  ))}
                  <option value={NOVO_PRESTADOR}>+ Novo prestador</option>
                </optgroup>
              </select>
            </Campo>
            {tipoEmpresa === "NOVO_PRESTADOR" && (
              <div className="grid gap-x-[18px] gap-y-3.5 rounded-cartao border border-linha bg-papel px-4 py-3.5 sm:col-span-2 sm:grid-cols-2">
                <p className="text-[13px] text-cinza sm:col-span-2">
                  Empresa que presta serviço à Múltiplus e atende vários clientes, como um laboratório. Fica salva para as próximas pessoas.
                </p>
                <Campo label="Nome do prestador" obrigatorio>
                  <input
                    name="prestadorNome"
                    required
                    maxLength={200}
                    autoComplete="off"
                    className={inputClass}
                    aria-invalid={estado.campo === "prestadorNome" || undefined}
                  />
                </Campo>
                <Campo label="CNPJ do prestador">
                  <input
                    name="prestadorCnpj"
                    value={prestadorCnpj}
                    onChange={(evento) => setPrestadorCnpj(mascararCnpj(evento.target.value))}
                    autoComplete="off"
                    autoCapitalize="characters"
                    placeholder="00.000.000/0000-00"
                    className={inputClass}
                    aria-invalid={estado.campo === "prestadorCnpj" || undefined}
                  />
                </Campo>
                {(estado.campo === "prestadorNome" || estado.campo === "prestadorCnpj") && estado.erro && (
                  <p className="text-[14px] text-critico sm:col-span-2">{estado.erro}</p>
                )}
              </div>
            )}
            {pessoa && (
              <>
                <input type="hidden" name="empresa" value={pessoa.clienteId} />
                <input type="hidden" name="pessoaEnvolvidaId" value={pessoa.id} />
              </>
            )}
            {estado.campo === "empresa" && estado.erro && (
              <p className="text-[14px] text-critico sm:col-span-2">{estado.erro}</p>
            )}

            <Campo label="Cargo ou função">
              <input
                name="cargo"
                defaultValue={inicial?.cargo ?? ""}
                placeholder="Bióloga, Engenheiro Ambiental, Estagiário…"
                autoComplete="off"
                className={`${inputClass} placeholder:text-cinza`}
              />
            </Campo>

            <Campo label="Telefone">
              <CampoTelefone
                name="telefone"
                defaultValue={base?.telefone ?? ""}
                autoComplete="off"
                className={inputClass}
              />
            </Campo>

            <div className="flex flex-wrap gap-4 sm:col-span-2">
              <label className="flex items-center gap-1.5 text-[14px] text-tinta">
                <input
                  type="radio"
                  name="tipoPessoa"
                  value="PESSOA"
                  checked={tipoPessoa === "PESSOA"}
                  onChange={() => setTipoPessoa("PESSOA")}
                  className="accent-tinta"
                />
                Pessoa física
              </label>
              <label className="flex items-center gap-1.5 text-[14px] text-tinta">
                <input
                  type="radio"
                  name="tipoPessoa"
                  value="EMPRESA"
                  checked={tipoPessoa === "EMPRESA"}
                  onChange={() => setTipoPessoa("EMPRESA")}
                  className="accent-tinta"
                />
                Pessoa jurídica
              </label>
            </div>

            {/* Só o campo do tipo escolhido é renderizado, então o outro nem chega ao
                servidor — é isso que impede CPF e CNPJ de virem preenchidos juntos. */}
            {tipoPessoa === "PESSOA" ? (
              <Campo label="CPF">
                <input
                  name="cpf"
                  value={cpf}
                  onChange={(evento) => setCpf(mascararCpf(evento.target.value))}
                  autoComplete="off"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  className={inputClass}
                  aria-invalid={estado.campo === "cpf" || undefined}
                />
              </Campo>
            ) : (
              <Campo label="CNPJ">
                <input
                  name="cnpj"
                  value={cnpj}
                  onChange={(evento) => setCnpj(mascararCnpj(evento.target.value))}
                  autoComplete="off"
                  autoCapitalize="characters"
                  placeholder="00.000.000/0000-00"
                  className={inputClass}
                  aria-invalid={estado.campo === "cnpj" || undefined}
                />
              </Campo>
            )}
            {(estado.campo === "cpf" || estado.campo === "cnpj") && estado.erro && (
              <p className="text-[14px] text-critico sm:col-span-2">{estado.erro}</p>
            )}

            <div className="sm:col-span-2">
              <Campo label="Observações">
                <textarea
                  name="observacoes"
                  rows={3}
                  defaultValue={inicial?.observacoes ?? ""}
                  className={`${inputClass} min-h-[84px] resize-y py-2.5`}
                />
              </Campo>
            </div>
          </div>
        </SecaoNumerada>

        <SecaoNumerada
          numero={2}
          titulo="Perfil de acesso"
          descricao="Define o que a pessoa enxerga."
        >
          <div className="grid gap-2.5 sm:grid-cols-2">
            {PERFIS.filter((opcao) => perfisPermitidos.includes(opcao.valor)).map((opcao) => (
              <label
                key={opcao.valor}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-controle border px-3.5 py-3 text-sm ${
                  perfil === opcao.valor ? "border-azul bg-azul-cl" : "border-linha-forte bg-branco hover:bg-papel"
                }`}
              >
                <input
                  type="radio"
                  name="perfil"
                  value={opcao.valor}
                  checked={perfil === opcao.valor}
                  onChange={() => trocarPerfil(opcao.valor)}
                  className="mt-0.5 accent-tinta"
                />
                <span>
                  <span className="block font-semibold text-ink">{opcao.rotulo}</span>
                  <span className="mt-0.5 block text-[13px] text-cinza">{explicacaoDe(opcao)}</span>
                </span>
              </label>
            ))}
            <p className="text-[12.5px] text-cinza sm:col-span-2">
              {tipoEmpresa === "EQUIPE"
                ? "Para pessoas de clientes ou de prestadores de serviço, escolha a empresa no passo 1."
                : "Perfis da equipe aparecem quando a empresa é a Múltiplus Ambiental."}
            </p>
          </div>
        </SecaoNumerada>

        {mostrarAtribuicoes && (
          <SecaoNumerada
            numero={3}
            titulo="O que esta pessoa acessa"
            descricao={
              perfil === "ADMIN_INTERNO"
                ? "Marque os projetos. Pode ficar em branco e ser definido depois."
                : perfil === "ADMIN_EXTERNO" && ehPrestador
                  ? "O prestador atende qualquer cliente: aparecem as tarefas de todos."
                  : perfil === "ADMIN_EXTERNO" && nomeEmpresa
                    ? `Só aparecem tarefas de ${nomeEmpresa}.`
                    : undefined
            }
          >
            {perfil === "ADMIN" ? (
              <p className="rounded-cartao border border-linha bg-branco px-4 py-3.5 text-[14.5px] text-cinza">
                A administração enxerga tudo e não recebe atribuição.
              </p>
            ) : perfil === "CLIENTE" ? (
              <p className="rounded-cartao border border-linha bg-branco px-4 py-3.5 text-[14.5px] text-cinza">
                O acesso do cliente é criado na ficha da empresa, com o e-mail do ponto de contato.{" "}
                <Link href={`/clientes/${empresa}`} className="font-medium text-azul-esc hover:underline">
                  Abrir a ficha de {nomeEmpresa ?? "cliente"}
                </Link>
              </p>
            ) : perfil === "ADMIN_INTERNO" ? (
              <SelecaoAtribuicoes
                opcoes={opcoesProjeto}
                selecionadas={selecionadas}
                aoMarcar={marcar}
                vazioTexto="Nenhum projeto cadastrado ainda. Assim que houver projetos, eles aparecem aqui para seleção."
              />
            ) : (
              <SelecaoAtribuicoes
                opcoes={tarefasDaEmpresa}
                selecionadas={selecionadas}
                aoMarcar={marcar}
                vazioTexto={
                  ehPrestador
                    ? "Nenhuma tarefa cadastrada ainda. Elas podem ser atribuídas depois, na ficha do usuário."
                    : `Nenhuma tarefa de ${nomeEmpresa ?? "esta empresa"} ainda. Elas podem ser atribuídas depois, na ficha do usuário.`
                }
              />
            )}
          </SecaoNumerada>
        )}

        {estado.erro && !estado.campo && (
          <p role="alert" className="rounded-cartao border border-critico/25 bg-critico-cl px-4 py-3 text-sm text-critico">
            {estado.erro}
          </p>
        )}

        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-cartao border border-linha bg-branco px-5 py-3.5 shadow-lg">
          <p className="mr-auto w-full text-[13.5px] sm:w-auto">
            {mostrarAtribuicoes ? (
              resumoDoCadastro({ nome, perfil, empresa: nomeEmpresa, quantidade: selecionadas.size })
            ) : (
              <>
                <b className="font-semibold">{PERFIS.find((p) => p.valor === perfil)?.rotulo}</b>
                {descricaoPerfil && <span className="text-cinza"> · {descricaoPerfil}</span>}
              </>
            )}
          </p>
          <Link href="/usuarios" className={botaoDiscreto}>
            Cancelar
          </Link>
          <button type="submit" disabled={pendente || perfil === "CLIENTE"} className={botaoPrimario}>
            {pendente ? "Salvando…" : rotuloEnvio}
          </button>
        </div>
      </form>
    </div>
  );
}
