/**
 * Biblioteca de domínio `usuarios`. Reúne funções reutilizáveis desta área; os comentários junto às funções explicam validações, decisões e efeitos específicos de cada operação.
 */
import type { EntidadeTipo, Perfil, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { dispararNotificacaoAtribuicaoRecebida } from "@/lib/notificacoes";
import { enviarConviteDefinicaoSenha, type ResultadoConvite } from "@/lib/convites";
import { linkDefinirSenha } from "@/lib/email";
import { criarTokenAcesso } from "@/lib/tokens";
import { validarEmail } from "@/lib/validacao";
import { normalizarCpf, validarCpf } from "@/lib/cpf";
import { normalizarCnpj, validarCnpj } from "@/lib/cnpj";
import { hashSenha, verificarSenha } from "@/lib/senha";
import { validarPoliticaSenha } from "@/lib/politica-senha";
import { formatarTelefone, validarTelefoneCelular } from "@/lib/formatacao";
import { perfilPermitidoNaEmpresa, situacaoDoExterno, type EscolhaEmpresa } from "@/lib/empresa-usuario";
import { limparDadosPrestador, validarDadosPrestador, type DadosPrestador } from "@/lib/prestadores-regras";
import { conferirDuplicidadePrestador } from "@/lib/prestadores";

/**
 * RF-040 — status de acesso exibido na Tela A1. Derivado, não persistido: "pendente" é
 * exatamente "existe usuário mas ele nunca definiu senha", e "desativado" é o `ativo`
 * que já existia desde a Sprint 1 (RF-029). Uma coluna a mais só criaria a chance de ela
 * discordar dos dois campos que realmente decidem se a pessoa entra no sistema.
 */
export type StatusAcesso = "ATIVO" | "PENDENTE" | "DESATIVADO";

export function statusAcesso(usuario: {
  ativo: boolean;
  senhaHash: string | null;
}): StatusAcesso {
  if (!usuario.ativo) return "DESATIVADO";
  return usuario.senhaHash ? "ATIVO" : "PENDENTE";
}

export const ROTULO_STATUS: Record<StatusAcesso, string> = {
  ATIVO: "Ativo",
  PENDENTE: "Pendente de ativação",
  DESATIVADO: "Desativado",
};

/**
 * RN-005 — a granularidade da atribuição é consequência do perfil, não uma escolha à
 * parte: Colaborador Interno enxerga por projeto, Externo por tarefa, e o Administrador
 * enxerga tudo sem precisar de atribuição nenhuma. `null` = perfil que não recebe
 * atribuição.
 */
export function granularidadeDoPerfil(perfil: Perfil): EntidadeTipo | null {
  if (perfil === "ADMIN_INTERNO") return "PROJETO";
  if (perfil === "ADMIN_EXTERNO") return "TAREFA";
  return null;
}

/**
 * RF-040 — a Tela A1 lista quem trabalha no sistema. O perfil CLIENTE fica de fora: ele
 * não é usuário interno, nasce e morre pelo cadastro do cliente (RF-031/RF-029), e
 * misturá-lo aqui faria a Talita gerir o mesmo acesso por dois caminhos diferentes.
 */
const PERFIS_INTERNOS: Perfil[] = ["ADMIN", "ADMIN_INTERNO", "ADMIN_EXTERNO"];

/** Empresa mostrada para a equipe da Múltiplus na lista de Usuários. */
export const EMPRESA_DA_EQUIPE = "Múltiplus Ambiental";

export type FiltrosUsuarios = {
  busca?: string;
  perfil?: Perfil;
  incluirDesativados?: boolean;
  /** Inclui os acessos de cliente (perfil CLIENTE), só para leitura; sem isso a lista é só da equipe. */
  incluirClientes?: boolean;
};

export type UsuarioDaListagem = {
  id: string;
  nome: string;
  email: string;
  cargo: string | null;
  perfil: Perfil;
  ativo: boolean;
  status: StatusAcesso;
  totalAtribuicoes: number;
  /** ADR-005/ADR-007 — Pessoa Envolvida que originou este acesso (RF-028/RF-033), se houver. */
  origemPessoaEnvolvida: { nome: string; cliente: string } | null;
  /** Empresa da pessoa: a Múltiplus para a equipe, o cliente para o portal e para pessoas envolvidas, ou o prestador de serviço. */
  empresa: string | null;
  /** A empresa é um prestador de serviço (etiqueta "Prestador" na lista). */
  prestador: boolean;
  /** Cadastro do cliente, para os acessos do perfil CLIENTE. */
  clienteId: string | null;
  /** Último login bem-sucedido; nulo se nunca entrou ou entrou antes de o registro existir. */
  ultimoAcessoEm: Date | null;
  /** Já definiu a senha; separa "Ainda não acessou" de "Sem registro" quando falta a data. */
  temSenha: boolean;
};

/**
 * RF-040 / RN-007 — listagem de usuários. Restrita ao Administrador tanto aqui quanto na
 * política `usuarios_select` (que devolve, para qualquer outro perfil, só a própria
 * linha). Os dois níveis são propositais: se um dia esta função for chamada de um lugar
 * novo sem a guarda da Server Action, o banco continua recusando.
 */
export async function listarUsuarios(
  ctx: ContextoUsuario,
  filtros: FiltrosUsuarios = {},
): Promise<UsuarioDaListagem[]> {
  if (ctx.perfil !== "ADMIN") return [];

  // O filtro por perfil só estreita o recorte, nunca o amplia: pedir `perfil: "CLIENTE"`
  // aqui devolve vazio em vez de listar os acessos de cliente, que são geridos pelo
  // cadastro do cliente (RF-029/RF-031) e não por esta tela.
  const perfisPermitidos: Perfil[] = filtros.incluirClientes ? [...PERFIS_INTERNOS, "CLIENTE"] : PERFIS_INTERNOS;
  const perfilFiltrado =
    filtros.perfil && perfisPermitidos.includes(filtros.perfil) ? filtros.perfil : undefined;
  if (filtros.perfil && !perfilFiltrado) return [];

  const usuarios = await comContextoDeUsuario(ctx, (tx) =>
    tx.usuario.findMany({
      where: {
        perfil: perfilFiltrado ? perfilFiltrado : { in: perfisPermitidos },
        ...(filtros.incluirDesativados ? {} : { ativo: true }),
        ...(filtros.busca
          ? {
              OR: [
                { nome: { contains: filtros.busca, mode: "insensitive" as const } },
                { email: { contains: filtros.busca, mode: "insensitive" as const } },
                { cargo: { contains: filtros.busca, mode: "insensitive" as const } },
                { cliente: { razaoSocial: { contains: filtros.busca, mode: "insensitive" as const } } },
                { pessoaEnvolvida: { cliente: { razaoSocial: { contains: filtros.busca, mode: "insensitive" as const } } } },
                { prestador: { nome: { contains: filtros.busca, mode: "insensitive" as const } } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        nome: true,
        email: true,
        cargo: true,
        perfil: true,
        ativo: true,
        senhaHash: true,
        ultimoAcessoEm: true,
        clienteId: true,
        cliente: { select: { razaoSocial: true } },
        _count: { select: { atribuicoes: true } },
        pessoaEnvolvida: { select: { nome: true, cliente: { select: { razaoSocial: true } } } },
        prestador: { select: { nome: true } },
      },
      orderBy: { nome: "asc" },
    }),
  );

  return usuarios.map((u) => ({
    id: u.id,
    nome: u.nome,
    email: u.email,
    cargo: u.cargo,
    perfil: u.perfil,
    ativo: u.ativo,
    status: statusAcesso(u),
    totalAtribuicoes: u._count.atribuicoes,
    origemPessoaEnvolvida: u.pessoaEnvolvida
      ? { nome: u.pessoaEnvolvida.nome, cliente: u.pessoaEnvolvida.cliente.razaoSocial }
      : null,
    empresa: u.perfil === "CLIENTE"
      ? u.cliente?.razaoSocial ?? null
      : u.pessoaEnvolvida?.cliente.razaoSocial ?? u.prestador?.nome ?? (u.perfil === "ADMIN_EXTERNO" ? null : EMPRESA_DA_EQUIPE),
    prestador: u.prestador !== null,
    clienteId: u.clienteId,
    ultimoAcessoEm: u.ultimoAcessoEm,
    temSenha: u.senhaHash !== null,
  }));
}

export async function buscarUsuario(ctx: ContextoUsuario, usuarioId: string) {
  if (ctx.perfil !== "ADMIN" && ctx.usuarioId !== usuarioId) return null;
  return comContextoDeUsuario(ctx, (tx) =>
    tx.usuario.findUnique({ where: { id: usuarioId } }),
  );
}

export type EmpresaDoExterno =
  | { tipo: "CLIENTE"; clienteId: string; nome: string }
  | { tipo: "PRESTADOR"; prestadorId: string; nome: string; ativo: boolean };

/** Empresa do externo: o cliente da pessoa envolvida dele ou o prestador de serviço; `null` para a equipe ou o externo sem empresa. */
export async function buscarEmpresaDoUsuario(ctx: ContextoUsuario, usuarioId: string): Promise<EmpresaDoExterno | null> {
  if (ctx.perfil !== "ADMIN") return null;
  const usuario = await comContextoDeUsuario(ctx, (tx) =>
    tx.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        pessoaEnvolvida: { select: { cliente: { select: { id: true, razaoSocial: true } } } },
        prestador: { select: { id: true, nome: true, ativo: true } },
      },
    }),
  );
  const cliente = usuario?.pessoaEnvolvida?.cliente;
  if (cliente) return { tipo: "CLIENTE", clienteId: cliente.id, nome: cliente.razaoSocial };
  const prestador = usuario?.prestador;
  return prestador ? { tipo: "PRESTADOR", prestadorId: prestador.id, nome: prestador.nome, ativo: prestador.ativo } : null;
}

export type EmpresaDoCadastro = { id: string; nome: string };

/** Clientes ativos que podem ser escolhidos como empresa no cadastro, em ordem alfabética. */
export async function listarEmpresasDoCadastro(ctx: ContextoUsuario): Promise<EmpresaDoCadastro[]> {
  if (ctx.perfil !== "ADMIN") return [];
  const clientes = await comContextoDeUsuario(ctx, (tx) =>
    tx.cliente.findMany({ where: { ativo: true }, select: { id: true, razaoSocial: true }, orderBy: { razaoSocial: "asc" } }),
  );
  return clientes.map((c) => ({ id: c.id, nome: c.razaoSocial }));
}

/** "Dar acesso" da ficha do cliente: a pessoa envolvida ativa, ainda sem acesso, que vai virar colaborador externo. */
export async function buscarPessoaParaAcesso(ctx: ContextoUsuario, pessoaEnvolvidaId: string) {
  if (ctx.perfil !== "ADMIN") return null;
  return comContextoDeUsuario(ctx, (tx) =>
    tx.pessoaEnvolvida.findFirst({
      where: { id: pessoaEnvolvidaId, ativo: true, usuario: null, cliente: { ativo: true } },
      select: { id: true, clienteId: true, nome: true, email: true, telefone: true, cpf: true, cnpj: true },
    }),
  );
}

export type AtribuicaoInput = { entidadeTipo: EntidadeTipo; entidadeId: string };

/**
 * RF-030/RF-040 — dados de cadastro, todos opcionais. Campo em branco vira `undefined`
 * (NULL no banco), nunca string vazia persistida — mesmo tratamento que `limparDadosPessoa`
 * dá aos campos do cliente (RF-002d).
 *
 * `cpf` e `cnpj` são mutuamente exclusivos na prática (a pessoa é PF ou PJ), mas nada no
 * banco impede os dois: a checagem fica aqui, onde dá para explicar o motivo em português.
 */
export type DadosCadastraisUsuario = {
  cargo?: string;
  telefone?: string;
  cpf?: string;
  cnpj?: string;
  observacoes?: string;
};

export type NovoUsuarioInput = {
  nome: string;
  email: string;
  perfil: Perfil;
  atribuicoes: AtribuicaoInput[];
  /**
   * Empresa escolhida no passo 1 (Fase 4): a equipe da Múltiplus, um cliente ou um prestador de serviço. Para o externo de cliente, é
   * o cliente da pessoa envolvida.
   */
  empresa: EscolhaEmpresa;
  /** Com a empresa "+ Novo prestador": o prestador gravado junto com a conta (decisão 3a). */
  novoPrestador?: DadosPrestador;
  /** "Dar acesso" da ficha do cliente: a pessoa envolvida que vira este externo, em vez de criar outra. */
  pessoaEnvolvidaId?: string;
} & DadosCadastraisUsuario;

export type MotivoRecusaUsuario =
  | "sem_permissao"
  | "nome_obrigatorio"
  | "email_invalido"
  | "email_duplicado"
  | "perfil_invalido"
  | "atribuicao_incompativel"
  | "cpf_invalido"
  | "cnpj_invalido"
  | "cpf_e_cnpj"
  | "telefone_invalido"
  | "empresa_invalida"
  | "perfil_fora_da_empresa"
  | "atribuicao_de_outra_empresa"
  | "pessoa_invalida"
  | "responsavel_em_outra_empresa"
  | "prestador_invalido"
  | "prestador_nome_obrigatorio"
  | "prestador_cnpj_invalido"
  | "prestador_nome_duplicado"
  | "prestador_cnpj_duplicado"
  | "nao_encontrado";

/**
 * RF-030/RF-040 — normaliza os dados de cadastro para persistir: em branco vira
 * `undefined`, e CPF/CNPJ saem sem máscara, prontos para gravar.
 */
function limparDadosCadastrais(dados: DadosCadastraisUsuario) {
  const cpf = dados.cpf?.trim();
  const cnpj = dados.cnpj?.trim();

  return {
    cargo: dados.cargo?.trim() || undefined,
    telefone: dados.telefone?.trim() || undefined,
    cpf: cpf ? normalizarCpf(cpf) : undefined,
    cnpj: cnpj ? normalizarCnpj(cnpj) : undefined,
    observacoes: dados.observacoes?.trim() || undefined,
  };
}

/** Só valida o que foi preenchido (RF-002d) — os campos são todos opcionais. */
function validarDadosCadastrais(dados: DadosCadastraisUsuario): MotivoRecusaUsuario | null {
  const cpf = dados.cpf?.trim();
  const cnpj = dados.cnpj?.trim();

  // A pessoa é PF ou PJ, não as duas. Aceitar os dois deixaria a tela de detalhe sem saber
  // qual documento mostrar, e a edição sem saber qual campo pré-selecionar.
  if (cpf && cnpj) return "cpf_e_cnpj";
  if (dados.telefone?.trim() && !validarTelefoneCelular(dados.telefone)) return "telefone_invalido";
  if (cpf && !validarCpf(cpf)) return "cpf_invalido";
  if (cnpj && !validarCnpj(cnpj)) return "cnpj_invalido";
  return null;
}

export type ResultadoCriarUsuario =
  | { sucesso: true; usuarioId: string; convite: ResultadoConvite }
  | { sucesso: false; motivo: MotivoRecusaUsuario };

/** Valida o que não depende do banco — reusado na criação e na edição. */
function validarDadosUsuario(
  dados: Pick<NovoUsuarioInput, "nome" | "email" | "perfil" | "atribuicoes"> &
    DadosCadastraisUsuario,
): MotivoRecusaUsuario | null {
  if (!dados.nome.trim()) return "nome_obrigatorio";
  if (!validarEmail(dados.email)) return "email_invalido";
  if (!PERFIS_INTERNOS.includes(dados.perfil)) return "perfil_invalido";

  const erroCadastral = validarDadosCadastrais(dados);
  if (erroCadastral) return erroCadastral;

  // RN-005 — atribuir uma tarefa a um Colaborador Interno (ou um projeto a um Externo)
  // não é só inconsistente na tela: a RLS resolve o acesso pela granularidade do perfil,
  // então a linha existiria sem dar acesso nenhum, e a Tela A1 contaria uma atribuição
  // que não serve pra nada.
  const granularidade = granularidadeDoPerfil(dados.perfil);
  if (granularidade === null && dados.atribuicoes.length > 0) return "atribuicao_incompativel";
  if (granularidade && dados.atribuicoes.some((a) => a.entidadeTipo !== granularidade)) {
    return "atribuicao_incompativel";
  }
  return null;
}

/** Cliente ativo escolhido como empresa. Desativado não recebe pessoas novas (RF-039). */
async function clienteAtivo(clienteId: string): Promise<boolean> {
  return (await prisma.cliente.count({ where: { id: clienteId, ativo: true } })) > 0;
}

/** Alguma das tarefas não é de projeto do cliente (ou não existe): o externo só recebe tarefas da própria empresa. */
async function haTarefaForaDoCliente(tarefaIds: string[], clienteId: string): Promise<boolean> {
  const ids = [...new Set(tarefaIds)];
  if (ids.length === 0) return false;
  return (await prisma.tarefa.count({ where: { id: { in: ids }, projeto: { clienteId } } })) !== ids.length;
}

/** Prestador ativo escolhido como empresa. Desativado não recebe pessoas novas (decisão 4a). */
async function prestadorAtivo(prestadorId: string): Promise<boolean> {
  return (await prisma.prestador.count({ where: { id: prestadorId, ativo: true } })) > 0;
}

/** Motivo de recusa do "+ Novo prestador", no vocabulário do cadastro de usuário. */
async function validarNovoPrestador(dados: DadosPrestador | undefined): Promise<MotivoRecusaUsuario | null> {
  if (!dados) return "prestador_nome_obrigatorio";
  const erro = validarDadosPrestador(dados);
  if (erro === "nome_obrigatorio" || erro === "nome_longo") return "prestador_nome_obrigatorio";
  if (erro === "cnpj_invalido") return "prestador_cnpj_invalido";
  const duplicado = await conferirDuplicidadePrestador(prisma, limparDadosPrestador(dados));
  if (duplicado === "nome_duplicado") return "prestador_nome_duplicado";
  if (duplicado === "cnpj_duplicado") return "prestador_cnpj_duplicado";
  return null;
}

/** Pessoa envolvida ativa do cliente, com o mesmo e-mail e ainda sem acesso: é reaproveitada em vez de duplicada. */
function pessoaSemAcessoComEmail(db: Prisma.TransactionClient, clienteId: string, email: string) {
  return db.pessoaEnvolvida.findFirst({
    where: { clienteId, ativo: true, usuario: null, email: { equals: email, mode: "insensitive" } },
    select: { id: true, email: true },
    orderBy: { criadoEm: "asc" },
  });
}

/** Pessoa envolvida criada junto com o externo, com os dados do formulário (PJ quando veio CNPJ). */
function dadosDaNovaPessoa(clienteId: string, nome: string, email: string, cadastrais: ReturnType<typeof limparDadosCadastrais>) {
  return {
    clienteId,
    tipo: cadastrais.cnpj ? ("EMPRESA" as const) : ("PESSOA" as const),
    nome: nome.trim(),
    email,
    telefone: cadastrais.telefone ?? null,
    cpf: cadastrais.cnpj ? null : cadastrais.cpf ?? null,
    cnpj: cadastrais.cnpj ?? null,
    temAcesso: true,
  };
}

/**
 * RF-030 / RF-040 / RF-041 — cria o usuário interno, grava as atribuições e dispara o
 * convite de definição de senha.
 *
 * Roda na role dona porque `tokens_acesso` não é acessível pela role de aplicação; por
 * isso a checagem de perfil aqui não é redundância decorativa, é a única barreira neste
 * caminho (mesmo padrão já usado por `criarAcessoCliente`). As atribuições, essas sim,
 * passam pela role de aplicação e pela política `atribuicoes_write` (ADMIN-only).
 */
export async function criarUsuarioInterno(
  ctx: ContextoUsuario,
  dados: NovoUsuarioInput,
): Promise<ResultadoCriarUsuario> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  const erro = validarDadosUsuario(dados);
  if (erro) return { sucesso: false, motivo: erro };
  // Fase 4: a empresa vem antes do perfil e limita os perfis. O perfil Cliente nunca chega aqui (já recusado acima): ele é criado
  // na ficha do cliente (decisão 4a).
  if (dados.empresa.tipo === "SEM_EMPRESA") return { sucesso: false, motivo: "empresa_invalida" };
  if (!perfilPermitidoNaEmpresa(dados.perfil, dados.empresa)) return { sucesso: false, motivo: "perfil_fora_da_empresa" };
  if (dados.empresa.tipo !== "CLIENTE" && dados.pessoaEnvolvidaId) return { sucesso: false, motivo: "pessoa_invalida" };

  const email = dados.email.trim().toLowerCase();
  const existente = await prisma.usuario.findUnique({ where: { email } });
  if (existente) return { sucesso: false, motivo: "email_duplicado" };

  const clienteId = dados.empresa.tipo === "CLIENTE" ? dados.empresa.clienteId : null;
  let pessoa: { id: string; email: string | null } | null = null;
  if (clienteId) {
    if (!(await clienteAtivo(clienteId))) return { sucesso: false, motivo: "empresa_invalida" };
    const tarefas = dados.atribuicoes.filter((a) => a.entidadeTipo === "TAREFA").map((a) => a.entidadeId);
    if (await haTarefaForaDoCliente(tarefas, clienteId)) return { sucesso: false, motivo: "atribuicao_de_outra_empresa" };
    pessoa = dados.pessoaEnvolvidaId
      ? await prisma.pessoaEnvolvida.findFirst({
          where: { id: dados.pessoaEnvolvidaId, clienteId, ativo: true, usuario: null },
          select: { id: true, email: true },
        })
      : await pessoaSemAcessoComEmail(prisma, clienteId, email);
    if (dados.pessoaEnvolvidaId && !pessoa) return { sucesso: false, motivo: "pessoa_invalida" };
  }
  // O externo de prestador recebe tarefas de qualquer cliente (decisão 2a) e não ganha pessoa envolvida.
  if (dados.empresa.tipo === "PRESTADOR" && !(await prestadorAtivo(dados.empresa.prestadorId))) {
    return { sucesso: false, motivo: "prestador_invalido" };
  }
  if (dados.empresa.tipo === "NOVO_PRESTADOR") {
    const erroPrestador = await validarNovoPrestador(dados.novoPrestador);
    if (erroPrestador) return { sucesso: false, motivo: erroPrestador };
  }

  const cadastrais = limparDadosCadastrais(dados);
  // O externo nasce ligado a uma pessoa envolvida do cliente (decisão 1a): a que veio do "Dar acesso" da ficha, uma já cadastrada
  // com o mesmo e-mail e sem acesso, ou uma nova. Usuário e pessoa são gravados juntos.
  const usuario = await prisma.$transaction(async (tx) => {
    let pessoaEnvolvidaId: string | undefined;
    if (clienteId) {
      pessoaEnvolvidaId = pessoa
        ? (await tx.pessoaEnvolvida.update({ where: { id: pessoa.id }, data: { temAcesso: true, ...(pessoa.email ? {} : { email }) } })).id
        : (await tx.pessoaEnvolvida.create({ data: dadosDaNovaPessoa(clienteId, dados.nome, email, cadastrais) })).id;
    }
    const prestadorId = dados.empresa.tipo === "PRESTADOR"
      ? dados.empresa.prestadorId
      : dados.empresa.tipo === "NOVO_PRESTADOR" && dados.novoPrestador
        ? (await tx.prestador.create({ data: limparDadosPrestador(dados.novoPrestador), select: { id: true } })).id
        : undefined;
    return tx.usuario.create({
      data: { nome: dados.nome.trim(), email, perfil: dados.perfil, ...cadastrais, pessoaEnvolvidaId, prestadorId },
    });
  });

  if (dados.atribuicoes.length > 0) {
    await comContextoDeUsuario(ctx, (tx) =>
      tx.atribuicao.createMany({
        data: dados.atribuicoes.map((a) => ({ usuarioId: usuario.id, ...a })),
        skipDuplicates: true,
      }),
    );
  }

  const convite = await enviarConviteDefinicaoSenha(usuario, "USUARIO_INTERNO");
  for (const atribuicao of new Map(dados.atribuicoes.map((item) => [`${item.entidadeTipo}:${item.entidadeId}`, item])).values()) {
    void dispararNotificacaoAtribuicaoRecebida(usuario.id, atribuicao.entidadeTipo, atribuicao.entidadeId);
  }
  return { sucesso: true, usuarioId: usuario.id, convite };
}

export type AtualizarUsuarioInput = {
  nome: string;
  email: string;
  perfil: Perfil;
  /** Empresa do passo 1. "Sem empresa" só vale para o externo antigo que ainda não tem uma (decisão 3a). */
  empresa: EscolhaEmpresa;
  /** Com a empresa "+ Novo prestador": o prestador gravado junto com a alteração. */
  novoPrestador?: DadosPrestador;
} & DadosCadastraisUsuario;

export type ResultadoAtualizarUsuario =
  | { sucesso: true; atribuicoesRemovidas: number }
  | { sucesso: false; motivo: MotivoRecusaUsuario };

/**
 * RF-040 — edição do usuário pelo Administrador (inclusive o e-mail, que o próprio dono
 * não altera — RF-042).
 *
 * Trocar o perfil troca a granularidade da atribuição (RN-005), então as atribuições da
 * granularidade antiga são removidas: mantê-las deixaria linhas que a RLS nunca honra,
 * fazendo a Tela A1 anunciar um acesso que não existe. O retorno diz quantas saíram, para
 * a tela poder avisar em vez de fazer isso em silêncio.
 */
export async function atualizarUsuario(
  ctx: ContextoUsuario,
  usuarioId: string,
  dados: AtualizarUsuarioInput,
): Promise<ResultadoAtualizarUsuario> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  const erro = validarDadosUsuario({ ...dados, atribuicoes: [] });
  if (erro) return { sucesso: false, motivo: erro };
  if (!perfilPermitidoNaEmpresa(dados.perfil, dados.empresa)) return { sucesso: false, motivo: "perfil_fora_da_empresa" };

  const email = dados.email.trim().toLowerCase();
  const donoDoEmail = await prisma.usuario.findUnique({ where: { email } });
  if (donoDoEmail && donoDoEmail.id !== usuarioId) {
    return { sucesso: false, motivo: "email_duplicado" };
  }

  const atual = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { perfil: true, pessoaEnvolvidaId: true, prestadorId: true, pessoaEnvolvida: { select: { clienteId: true } } },
  });
  if (!atual) return { sucesso: false, motivo: "nao_encontrado" };
  // "Sem empresa" só mantém o externo antigo como está; ninguém passa a ficar sem empresa.
  if (dados.empresa.tipo === "SEM_EMPRESA" && (atual.perfil !== "ADMIN_EXTERNO" || atual.pessoaEnvolvidaId || atual.prestadorId)) {
    return { sucesso: false, motivo: "empresa_invalida" };
  }
  // Prestador: manter o atual vale mesmo desativado; passar para outro exige um ativo.
  if (dados.empresa.tipo === "PRESTADOR" && dados.empresa.prestadorId !== atual.prestadorId && !(await prestadorAtivo(dados.empresa.prestadorId))) {
    return { sucesso: false, motivo: "prestador_invalido" };
  }
  if (dados.empresa.tipo === "NOVO_PRESTADOR") {
    const erroPrestador = await validarNovoPrestador(dados.novoPrestador);
    if (erroPrestador) return { sucesso: false, motivo: erroPrestador };
  }
  // Virar prestador mantém as atribuições (o prestador atende qualquer cliente) e deixa a pessoa envolvida antiga sem acesso.
  const viraPrestador = dados.perfil === "ADMIN_EXTERNO" && (dados.empresa.tipo === "PRESTADOR" || dados.empresa.tipo === "NOVO_PRESTADOR");

  // Decisão 5a: trocar a empresa (ou virar externo) liga a pessoa a outra pessoa envolvida e tira as atribuições de fora dela. Quem
  // ainda é responsável direto por item de outra empresa precisa trocar de responsável antes, senão continuaria vendo esses itens.
  const novoCliente = dados.empresa.tipo === "CLIENTE" ? dados.empresa.clienteId : null;
  const trocaDeEmpresa = dados.perfil === "ADMIN_EXTERNO" && novoCliente !== null && novoCliente !== (atual.pessoaEnvolvida?.clienteId ?? null);
  let pessoaReaproveitada: { id: string; email: string | null } | null = null;
  if (trocaDeEmpresa && novoCliente) {
    if (!(await clienteAtivo(novoCliente))) return { sucesso: false, motivo: "empresa_invalida" };
    const [tarefas, subtarefas] = await Promise.all([
      prisma.tarefa.count({ where: { responsavelUsuarioId: usuarioId, projeto: { clienteId: { not: novoCliente } } } }),
      prisma.subtarefa.count({ where: { atribuidoAUsuarioId: usuarioId, tarefa: { projeto: { clienteId: { not: novoCliente } } } } }),
    ]);
    if (tarefas + subtarefas > 0) return { sucesso: false, motivo: "responsavel_em_outra_empresa" };
    pessoaReaproveitada = await pessoaSemAcessoComEmail(prisma, novoCliente, email);
  }
  const deixaAPessoa = atual.pessoaEnvolvidaId !== null && (dados.perfil !== "ADMIN_EXTERNO" || trocaDeEmpresa || viraPrestador);

  const granularidade = granularidadeDoPerfil(dados.perfil);
  const cadastrais = limparDadosCadastrais(dados);

  const atribuicoesRemovidas = await comContextoDeUsuario(ctx, async (tx) => {
    // A pessoa envolvida antiga não é apagada (RF-039): só deixa de ter acesso.
    if (deixaAPessoa && atual.pessoaEnvolvidaId) {
      await tx.usuario.update({ where: { id: usuarioId }, data: { pessoaEnvolvidaId: null } });
      await tx.pessoaEnvolvida.updateMany({ where: { id: atual.pessoaEnvolvidaId }, data: { temAcesso: false } });
    }
    let novaPessoaId: string | undefined;
    if (trocaDeEmpresa && novoCliente) {
      novaPessoaId = pessoaReaproveitada
        ? (await tx.pessoaEnvolvida.update({
            where: { id: pessoaReaproveitada.id },
            data: { temAcesso: true, ...(pessoaReaproveitada.email ? {} : { email }) },
          })).id
        : (await tx.pessoaEnvolvida.create({ data: dadosDaNovaPessoa(novoCliente, dados.nome, email, cadastrais) })).id;
    }
    // Só o externo de prestador fica com prestador; qualquer outra empresa limpa a coluna na mesma gravação (restrição do banco).
    const prestadorId = !viraPrestador
      ? dados.empresa.tipo === "SEM_EMPRESA" ? undefined : null
      : dados.empresa.tipo === "PRESTADOR"
        ? dados.empresa.prestadorId
        : (await tx.prestador.create({ data: limparDadosPrestador(dados.novoPrestador!), select: { id: true } })).id;

    await tx.usuario.update({
      where: { id: usuarioId },
      data: {
        nome: dados.nome.trim(),
        email,
        perfil: dados.perfil,
        ...(novaPessoaId ? { pessoaEnvolvidaId: novaPessoaId } : {}),
        ...(prestadorId !== undefined ? { prestadorId } : {}),
        // `?? null` e não `undefined`: apagar o conteúdo de um campo no formulário precisa
        // limpar a coluna, e `undefined` faria o Prisma ignorar o campo, mantendo o valor
        // antigo — o campo voltaria preenchido depois de a pessoa apagá-lo e salvar.
        ...Object.fromEntries(
          Object.entries(limparDadosCadastrais(dados)).map(([campo, valor]) => [
            campo,
            valor ?? null,
          ]),
        ),
      },
    });

    const { count } = await tx.atribuicao.deleteMany({
      where: {
        usuarioId,
        ...(granularidade ? { entidadeTipo: { not: granularidade } } : {}),
      },
    });
    // O externo de cliente fica só com as tarefas dele; o de prestador mantém todas.
    if (dados.perfil !== "ADMIN_EXTERNO" || !novoCliente) return count;
    const tarefasAtribuidas = await tx.atribuicao.findMany({ where: { usuarioId, entidadeTipo: "TAREFA" }, select: { entidadeId: true } });
    const daEmpresa = new Set((await tx.tarefa.findMany({
      where: { id: { in: tarefasAtribuidas.map((a) => a.entidadeId) }, projeto: { clienteId: novoCliente } },
      select: { id: true },
    })).map((t) => t.id));
    const fora = tarefasAtribuidas.map((a) => a.entidadeId).filter((id) => !daEmpresa.has(id));
    if (fora.length === 0) return count;
    const removidas = await tx.atribuicao.deleteMany({ where: { usuarioId, entidadeTipo: "TAREFA", entidadeId: { in: fora } } });
    return count + removidas.count;
  });

  return { sucesso: true, atribuicoesRemovidas };
}

