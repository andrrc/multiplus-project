/**
 * Biblioteca de domínio `clientes`. Reúne funções reutilizáveis desta área; os comentários junto às funções explicam validações, decisões e efeitos específicos de cada operação.
 */
import type { Prisma } from "@prisma/client";
import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { salvarLaudoNaTransacao } from "@/lib/laudos-tecnicos";
import { validarDadosLaudo, type DadosLaudoInput } from "@/lib/validacao-laudo";
import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { normalizarCnpj } from "@/lib/cnpj";
import { normalizarCpf } from "@/lib/cpf";
import { statusPortalDoCliente } from "@/lib/status-portal-cliente";
import { enviarConviteDefinicaoSenha, type ResultadoConvite } from "@/lib/convites";
import { prisma } from "@/lib/prisma";
import { limparDadosPessoa, type DadosPessoa } from "@/lib/heranca-pessoa";
import { criarAcessoPessoaEnvolvida } from "@/lib/pessoas-envolvidas";
import { exigirClienteAtivo } from "@/lib/desativacao";
import { validarClassificacao } from "@/lib/classificacao-documento";
import { validarUrlHttp } from "@/lib/validacao-url";
import { pendenciasPessoaisPorCliente, SEM_PENDENCIAS_PESSOAIS } from "@/lib/pendencias-clientes-interno";

export type { DadosPessoa } from "@/lib/heranca-pessoa";
export { heredarDadosPontoContato } from "@/lib/heranca-pessoa";

/** RF-028/ADR-007 — item da lista de Pessoas Envolvidas, adicionado no próprio cadastro do cliente. */
export type PessoaEnvolvidaInput = {
  tipo: "PESSOA" | "EMPRESA";
  /** Pessoa: nome. Empresa/PJ envolvida: razão social. */
  nome: string;
  cpf?: string;
  cnpj?: string;
  telefone: string;
  email: string;
  /** Quando `true`, cria automaticamente um `Usuario` Colaborador Externo vinculado. */
  temAcesso: boolean;
};

type DadosComunsCliente = {
  laudoTecnico?: DadosLaudoInput;
  segmento: string;
  /** RF-002 — só usado quando `segmento` é a opção "Outro"/"Outros"; resolvido antes de chegar aqui. */
  segmentoCustomizado?: string;
  origemContato: string;
  /** RF-002a — texto livre, PF e PJ. */
  atividadePrincipal?: string;
  /** RF-002c — via API de localidades (IBGE), adicional a `endereco`. */
  estado?: string;
  municipio?: string;
  pessoasEnvolvidas: PessoaEnvolvidaInput[];
};

/** RF-001, RF-026, RF-027 — Pessoa Jurídica, com Responsável Legal e Ponto de Contato. */
export type NovoClientePJInput = DadosComunsCliente & {
  tipo: "PESSOA_JURIDICA";
  razaoSocial: string;
  cnpj: string;
  endereco?: string;
  /** RF-002b — só Pessoa Jurídica. */
  porte?: string;
  responsavelLegal: DadosPessoa;
  pontoContato: DadosPessoa & { cargo?: string };
};

/** RF-035 — Pessoa Física: a própria pessoa cadastrada é quem recebe o acesso (RF-031). */
export type NovoClientePFInput = DadosComunsCliente & {
  tipo: "PESSOA_FISICA";
  nome: string;
  cpf: string;
  rg?: string;
  endereco?: string;
  cep?: string;
  email?: string;
};

/** RF-034 — o cadastro começa pela escolha do tipo; os campos seguintes dependem dela. */
export type NovoClienteInput = NovoClientePJInput | NovoClientePFInput;

const INCLUDE_CLIENTE_COMPLETO = {
  responsavelLegal: true,
  pontoContato: true,
  pessoasEnvolvidas: true,
} as const;