/**
 * RF-040 — "Reenviar convite" da Tela A1. Emite um token novo em vez de reenviar o
 * anterior: o link antigo pode já ter expirado, e reaproveitá-lo tornaria o botão
 * inconsistente justamente no caso em que ele mais é usado.
 */
export type ResultadoReenvio =
  | { sucesso: true; convite: ResultadoConvite }
  | { sucesso: false; motivo: "sem_permissao" | "nao_encontrado" | "ja_ativou" | "desativado" };

export async function reenviarConvite(
  ctx: ContextoUsuario,
  usuarioId: string,
): Promise<ResultadoReenvio> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!usuario) return { sucesso: false, motivo: "nao_encontrado" };
  if (!usuario.ativo) return { sucesso: false, motivo: "desativado" };
  if (usuario.senhaHash) return { sucesso: false, motivo: "ja_ativou" };

  const convite = await enviarConviteDefinicaoSenha(usuario, "USUARIO_INTERNO");
  return { sucesso: true, convite };
}

/**
 * Gera um convite para compartilhamento manual sem tentar disparar e-mail. O token em texto
 * puro só cruza a resposta desta ação e não é persistido; o banco guarda unicamente o hash.
 */
export type ResultadoLinkConvite =
  | { sucesso: true; link: string }
  | { sucesso: false; motivo: "sem_permissao" | "nao_encontrado" | "ja_ativou" | "desativado" };

export async function gerarLinkConvite(
  ctx: ContextoUsuario,
  usuarioId: string,
): Promise<ResultadoLinkConvite> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!usuario) return { sucesso: false, motivo: "nao_encontrado" };
  if (!usuario.ativo) return { sucesso: false, motivo: "desativado" };
  if (usuario.senhaHash) return { sucesso: false, motivo: "ja_ativou" };

  const token = await criarTokenAcesso(usuario.id, "DEFINIR_SENHA");
  return { sucesso: true, link: linkDefinirSenha(token) };
}

// ============================================================================
// Atribuições — Tela A3 (RF-041)
// ============================================================================

export type OrigemAtribuicao = "MANUAL" | "AUTOMATICA";

export type AtribuicaoDetalhada = {
  id: string;
  entidadeTipo: EntidadeTipo;
  entidadeId: string;
  /** Nome do projeto ou da tarefa. `null` quando a entidade referenciada já não existe. */
  entidadeNome: string | null;
  cliente: string | null;
  origem: OrigemAtribuicao;
};

/**
 * RF-041 / RN-006 — atribuições de um usuário, com a origem de cada uma.
 *
 * A origem é **derivada**, não guardada numa coluna: é "automática" quando a atribuição é
 * de tarefa e o responsável daquela tarefa é justamente a Pessoa Envolvida deste usuário —
 * que é exatamente a condição que faz `definirResponsavelTarefa` criar e remover a linha
 * (src/lib/tarefas.ts). Uma coluna `origem` seria um segundo registro da mesma verdade,
 * com chance de divergir dela; derivar mantém uma fonte só.
 *
 * Efeito colateral aceito: uma atribuição criada à mão para uma tarefa cuja responsável já
 * é aquela mesma pessoa aparece como automática. O resultado prático é o correto — remover
 * essa linha sem trocar o responsável faria a RN-006 recriá-la na próxima alteração.
 */