/**
 * RF-028/ADR-007 — normaliza CPF/CNPJ (só o do tipo aplicável) antes de persistir.
 * `temAcesso` sempre entra `false` na criação — reflete se **existe** `Usuario`
 * vinculado, não a intenção marcada no checkbox. `criarCliente` dispara a criação real do
 * acesso depois que a transação commitar (ver comentário abaixo).
 */
function normalizarPessoaEnvolvida(pessoa: PessoaEnvolvidaInput) {
  return {
    tipo: pessoa.tipo,
    nome: pessoa.nome,
    cpf: pessoa.tipo === "PESSOA" && pessoa.cpf ? normalizarCpf(pessoa.cpf) : undefined,
    cnpj: pessoa.tipo === "EMPRESA" && pessoa.cnpj ? normalizarCnpj(pessoa.cnpj) : undefined,
    telefone: pessoa.telefone,
    email: pessoa.email,
    temAcesso: false,
  };
}

/**
 * RF-001/002/026/027/028/034/035 — cadastro completo do cliente numa única transação (app
 * role). Em seguida, fora da transação, dispara `criarAcessoPessoaEnvolvida` (role dona —
 * mesmo motivo de `criarAcessoCliente`: `tokens_acesso` não é acessível pela role de app)
 * pra cada Pessoa Envolvida cujo checkbox "é um colaborador?" veio marcado — sem isso, o
 * `Usuario`/e-mail de definição de senha nunca seriam criados pra quem marca o checkbox já
 * no cadastro inicial (só funcionaria via "criar acesso depois", RF-033).
 */
export async function criarCliente(ctx: ContextoUsuario, dados: NovoClienteInput) {
  validarDadosLaudo(dados.laudoTecnico);
  const cliente = await comContextoDeUsuario(ctx, async (tx) => {
    const comuns = {
      segmento: dados.segmento,
      origemContato: dados.origemContato,
      atividadePrincipal: dados.atividadePrincipal,
      estado: dados.estado,
      municipio: dados.municipio,
      pessoasEnvolvidas: { create: dados.pessoasEnvolvidas.map(normalizarPessoaEnvolvida) },
    };

    if (dados.tipo === "PESSOA_JURIDICA") {
      const criado = await tx.cliente.create({
        data: {
          ...comuns,
          tipo: "PESSOA_JURIDICA",
          razaoSocial: dados.razaoSocial,
          cnpj: normalizarCnpj(dados.cnpj),
          endereco: dados.endereco,
          porte: dados.porte,
          responsavelLegal: {
            create: limparDadosPessoa(dados.responsavelLegal, normalizarCpf),
          },
          pontoContato: {
            create: {
              ...limparDadosPessoa(dados.pontoContato, normalizarCpf),
              cargo: dados.pontoContato.cargo?.trim() || undefined,
            },
          },
        },
        include: INCLUDE_CLIENTE_COMPLETO,
      });
      await salvarLaudoNaTransacao(tx, ctx, criado.id, dados.laudoTecnico);
      return criado;
    }

    const criado = await tx.cliente.create({
      data: {
        ...comuns,
        tipo: "PESSOA_FISICA",
        razaoSocial: dados.nome,
        cpf: normalizarCpf(dados.cpf),
        rg: dados.rg,
        endereco: dados.endereco,
        cep: dados.cep,
        email: dados.email,
      },
      include: INCLUDE_CLIENTE_COMPLETO,
    });
    await salvarLaudoNaTransacao(tx, ctx, criado.id, dados.laudoTecnico);
    return criado;
  });

  // A ordem de `cliente.pessoasEnvolvidas` corresponde à ordem de `dados.pessoasEnvolvidas`
  // (mesmo array, uma única chamada de nested-create) — usada aqui só pra saber qual
  // checkbox veio marcado, nunca pra decidir o que persistir.
  await Promise.all(
    cliente.pessoasEnvolvidas.map((pessoaCriada, i) =>
      dados.pessoasEnvolvidas[i]?.temAcesso ? criarAcessoPessoaEnvolvida(pessoaCriada.id) : null,
    ),
  );

  return cliente;
}