export async function listarAtribuicoesDetalhadas(
  ctx: ContextoUsuario,
  usuarioId: string,
): Promise<AtribuicaoDetalhada[]> {
  if (ctx.perfil !== "ADMIN" && ctx.usuarioId !== usuarioId) return [];

  return comContextoDeUsuario(ctx, async (tx) => {
    const usuario = await tx.usuario.findUnique({
      where: { id: usuarioId },
      select: { pessoaEnvolvidaId: true },
    });
    if (!usuario) return [];

    const atribuicoes = await tx.atribuicao.findMany({
      where: { usuarioId },
      orderBy: { criadoEm: "asc" },
    });

    const idsProjeto = atribuicoes.filter((a) => a.entidadeTipo === "PROJETO").map((a) => a.entidadeId);
    const idsTarefa = atribuicoes.filter((a) => a.entidadeTipo === "TAREFA").map((a) => a.entidadeId);

    const [projetos, tarefas] = await Promise.all([
      idsProjeto.length
        ? tx.projeto.findMany({
            where: { id: { in: idsProjeto } },
            select: { id: true, nome: true, cliente: { select: { razaoSocial: true } } },
          })
        : [],
      idsTarefa.length
        ? tx.tarefa.findMany({
            where: { id: { in: idsTarefa } },
            select: {
              id: true,
              nome: true,
              responsavelId: true,
              projeto: { select: { cliente: { select: { razaoSocial: true } } } },
            },
          })
        : [],
    ]);

    const porProjeto = new Map(projetos.map((p) => [p.id, p]));
    const porTarefa = new Map(tarefas.map((t) => [t.id, t]));

    return atribuicoes.map((a): AtribuicaoDetalhada => {
      if (a.entidadeTipo === "PROJETO") {
        const projeto = porProjeto.get(a.entidadeId);
        return {
          id: a.id,
          entidadeTipo: a.entidadeTipo,
          entidadeId: a.entidadeId,
          entidadeNome: projeto?.nome ?? null,
          cliente: projeto?.cliente.razaoSocial ?? null,
          origem: "MANUAL",
        };
      }

      const tarefa = porTarefa.get(a.entidadeId);
      // Os dois lados precisam existir antes de comparar: `pessoaEnvolvidaId` e
      // `responsavelId` são nulos com frequência, e em SQL — como já custou uma correção
      // na trigger da RN-004 — dois nulos não são "iguais", mas em JS `null === null` é
      // verdadeiro, o que marcaria como automática toda atribuição de um usuário sem
      // Pessoa Envolvida numa tarefa sem responsável.
      const automatica =
        usuario.pessoaEnvolvidaId != null &&
        tarefa?.responsavelId != null &&
        tarefa.responsavelId === usuario.pessoaEnvolvidaId;

      return {
        id: a.id,
        entidadeTipo: a.entidadeTipo,
        entidadeId: a.entidadeId,
        entidadeNome: tarefa?.nome ?? null,
        cliente: tarefa?.projeto.cliente.razaoSocial ?? null,
        origem: automatica ? "AUTOMATICA" : "MANUAL",
      };
    });
  });
}

export type OpcaoAtribuicao = {
  entidadeTipo: EntidadeTipo;
  entidadeId: string;
  nome: string;
  /** Usado para agrupar as opções por cliente na Tela A2. */
  cliente: string;
  /** Para o formulário mostrar ao externo só as tarefas da empresa escolhida. */
  clienteId: string;
  /** Só para TAREFA — o PDD agrupa as tarefas por cliente > projeto. */
  projeto?: string;
};

/**
 * RF-041 — o que existe para atribuir, conforme a granularidade do perfil (RN-005).
 *
 * Na Sprint 3 as duas listas vêm vazias na prática: Projeto e Tarefa existem no schema
 * desde a Sprint 1 (esqueleto de RLS), mas o CRUD deles é da Sprint 4. A seção da Tela A2
 * fica estruturalmente pronta e passa a funcionar sozinha quando houver o que listar —
 * daí o estado vazio ser texto explicativo, e não um erro.
 */
export async function listarOpcoesDeAtribuicao(
  ctx: ContextoUsuario,
  perfil: Perfil,
  /** Só as tarefas deste cliente: a empresa do externo (Fase 4). */
  clienteId?: string,
): Promise<OpcaoAtribuicao[]> {
  if (ctx.perfil !== "ADMIN") return [];

  const granularidade = granularidadeDoPerfil(perfil);
  if (granularidade === null) return [];

  return comContextoDeUsuario(ctx, async (tx) => {
    if (granularidade === "PROJETO") {
      const projetos = await tx.projeto.findMany({
        where: { cliente: { ativo: true } },
        select: { id: true, nome: true, cliente: { select: { id: true, razaoSocial: true } } },
        orderBy: { nome: "asc" },
      });
      return projetos.map((p) => ({
        entidadeTipo: "PROJETO" as const,
        entidadeId: p.id,
        nome: p.nome,
        cliente: p.cliente.razaoSocial,
        clienteId: p.cliente.id,
      }));
    }

    const tarefas = await tx.tarefa.findMany({
      where: { projeto: { cliente: { ativo: true }, ...(clienteId ? { clienteId } : {}) } },
      select: {
        id: true,
        nome: true,
        projeto: { select: { nome: true, cliente: { select: { id: true, razaoSocial: true } } } },
      },
      orderBy: { nome: "asc" },
    });
    return tarefas.map((t) => ({
      entidadeTipo: "TAREFA" as const,
      entidadeId: t.id,
      nome: t.nome,
      cliente: t.projeto.cliente.razaoSocial,
      clienteId: t.projeto.cliente.id,
      projeto: t.projeto.nome,
    }));
  });
}