/**
 * RF-003 — painel central de clientes, com busca por razão social/CNPJ/CPF/cidade +
 * filtro de cidade.
 *
 * RF-039: desativados ficam de fora por padrão. `incluirDesativados` é o toggle "Mostrar
 * desativados" da listagem — pedir por ele não dá acesso a nada: a RLS só devolve linha
 * desativada para o Administrador, então para qualquer outro perfil o parâmetro não muda
 * o resultado (ver migration 20260916110500_rls_soft_delete_cascata).
 */
export async function listarClientes(
  ctx: ContextoUsuario,
  busca?: string,
  cidade?: string,
  incluirDesativados = false,
  laudo?: "com" | "sem",
  segmento?: string,
) {
  exigirAdministradorClientes(ctx);
  if (laudo && ctx.perfil !== "ADMIN") throw new Error("RF-051: filtro de laudos restrito ao Administrador.");
  const termo = busca?.trim();
  const cnpjBusca = termo && /^[a-z0-9./-]+$/i.test(termo) ? normalizarCnpj(termo) : "";
  const digitosCpf = termo ? normalizarCpf(termo) : "";
  const idDoCliente = termo && /^\d{1,9}$/.test(termo) ? Number(termo) : null;
  const [clientes, atrasos] = await comContextoDeUsuario(ctx, (tx) => Promise.all([
    tx.cliente.findMany({
      where: {
        AND: [
          incluirDesativados ? {} : { ativo: true },
          termo
            ? {
                OR: [
                  { razaoSocial: { contains: termo, mode: "insensitive" } },
                  ...(cnpjBusca ? [{ cnpj: { contains: cnpjBusca } }] : []),
                  ...(digitosCpf ? [{ cpf: { contains: digitosCpf } }] : []),
                  { municipio: { contains: termo, mode: "insensitive" } },
                  ...(idDoCliente !== null ? [{ numeroIdentificacao: idDoCliente }] : []),
                ],
              }
            : {},
          cidade ? { municipio: cidade } : {},
          segmento ? { segmento } : {},
          laudo === "com" ? { laudoTecnico: { is: { ativo: true } } } : laudo === "sem" ? { OR: [{ laudoTecnico: { is: null } }, { laudoTecnico: { is: { ativo: false } } }] } : {},
        ],
      },
      include: {
        _count: { select: { projetos: { where: { ativo: true } } } },
        // Só para derivar a situação do portal; o hash da senha não sai desta função.
        usuarios: { where: { perfil: "CLIENTE" }, select: { ativo: true, senhaHash: true } },
      },
      orderBy: { numeroIdentificacao: "asc" },
    }),
    atrasosPorCliente(tx),
  ]));
  return clientes.map(({ usuarios, _count, ...cliente }) => ({
    ...cliente,
    projetosAtivos: _count.projetos,
    portal: statusPortalDoCliente(usuarios),
    /** Tarefas e subtarefas atrasadas do cliente (coluna "Pendências"). */
    atrasos: atrasos.get(cliente.id) ?? 0,
    emAtraso: atrasos.has(cliente.id),
  }));
}

/**
 * Quantas tarefas e subtarefas ativas, ainda abertas, com prazo anterior a hoje (dia civil de Brasília, a mesma conta
 * do semáforo) cada cliente tem. Só entram clientes com ao menos uma. Roda no contexto de quem pergunta, então o
 * colaborador só enxerga o atraso do que a RLS já mostra a ele.
 */
async function atrasosPorCliente(tx: Prisma.TransactionClient): Promise<Map<string, number>> {
  const hoje = new Date(dataDeHojeEmSaoPaulo()).toISOString().slice(0, 10);
  // Contagem no banco, uma linha por cliente. Mesmos filtros de antes: item e projeto ativos, cliente ativo, item aberto,
  // prazo vencido e fora de conferência (pedido pendente com comprovante não conta atraso: o prazo dele está parado,
  // a mesma regra de SEM_CONFERENCIA_EM_ANDAMENTO). Os status são os valores gravados no banco (@map do enum).
  // Roda no `tx` de quem pergunta, então a RLS de cada tabela continua valendo.
  const linhas = await tx.$queryRaw<Array<{ clienteId: string; atrasos: number }>>`
    SELECT itens."clienteId", count(*)::int AS atrasos
    FROM (
      SELECT p."clienteId"
      FROM "tarefas" t
      JOIN "projetos" p ON p."id" = t."projetoId" AND p."ativo"
      JOIN "clientes" c ON c."id" = p."clienteId" AND c."ativo"
      WHERE t."ativo"
        AND t."status" NOT IN ('Concluído', 'Cancelado')
        AND t."prazo" < ${hoje}::timestamp
        AND NOT EXISTS (
          SELECT 1 FROM "solicitacoes_conclusao" sc
          WHERE sc."tarefaId" = t."id" AND sc."status" = 'PENDENTE' AND sc."quantidadeArquivos" > 0
        )
      UNION ALL
      SELECT p."clienteId"
      FROM "subtarefas" s
      JOIN "tarefas" t ON t."id" = s."tarefaId" AND t."ativo"
      JOIN "projetos" p ON p."id" = t."projetoId" AND p."ativo"
      JOIN "clientes" c ON c."id" = p."clienteId" AND c."ativo"
      WHERE s."ativo"
        AND s."status" IN ('A_INICIAR', 'EM_ANDAMENTO')
        AND s."prazo" < ${hoje}::timestamp
        AND NOT EXISTS (
          SELECT 1 FROM "solicitacoes_conclusao" sc
          WHERE sc."subtarefaId" = s."id" AND sc."status" = 'PENDENTE' AND sc."quantidadeArquivos" > 0
        )
    ) itens
    GROUP BY itens."clienteId"`;
  return new Map(linhas.map((linha) => [linha.clienteId, linha.atrasos]));
}

/** Segmentos que já têm cliente ativo cadastrado, para o filtro da lista. */
export async function listarSegmentosComCliente(ctx: ContextoUsuario): Promise<string[]> {
  exigirAdministradorClientes(ctx);
  const clientes = await comContextoDeUsuario(ctx, (tx) =>
    tx.cliente.findMany({ where: { ativo: true }, distinct: ["segmento"], select: { segmento: true }, orderBy: { segmento: "asc" } }),
  );
  return clientes.map((c) => c.segmento).filter(Boolean);
}

/** RF-003 — cidades pra popular o dropdown do painel; só as que já têm cliente cadastrado. */
export async function listarCidadesComCliente(ctx: ContextoUsuario): Promise<string[]> {
  exigirAdministradorClientes(ctx);
  const clientes = await comContextoDeUsuario(ctx, (tx) =>
    tx.cliente.findMany({
      // RF-039 — cidade cujo único cliente foi desativado sai do dropdown junto.
      where: { municipio: { not: null }, ativo: true },
      distinct: ["municipio"],
      select: { municipio: true },
      orderBy: { municipio: "asc" },
    }),
  );
  return clientes.map((c) => c.municipio).filter((m): m is string => m !== null);
}

/**
 * RF-020 — leitura para exibição (Tela de Detalhe do Cliente). Usa as views
 * `responsavelLegalSeguro`/`pontoContatoSeguro` (telefone mascarado no Postgres,
 * ver migration `cadastro_clientes_rls_masking`) — nunca os models base
 * `responsavelLegal`/`pontoContato`, que só devem ser usados para escrita.
 */