export type ResultadoAtribuicao =
  | { sucesso: true }
  | {
      sucesso: false;
      motivo:
        | "sem_permissao"
        | "nao_encontrado"
        | "incompativel_com_perfil"
        | "automatica"
        | "sem_empresa"
        | "outra_empresa"
        | "prestador_inativo";
    };

/** RF-041 — vincula manualmente um usuário a um projeto (Interno) ou a uma tarefa (Externo). */
export async function adicionarAtribuicao(
  ctx: ContextoUsuario,
  usuarioId: string,
  entrada: AtribuicaoInput,
): Promise<ResultadoAtribuicao> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  const usuario = await comContextoDeUsuario(ctx, (tx) =>
    tx.usuario.findUnique({
      where: { id: usuarioId },
      select: { perfil: true, pessoaEnvolvida: { select: { clienteId: true } }, prestador: { select: { ativo: true } } },
    }),
  );
  if (!usuario) return { sucesso: false, motivo: "nao_encontrado" };

  if (granularidadeDoPerfil(usuario.perfil) !== entrada.entidadeTipo) {
    return { sucesso: false, motivo: "incompativel_com_perfil" };
  }

  // Fase 4: o externo de cliente só recebe tarefas da própria empresa; sem empresa, nenhuma nova (decisão 3a). O de prestador recebe de
  // qualquer cliente, enquanto o prestador estiver ativo. O gatilho do banco confere de novo o externo de cliente.
  if (entrada.entidadeTipo === "TAREFA") {
    const tarefa = await comContextoDeUsuario(ctx, (tx) =>
      tx.tarefa.findUnique({ where: { id: entrada.entidadeId }, select: { projeto: { select: { clienteId: true } } } }),
    );
    if (!tarefa) return { sucesso: false, motivo: "nao_encontrado" };
    const situacao = situacaoDoExterno(usuario.pessoaEnvolvida?.clienteId, tarefa.projeto.clienteId, usuario.prestador);
    if (situacao !== "ok") return { sucesso: false, motivo: situacao };
  }

  const { count } = await comContextoDeUsuario(ctx, (tx) =>
    tx.atribuicao.createMany({
      data: [{ usuarioId, ...entrada }],
      skipDuplicates: true,
    }),
  );
  if (count > 0) void dispararNotificacaoAtribuicaoRecebida(usuarioId, entrada.entidadeTipo, entrada.entidadeId);
  return { sucesso: true };
}