export async function buscarClienteDetalheSeguro(
  ctx: ContextoUsuario,
  clienteId: string,
  incluirDesativados = false,
) {
  exigirAdministradorClientes(ctx);
  const soAtivos = incluirDesativados ? {} : { ativo: true };

  return comContextoDeUsuario(ctx, async (tx) => {
    const cliente = await tx.cliente.findUnique({ where: { id: clienteId } });
    if (!cliente) return null;

    const [responsavelLegal, pontoContato, pessoasEnvolvidas, documentos, projetos, usuarioAcesso, valorTotalProjetos] =
      await Promise.all([
        tx.responsavelLegalSeguro.findUnique({ where: { clienteId } }),
        tx.pontoContatoSeguro.findUnique({ where: { clienteId } }),
        tx.pessoaEnvolvida.findMany({
          where: { clienteId, ...soAtivos },
          orderBy: { nome: "asc" },
        }),
        tx.documento.findMany({
          where: { clienteId, ...soAtivos },
          orderBy: { criadoEm: "desc" },
        }),
        tx.projeto.findMany({
          where: { clienteId, ...soAtivos },
          select: { id: true, nome: true, status: true, ativo: true, dataPrevistaConclusao: true, unidade: { select: { nome: true } } },
          orderBy: [{ ativo: "desc" }, { nome: "asc" }],
        }),
        tx.usuario.findFirst({
          where: { clienteId, perfil: "CLIENTE" },
          select: { id: true, ativo: true, senhaHash: true, email: true },
        }),
        tx.valorProjeto.aggregate({
          where: { projeto: { clienteId, ativo: true } },
          _sum: { valorContratado: true },
        }),
      ]);

    return {
      cliente,
      responsavelLegal,
      pontoContato,
      pessoasEnvolvidas,
      documentos,
      projetos,
      usuarioAcesso: usuarioAcesso
        ? {
            id: usuarioAcesso.id,
            ativo: usuarioAcesso.ativo,
            senhaHash: usuarioAcesso.senhaHash,
            email: "email" in usuarioAcesso
              ? (usuarioAcesso as typeof usuarioAcesso & { email?: string }).email ?? null
              : null,
          }
        : null,
      valorTotalProjetos: valorTotalProjetos?._sum.valorContratado ?? null,
    };
  });
}

/**
 * Visão contextual para colaboradores: expõe o nome e a identificação do cliente e os projetos
 * em que o usuário possui acesso. Não selecione RG, endereço, CEP, e-mail, telefone,
 * pessoas envolvidas, documentos ou valores nesta função.
 */
export async function listarClientesContextuais(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") {
    throw new Error("Visão exclusiva de colaboradores.");
  }

  return comContextoDeUsuario(ctx, async (tx) => {
    const clientes = await tx.cliente.findMany({
      where: { ativo: true },
      select: {
        id: true,
        numeroIdentificacao: true,
        tipo: true,
        cnpj: true,
        cpf: true,
        razaoSocial: true,
        segmento: true,
        municipio: true,
        estado: true,
        projetos: {
          where: { ativo: true },
          select: { id: true, nome: true, status: true },
          orderBy: { nome: "asc" },
        },
      },
      orderBy: { razaoSocial: "asc" },
    });
    if (ctx.perfil === "ADMIN_EXTERNO") {
      const atrasos = await atrasosPorCliente(tx);
      return clientes.map((cliente) => ({ ...cliente, minhas: SEM_PENDENCIAS_PESSOAIS, emAtraso: atrasos.has(cliente.id) }));
    }
    const pessoais = await pendenciasPessoaisPorCliente(tx, ctx.usuarioId, clientes.map((cliente) => cliente.id));
    return clientes.map((cliente) => {
      const minhas = pessoais.get(cliente.id) ?? SEM_PENDENCIAS_PESSOAIS;
      return { ...cliente, minhas, emAtraso: minhas.atrasadas > 0 };
    });
  });
}

/** Dados cadastrais mínimos (sem RG, endereço e CEP) e documentos para o detalhe contextual do colaborador. */
export async function buscarClienteContextual(ctx: ContextoUsuario, clienteId: string) {
  if (ctx.perfil !== "ADMIN_INTERNO" && ctx.perfil !== "ADMIN_EXTERNO") {
    throw new Error("Visão exclusiva de colaboradores.");
  }

  return comContextoDeUsuario(ctx, (tx) =>
    tx.cliente.findFirst({
      where: { id: clienteId, ativo: true },
      select: {
        id: true,
        numeroIdentificacao: true,
        tipo: true,
        razaoSocial: true,
        cnpj: true,
        cpf: true,
        municipio: true,
        estado: true,
        atividadePrincipal: true,
        porte: true,
        segmento: true,
        origemContato: true,
        documentos: {
          where: { ativo: true },
          select: { id: true, nome: true, link: true },
          orderBy: { criadoEm: "desc" },
        },
        projetos: {
          where: { ativo: true },
          select: { id: true, nome: true, status: true, dataPrevistaConclusao: true },
          orderBy: { nome: "asc" },
        },
      },
    }),
  );
}

export type AtualizarClientePJInput = {
  laudoTecnico?: DadosLaudoInput;
  tipo: "PESSOA_JURIDICA";
  razaoSocial: string;
  endereco?: string;
  segmento: string;
  segmentoCustomizado?: string;
  origemContato: string;
  atividadePrincipal?: string;
  estado?: string;
  municipio?: string;
  porte?: string;
  responsavelLegal: DadosPessoa;
  pontoContato: DadosPessoa & { cargo?: string };
};

export type AtualizarClientePFInput = {
  laudoTecnico?: DadosLaudoInput;
  tipo: "PESSOA_FISICA";
  nome: string;
  rg?: string;
  endereco?: string;
  cep?: string;
  municipio?: string;
  estado?: string;
  atividadePrincipal?: string;
  email?: string;
  segmento: string;
  segmentoCustomizado?: string;
  origemContato: string;
};

export type AtualizarClienteInput = AtualizarClientePJInput | AtualizarClientePFInput;

/**
 * Edição do cadastro (CNPJ/CPF não são editáveis — são o identificador do cliente, PJ ou
 * PF). Pessoas do Operacional e Documentos têm gestão própria (adicionar/remover na tela
 * de detalhe), não fazem parte desta edição — ver PDD, wireframe de Detalhe do Cliente.
 */
export async function atualizarCliente(
  ctx: ContextoUsuario,
  clienteId: string,
  dados: AtualizarClienteInput,
) {
  // RF-039 — cliente desativado é somente leitura. A RLS sozinha não cobre este caso:
  // `clientes_write` precisa aceitar UPDATE em cliente desativado, senão não haveria como
  // reativá-lo.
  await exigirClienteAtivo(ctx, clienteId);
  validarDadosLaudo(dados.laudoTecnico);

  return comContextoDeUsuario(ctx, async (tx) => {
    await salvarLaudoNaTransacao(tx, ctx, clienteId, dados.laudoTecnico);
    if (dados.tipo === "PESSOA_JURIDICA") {
      const responsavelLegal = limparDadosPessoa(dados.responsavelLegal, normalizarCpf);
      const pontoContato = {
        ...limparDadosPessoa(dados.pontoContato, normalizarCpf),
        cargo: dados.pontoContato.cargo?.trim() || undefined,
      };
      return tx.cliente.update({
        where: { id: clienteId },
        data: {
          razaoSocial: dados.razaoSocial,
          endereco: dados.endereco,
          segmento: dados.segmento,
          origemContato: dados.origemContato,
          atividadePrincipal: dados.atividadePrincipal,
          estado: dados.estado,
          municipio: dados.municipio,
          porte: dados.porte,
          responsavelLegal: { upsert: { create: responsavelLegal, update: responsavelLegal } },
          pontoContato: { upsert: { create: pontoContato, update: pontoContato } },
        },
        include: { responsavelLegal: true, pontoContato: true },
      });
    }

    return tx.cliente.update({
      where: { id: clienteId },
      data: {
        razaoSocial: dados.nome,
        rg: dados.rg,
        endereco: dados.endereco,
        cep: dados.cep,
        municipio: dados.municipio,
        estado: dados.estado,
        atividadePrincipal: dados.atividadePrincipal,
        email: dados.email,
        segmento: dados.segmento,
        origemContato: dados.origemContato,
      },
      include: { responsavelLegal: true, pontoContato: true },
    });
  });
}