/**
 * RF-041 / RN-006 — remove uma atribuição manual. Atribuição automática é recusada aqui,
 * não só escondida na tela: ela é consequência de quem é o responsável da tarefa, e apagar
 * a linha sem trocar o responsável só faria a RN-006 recriá-la.
 */
export async function removerAtribuicao(
  ctx: ContextoUsuario,
  atribuicaoId: string,
): Promise<ResultadoAtribuicao> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  const atribuicao = await comContextoDeUsuario(ctx, (tx) =>
    tx.atribuicao.findUnique({ where: { id: atribuicaoId }, select: { usuarioId: true } }),
  );
  if (!atribuicao) return { sucesso: false, motivo: "nao_encontrado" };

  const detalhadas = await listarAtribuicoesDetalhadas(ctx, atribuicao.usuarioId);
  const alvo = detalhadas.find((a) => a.id === atribuicaoId);
  if (alvo?.origem === "AUTOMATICA") return { sucesso: false, motivo: "automatica" };

  await comContextoDeUsuario(ctx, (tx) =>
    tx.atribuicao.deleteMany({ where: { id: atribuicaoId } }),
  );
  return { sucesso: true };
}

// ============================================================================
// Meu Perfil — Tela A6 (RF-042)
// ============================================================================

type ResultadoDadosPerfil =
  | { sucesso: true }
  | { sucesso: false; motivo: "nome_obrigatorio" | "telefone_invalido" | "nao_atualizado" };