/**
 * Leitura para a tela de edição — só ADMIN chega aqui (rota protegida), e é quem
 * também escreve o cadastro, então usa as tabelas base (telefone real, não mascarado
 * pela view — mascarar aqui impediria editar o próprio campo).
 */
export async function buscarClienteParaEdicao(ctx: ContextoUsuario, clienteId: string) {
  exigirAdministradorClientes(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const cliente = await tx.cliente.findUnique({ where: { id: clienteId } });
    if (!cliente) return null;

    const [responsavelLegal, pontoContato] = await Promise.all([
      tx.responsavelLegal.findUnique({ where: { clienteId } }),
      tx.pontoContato.findUnique({ where: { clienteId } }),
    ]);

    return { cliente, responsavelLegal, pontoContato };
  });
}

function exigirAdministradorClientes(ctx: ContextoUsuario): void {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
}

/** RF-013 — vincula um link de documento (Google Drive) ao cliente. */
export async function adicionarDocumento(
  ctx: ContextoUsuario,
  clienteId: string,
  nome: string,
  link: string,
  classificacao: string = "PENDENTE",
) {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita à administração.");
  const url = validarUrlHttp(link);
  return comContextoDeUsuario(ctx, (tx) => tx.documento.create({ data: { clienteId, nome, link: url, classificacao: validarClassificacao(classificacao) } }));
}

export async function classificarDocumentos(ctx: ContextoUsuario, clienteId: string, ids: string[], valor: string) {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita à administração.");
  const classificacao = validarClassificacao(valor);
  const selecionados = [...new Set(ids)];
  if (!selecionados.length) throw new Error("Selecione ao menos um documento.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const alterados = await tx.documento.updateMany({
      where: { clienteId, id: { in: selecionados } }, data: { classificacao },
    });
    if (alterados.count !== selecionados.length) throw new Error("Selecione apenas documentos deste cliente.");
    return alterados.count;
  });
}

export type ResultadoCriarAcesso =
  | { sucesso: true; convite: ResultadoConvite; link: string }
  | { sucesso: false; motivo: "sem_email" | "ja_existe" | "cliente_desativado" };

/**
 * RF-031 — cria o login do cliente e reaproveita o fluxo de onboarding da Sprint 1
 * (RF-030): link de definição de senha por e-mail. Pessoa Jurídica: destinatário é o
 * Ponto de Contato. Pessoa Física: destinatário é a própria pessoa cadastrada, sem
 * intermediário. Criação de `Usuario` só é permitida pela role dona (`usuarios_write` é
 * ADMIN-only via RLS, mas quem chama esta função já roda pré-autorizado como ADMIN).
 */
export async function criarAcessoCliente(clienteId: string): Promise<ResultadoCriarAcesso> {
  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!cliente) return { sucesso: false, motivo: "sem_email" };

  // RF-039 — cliente desativado é somente leitura, e criar acesso é a escrita mais visível
  // que existe aqui: nasce um Usuario e sai um e-mail de definição de senha. A checagem mora
  // nesta função, e não só na Server Action, porque ela roda na role dona (`usuarios_write`
  // é ADMIN-only via RLS, mas quem chama já vem pré-autorizado) — a RLS não barraria.
  if (!cliente.ativo) return { sucesso: false, motivo: "cliente_desativado" };

  let nome: string;
  let email: string;

  if (cliente.tipo === "PESSOA_JURIDICA") {
    const pontoContato = await prisma.pontoContato.findUnique({ where: { clienteId } });
    if (!pontoContato?.nome || !pontoContato.email) return { sucesso: false, motivo: "sem_email" };
    nome = pontoContato.nome;
    email = pontoContato.email;
  } else {
    if (!cliente.email) return { sucesso: false, motivo: "sem_email" };
    nome = cliente.razaoSocial;
    email = cliente.email;
  }

  const existente = await prisma.usuario.findUnique({ where: { email } });
  if (existente) return { sucesso: false, motivo: "ja_existe" };

  const usuario = await prisma.usuario.create({
    data: { nome, email, perfil: "CLIENTE", clienteId },
  });

  const { convite, link } = await enviarConviteDefinicaoSenha(usuario, "CLIENTE", {
    incluirLink: true,
  });

  return { sucesso: true, convite, link };
}