type ResultadoSenha =
  | { sucesso: true }
  | { sucesso: false; motivo: "senha_atual_incorreta" | "senha_fraca" | "sem_senha" };

/** RF-042 — grava as alterações na própria conta por uma função de banco restrita a nome e telefone. */
export async function atualizarMeusDados(
  ctx: ContextoUsuario,
  dados: { nome?: string; telefone?: string },
): Promise<ResultadoDadosPerfil> {
  const nome = dados.nome?.trim();
  const telefone = dados.telefone?.trim();
  if (nome === "") return { sucesso: false, motivo: "nome_obrigatorio" };
  if (telefone && !validarTelefoneCelular(telefone)) return { sucesso: false, motivo: "telefone_invalido" };

  const telefoneFormatado = telefone ? formatarTelefone(telefone) : telefone;
  const [alteracao] = await comContextoDeUsuario(ctx, (tx) =>
    tx.$queryRaw<{ salvou: boolean }[]>`
      SELECT public.atualizar_meus_dados(${nome ?? null}::text, ${telefoneFormatado ?? null}::text) AS salvou
    `,
  );
  return alteracao?.salvou ? { sucesso: true } : { sucesso: false, motivo: "nao_atualizado" };
}

/**
 * RF-042 — troca de senha pelo próprio usuário, exigindo a senha atual. Roda na role dona
 * porque `senhaHash` é lido e reescrito fora de qualquer contexto de RLS útil (o usuário
 * só mexe na própria linha, identificada pela sessão).
 */
export async function alterarMinhaSenha(
  ctx: ContextoUsuario,
  senhaAtual: string,
  senhaNova: string,
): Promise<ResultadoSenha> {
  const usuario = await prisma.usuario.findUnique({ where: { id: ctx.usuarioId } });
  if (!usuario?.senhaHash) return { sucesso: false, motivo: "sem_senha" };

  const confere = await verificarSenha(senhaAtual, usuario.senhaHash);
  if (!confere) return { sucesso: false, motivo: "senha_atual_incorreta" };

  if (validarPoliticaSenha(senhaNova)) return { sucesso: false, motivo: "senha_fraca" };

  const alterados = await prisma.usuario.updateMany({
    where: { id: ctx.usuarioId, ativo: true, senhaHash: usuario.senhaHash },
    data: { senhaHash: await hashSenha(senhaNova), versaoSessao: { increment: 1 } },
  });
  if (alterados.count !== 1) return { sucesso: false, motivo: "senha_atual_incorreta" };
  return { sucesso: true };
}