export type ResultadoReenvioAcessoCliente =
  | {
      sucesso: true;
      convite: ResultadoConvite;
      link: string;
      destinatario: string;
    }
  | {
      sucesso: false;
      motivo:
        | "sem_permissao"
        | "cliente_nao_encontrado"
        | "cliente_desativado"
        | "acesso_nao_encontrado"
        | "acesso_bloqueado"
        | "ja_ativado";
    };

/**
 * RF-031 — reemite o convite apenas para a conta CLIENTE pendente vinculada à ficha.
 * Roda na role dona, então a autorização ADMIN e a validação do vínculo são explícitas
 * aqui, além da checagem na Server Action.
 */
export async function reenviarConviteAcessoCliente(
  ctx: ContextoUsuario,
  clienteId: string,
): Promise<ResultadoReenvioAcessoCliente> {
  if (ctx.perfil !== "ADMIN") return { sucesso: false, motivo: "sem_permissao" };

  const cliente = await prisma.cliente.findUnique({
    where: { id: clienteId },
    select: { id: true, ativo: true },
  });
  if (!cliente) return { sucesso: false, motivo: "cliente_nao_encontrado" };
  if (!cliente.ativo) return { sucesso: false, motivo: "cliente_desativado" };

  const usuario = await prisma.usuario.findFirst({
    where: { clienteId: cliente.id, perfil: "CLIENTE" },
    select: { id: true, nome: true, email: true, ativo: true, senhaHash: true },
  });
  if (!usuario) return { sucesso: false, motivo: "acesso_nao_encontrado" };
  if (!usuario.ativo) return { sucesso: false, motivo: "acesso_bloqueado" };
  if (usuario.senhaHash) return { sucesso: false, motivo: "ja_ativado" };

  const { convite, link } = await enviarConviteDefinicaoSenha(usuario, "CLIENTE", {
    incluirLink: true,
  });
  return { sucesso: true, convite, link, destinatario: usuario.email };
}

/**
 * RF-029 — bloqueio/desbloqueio de acesso do cliente reaproveita `usuarios.ativo`. Roda na role dona, então o vínculo
 * com o cliente e a situação dele são conferidos aqui: desbloquear com o cliente desativado é recusado, e bloquear ou
 * desbloquear à mão tira a marca da desativação (docs/analises/desativar-cliente-bloquear-acessos.md, decisão 3).
 */
export async function definirAcessoClienteAtivo(
  clienteId: string,
  usuarioId: string,
  ativo: boolean,
): Promise<{ sucesso: true } | { sucesso: false; motivo: "acesso_nao_encontrado" | "cliente_desativado" }> {
  const usuario = await prisma.usuario.findFirst({
    where: { id: usuarioId, clienteId, perfil: "CLIENTE" },
    select: { cliente: { select: { ativo: true } } },
  });
  if (!usuario) return { sucesso: false, motivo: "acesso_nao_encontrado" };
  if (ativo && usuario.cliente?.ativo === false) return { sucesso: false, motivo: "cliente_desativado" };
  // Bloquear troca a versão da sessão: o cookie antigo não volta a valer quando o acesso é desbloqueado.
  await prisma.usuario.update({
    where: { id: usuarioId },
    data: { ativo, bloqueadoComCliente: false, ...(ativo ? {} : { versaoSessao: { increment: 1 } }) },
  });
  return { sucesso: true };
}
