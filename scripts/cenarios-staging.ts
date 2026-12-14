/**
 * Dados fictícios para testar o máximo de cenários no staging (pedido do André em 10/12/2026).
 *
 *   npx tsx scripts/cenarios-staging.ts popular     cria uma rodada nova (ou reimprime os links da rodada ativa)
 *   npx tsx scripts/cenarios-staging.ts desativar   desativa tudo que os cenários criaram (nada é apagado, RF-039)
 *
 * No CI ele roda por `ops/cenarios-staging.sh`, disparado por um commit com [cenarios-staging] (veja docs/funcionalidades/deploy.md).
 *
 * Só roda com CENARIOS_CONFIRMAR=staging, para não ser executado por engano em outro banco. Usa a role dona
 * (DATABASE_URL), como o seed: o RLS não se aplica, mas os gatilhos do domínio continuam valendo.
 *
 * Como reconhecer os dados: clientes, projetos e prestador começam com "[Cenário]"; os usuários têm e-mail
 * `cenario-r<rodada>-<papel>@exemplo.invalid`. O domínio `.invalid` é reservado (RFC 2606) e o `enviarEmail`
 * não manda nada para ele, então a régua de avisos não gera e-mail para estes usuários.
 *
 * As datas são relativas ao dia em que o script roda: "atrasada", "vence hoje" e "vence em breve" saem certas.
 * Para atualizar as datas, desative e popule de novo (cria a rodada seguinte).
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";

const prisma = new PrismaClient();
const PREFIXO = "[Cenário]";
const DOMINIO = "exemplo.invalid";
const PADRAO_EMAIL = /^cenario-r(\d+)-/;

// ---------- utilidades ----------

const hoje = (() => {
  const agora = new Date();
  return new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate()));
})();
/** Dia relativo a hoje, à meia-noite UTC (o sistema guarda prazos assim). */
const dia = (n: number) => new Date(hoje.getTime() + n * 86_400_000);
/** Momento relativo a agora, para histórico e comentários (horas no passado). */
const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000);

function digitoVerificador(base: number[], pesos: number[]) {
  const soma = base.reduce((total, d, i) => total + d * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}
function cnpjValido() {
  const base = [...Array.from({ length: 8 }, () => Math.floor(Math.random() * 10)), 0, 0, 0, 1];
  const d1 = digitoVerificador(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digitoVerificador([...base, d1], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return [...base, d1, d2].join("");
}
function cpfValido() {
  const base = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const d1 = digitoVerificador(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digitoVerificador([...base, d1], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return [...base, d1, d2].join("");
}

async function linkDefinirSenha(usuarioId: string) {
  const token = randomBytes(32).toString("hex");
  await prisma.tokenAcesso.create({
    data: {
      usuarioId,
      tipo: "DEFINIR_SENHA",
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiraEm: new Date(Date.now() + 7 * 86_400_000),
    },
  });
  return `${process.env.AUTH_URL ?? "http://localhost:3000"}/definir-senha?token=${token}`;
}

async function rodadas() {
  const usuarios = await prisma.usuario.findMany({
    where: { email: { startsWith: "cenario-r", endsWith: `@${DOMINIO}` } },
    select: { id: true, nome: true, email: true, perfil: true, ativo: true, senhaHash: true, cargo: true },
    orderBy: { criadoEm: "asc" },
  });
  const numero = (email: string) => Number(PADRAO_EMAIL.exec(email)?.[1] ?? 0);
  return { usuarios, numero, maior: usuarios.reduce((m, u) => Math.max(m, numero(u.email)), 0) };
}

/**
 * O log do GitHub Actions é público (repositório público): um link de definir senha ali entregaria a conta a qualquer um.
 * Por isso os links só saem com CENARIOS_IMPRIMIR_LINKS=1 (uso local). No staging, a administração gera o link pelas
 * telas de convite que já existem (Usuários → "Gerar link de acesso"; ficha do cliente → "Reenviar convite").
 */
async function imprimirAcessos(usuarios: { id: string; nome: string; email: string; perfil: string; cargo: string | null; senhaHash: string | null }[]) {
  const comLinks = process.env.CENARIOS_IMPRIMIR_LINKS === "1";
  console.log(comLinks
    ? "\nAcessos dos cenários (cada link define a senha e vale por 7 dias):\n"
    : '\nUsuários dos cenários. Para entrar como um deles: equipe em Usuários → "Gerar link de acesso"; cliente na ficha do cliente → "Reenviar convite", que mostra o link.\n');
  for (const u of usuarios) {
    const situacao = u.senhaHash ? "já tem senha" : "sem senha ainda";
    console.log(`- ${u.nome} (${u.perfil}${u.cargo ? `, ${u.cargo}` : ""}) <${u.email}>, ${situacao}`);
    if (comLinks) console.log(`  ${await linkDefinirSenha(u.id)}`);
  }
  console.log("");
}

// ---------- popular ----------

async function popular() {
  const { usuarios, numero, maior } = await rodadas();
  const ativos = usuarios.filter((u) => u.ativo && numero(u.email) === maior);
  if (maior > 0 && ativos.length > 0) {
    console.log(`A rodada ${maior} dos cenários está ativa: nada foi criado. Para recriar com datas novas, rode "desativar" e depois "popular".`);
    await imprimirAcessos(ativos);
    return;
  }

  const r = maior + 1;
  const email = (papel: string) => `cenario-r${r}-${papel}@${DOMINIO}`;
  console.log(`Criando a rodada ${r} dos cenários (datas a partir de ${hoje.toISOString().slice(0, 10)})...`);

  // Tudo numa transação: se um passo falhar, nada da rodada fica pela metade.
  const equipe = await prisma.$transaction(async (db) => {
    // ---- equipe ----
    const prestador = await db.prestador.create({ data: { nome: `${PREFIXO} Ambiental Campo Serviços Ltda`, cnpj: cnpjValido() } });
    const admin = await db.usuario.create({ data: { nome: "Bianca Rocha", email: email("admin"), perfil: "ADMIN", cargo: "Coordenação (cenário)", telefone: "(42) 99999-0001" } });
    // A transação age como a administração dos cenários: os gatilhos de decisão (RN-007) exigem o decisor na sessão,
    // e o histórico automático registra o nome dela em vez de "Sistema".
    await db.$executeRaw`SELECT set_config('app.usuario_id', ${admin.id}, true), set_config('app.perfil', 'ADMIN', true)`;
    // Solicitação nasce pendente (RN-007) e só depois recebe a decisão.
    const solicitacaoDecidida = async (
      dados: Prisma.SolicitacaoConclusaoUncheckedCreateInput,
      decisao: { status: "APROVADA" | "REJEITADA"; decididoEm: Date; comentarioDecisao?: string },
    ) => {
      const criada = await db.solicitacaoConclusao.create({ data: dados });
      await db.solicitacaoConclusao.update({ where: { id: criada.id }, data: { ...decisao, decididoPorId: admin.id, decididoPorNome: admin.nome } });
    };
    const interno = await db.usuario.create({ data: { nome: "Caio Menezes", email: email("interno"), perfil: "ADMIN_INTERNO", cargo: "Analista ambiental (cenário)", telefone: "(42) 99999-0002" } });
    const internoSemProjeto = await db.usuario.create({ data: { nome: "Dora Lima", email: email("interno-sem-projeto"), perfil: "ADMIN_INTERNO", cargo: "Estagiária, sem projeto atribuído (cenário)" } });
    const externo = await db.usuario.create({ data: { nome: "Eduardo Prates", email: email("externo"), perfil: "ADMIN_EXTERNO", cargo: "Técnico de campo (cenário)", prestadorId: prestador.id, telefone: "(42) 99999-0003" } });
    const externoSemEmpresa = await db.usuario.create({ data: { nome: "Fábio Teixeira", email: email("externo-sem-empresa"), perfil: "ADMIN_EXTERNO", cargo: "Autônomo, sem empresa (cenário)" } });
    await db.usuario.create({
      data: { nome: "Gilberto Souza", email: email("externo-desativado"), perfil: "ADMIN_EXTERNO", cargo: "Desligado (cenário)", ativo: false, desativadoEm: dia(-30), desativadoPor: admin.id },
    });

    // ---- clientes ----
    const cnpjCompleto = cnpjValido();
    const completo = await db.cliente.create({
      data: {
        tipo: "PESSOA_JURIDICA",
        razaoSocial: `${PREFIXO} Agropecuária Serra Azul Ltda`,
        cnpj: cnpjCompleto,
        endereco: "Rodovia PR-151, km 12, Zona Rural",
        cep: "84165000",
        municipio: "Castro",
        estado: "PR",
        atividadePrincipal: "Criação de bovinos para leite",
        porte: "Médio",
        email: `contato-r${r}@${DOMINIO}`,
        segmento: "Agronegócio",
        origemContato: "Indicação",
        responsavelLegal: { create: { nome: "Roberto Andrade", cpf: cpfValido(), rg: "12.345.678-9", telefone: "(42) 3232-0000", email: `legal-r${r}@${DOMINIO}`, endereco: "Rua das Flores, 100, Castro/PR" } },
        pontoContato: { create: { nome: "Helena Martins", cargo: "Gerente administrativa", telefone: "(42) 3232-0001", email: email("cliente") } },
        pastaDrive: { create: { url: "https://drive.google.com/drive/folders/cenario-serra-azul" } },
      },
    });
    const filial = await db.unidadeCliente.create({ data: { clienteId: completo.id, nome: "Filial Tibagi", cnpj: cnpjValido() } });
    await db.pastaDriveUnidade.create({ data: { unidadeId: filial.id, clienteId: completo.id, url: "https://drive.google.com/drive/folders/cenario-filial-tibagi" } });
    const principal = await db.unidadeCliente.findFirst({ where: { clienteId: completo.id, principal: true } });

    const helena = await db.pessoaEnvolvida.create({
      data: { clienteId: completo.id, tipo: "PESSOA", nome: "Helena Martins", cpf: cpfValido(), telefone: "(42) 3232-0001", email: email("cliente"), cargo: "Gerente administrativa", temAcesso: true },
    });
    const contabilidade = await db.pessoaEnvolvida.create({
      data: { clienteId: completo.id, tipo: "EMPRESA", nome: "Contabilidade Vale Verde", cnpj: cnpjValido(), telefone: "(42) 3232-0099", email: `contabil-r${r}@${DOMINIO}` },
    });
    await db.pessoaEnvolvida.create({
      data: { clienteId: completo.id, tipo: "PESSOA", nome: "Marcos Antigo (desativado)", ativo: false, desativadoEm: dia(-20), desativadoPor: admin.id },
    });
    const usuarioCliente = await db.usuario.create({
      data: { nome: "Helena Martins", email: email("cliente"), perfil: "CLIENTE", clienteId: completo.id, pessoaEnvolvidaId: helena.id, cargo: "Gerente administrativa" },
    });

    const pf = await db.cliente.create({
      data: {
        tipo: "PESSOA_FISICA",
        razaoSocial: `${PREFIXO} João Pereira da Silva`,
        cpf: cpfValido(),
        rg: "9.876.543-2",
        endereco: "Sítio Boa Esperança, Estrada do Cerrado",
        municipio: "Ponta Grossa",
        estado: "PR",
        segmento: "Produtor rural",
        origemContato: "Site",
        email: email("cliente-pf"),
      },
    });
    const usuarioClientePf = await db.usuario.create({ data: { nome: "João Pereira da Silva", email: email("cliente-pf"), perfil: "CLIENTE", clienteId: pf.id } });

    const minimo = await db.cliente.create({ data: { razaoSocial: `${PREFIXO} Cerâmica Horizonte (cadastro mínimo)`, segmento: "Indústria", origemContato: "Prospecção" } });
    const desativado = await db.cliente.create({
      data: { razaoSocial: `${PREFIXO} Laticínios Antigo (cliente desativado)`, segmento: "Indústria", origemContato: "Indicação", ativo: false, desativadoEm: dia(-15), desativadoPor: admin.id },
    });

    await db.documento.create({ data: { clienteId: completo.id, nome: "Contrato social", link: "https://drive.google.com/file/d/cenario-contrato-social" } });

    // ---- projetos ----
    const projeto = (dados: Omit<Prisma.ProjetoUncheckedCreateInput, "nome"> & { nome: string }) =>
      // Cliente pessoa jurídica com unidades exige unidade no projeto: sem indicação, vai para a principal.
      db.projeto.create({ data: { unidadeId: dados.clienteId === completo.id ? principal?.id : undefined, ...dados, nome: `${PREFIXO} ${dados.nome}` } });

    const pLicenca = await projeto({
      clienteId: completo.id, unidadeId: principal?.id, nome: "Licença de Operação (projeto completo)", numeroProposta: `PROP-C${r}-101`,
      descricao: "Renovação da LO da unidade principal. Projeto com todos os status de tarefa, pedidos, conversas e documentos.",
      status: "EM_ANDAMENTO", dataInicio: dia(-60), dataPrevistaConclusao: dia(45),
      valorContratado: { create: { valorContratado: new Prisma.Decimal("48000.00"), quantidadeParcelas: 6 } },
    });
    const pOutorga = await projeto({
      clienteId: completo.id, unidadeId: filial.id, nome: "Outorga de uso da água (projeto atrasado)", numeroProposta: `PROP-C${r}-102`,
      status: "EM_ANDAMENTO", dataInicio: dia(-90), dataPrevistaConclusao: dia(-10),
      valorContratado: { create: { valorContratado: new Prisma.Decimal("12500.00") } },
    });
    const pCar = await projeto({ clienteId: completo.id, nome: "Cadastro Ambiental Rural (a iniciar, sem prazo)", status: "A_INICIAR" });
    const pInventario = await projeto({
      clienteId: completo.id, nome: "Inventário florestal (concluído)", status: "CONCLUIDO", dataInicio: dia(-180), dataPrevistaConclusao: dia(-30),
      valorContratado: { create: { valorContratado: new Prisma.Decimal("8900.00"), quantidadeParcelas: 1 } },
    });
    const pManejo = await projeto({ clienteId: completo.id, nome: "Plano de manejo (cancelado)", status: "CANCELADO", dataInicio: dia(-120), dataPrevistaConclusao: dia(-5) });
    const pDesativado = await projeto({ clienteId: completo.id, nome: "Projeto desativado", status: "EM_ANDAMENTO", ativo: false, desativadoEm: dia(-7), desativadoPor: admin.id });
    const pPoco = await projeto({
      clienteId: pf.id, nome: "Regularização de poço (vence em breve)", status: "EM_ANDAMENTO", dataInicio: dia(-25), dataPrevistaConclusao: dia(5),
      valorContratado: { create: { valorContratado: new Prisma.Decimal("3500.00"), quantidadeParcelas: 2 } },
    });
    const pMonitoramento = await projeto({
      clienteId: minimo.id, nome: "Monitoramento de efluentes (tarefas recorrentes)", status: "EM_ANDAMENTO", dataInicio: dia(-400), dataPrevistaConclusao: dia(365),
    });
    await projeto({ clienteId: desativado.id, nome: "Projeto de cliente desativado", status: "EM_ANDAMENTO", dataPrevistaConclusao: dia(30) });

    await db.atribuicao.createMany({
      data: [
        { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: pLicenca.id },
        { usuarioId: interno.id, entidadeTipo: "PROJETO", entidadeId: pMonitoramento.id },
      ],
    });
    await db.documento.createMany({
      data: [
        { clienteId: completo.id, projetoId: pLicenca.id, nome: "Proposta comercial assinada", classificacao: "COMERCIAL", link: "https://drive.google.com/file/d/cenario-proposta" },
        { clienteId: completo.id, projetoId: pLicenca.id, nome: "LO anterior (vencendo)", classificacao: "OPERACIONAL", link: "https://drive.google.com/file/d/cenario-lo-anterior" },
      ],
    });

    // ---- tarefas ----
    const criadoPor = { criadoPorId: admin.id, criadoPorNome: admin.nome };
    const tarefa = (dados: Prisma.TarefaUncheckedCreateInput) => db.tarefa.create({ data: { ...criadoPor, ...dados } });
    const acessoExterno = (usuarioId: string, tarefaId: string) =>
      db.atribuicao.upsert({
        where: { usuarioId_entidadeTipo_entidadeId: { usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaId } },
        create: { usuarioId, entidadeTipo: "TAREFA", entidadeId: tarefaId },
        update: {},
      });
    const historico = (dados: Prisma.HistoricoItemUncheckedCreateInput) => db.historicoItem.create({ data: dados });

    const tLevantamento = await tarefa({ projetoId: pLicenca.id, nome: "Levantamento de documentos", status: "CONCLUIDO", prazo: dia(-40), responsavelUsuarioId: admin.id, descricao: "Tarefa concluída, com histórico de status." });
    await historico({ tarefaId: tLevantamento.id, evento: "STATUS", autorId: admin.id, autorNome: admin.nome, antes: "A iniciar", depois: "Em andamento", criadoEm: horasAtras(24 * 50) });
    await historico({ tarefaId: tLevantamento.id, evento: "STATUS", autorId: admin.id, autorNome: admin.nome, antes: "Em andamento", depois: "Concluído", criadoEm: horasAtras(24 * 41) });

    const tMatricula = await tarefa({ projetoId: pLicenca.id, nome: "Enviar matrícula do imóvel", status: "AGUARDANDO_DOCUMENTO_CLIENTE", prazo: dia(-3), responsavelId: helena.id, descricao: "Responsável é a pessoa envolvida do cliente (atrasada há 3 dias)." });
    const tVistoria = await tarefa({ projetoId: pLicenca.id, nome: "Vistoria técnica no imóvel", status: "VISITA_REUNIAO_AGENDADA", prazo: dia(0), responsavelUsuarioId: interno.id, descricao: "Vence hoje." });
    await tarefa({ projetoId: pLicenca.id, nome: "Protocolar requerimento de LO", status: "PROTOCOLADO", prazo: dia(3), responsavelUsuarioId: admin.id, descricao: "Vence em 3 dias." });
    await tarefa({ projetoId: pLicenca.id, nome: "Aguardar análise do órgão ambiental", status: "SOB_ANALISE_ORGAO_AMBIENTAL", prazo: dia(30), descricao: "Sem responsável." });
    const tExigencia = await tarefa({
      projetoId: pLicenca.id, nome: "Atender exigência técnica", status: "COM_EXIGENCIA_A_CUMPRIR", prazo: dia(-8), responsavelUsuarioId: externo.id,
      descricao: "Externo com empresa, atrasada, cobrada, com pedido de prazo pendente e conversa com a Múltiplus.",
    });
    const tFotos = await tarefa({
      projetoId: pLicenca.id, nome: "Relatório fotográfico", status: "EM_ANDAMENTO", prazo: dia(7), responsavelUsuarioId: externo.id,
      descricao: "Pedido de conclusão aguardando conferência da administração.", colaboradorPodeCriarSubtarefas: true,
    });
    const tPca = await tarefa({
      projetoId: pLicenca.id, nome: "Elaborar Plano de Controle Ambiental", status: "A_INICIAR", prazo: dia(20), responsavelUsuarioId: interno.id,
      descricao: "Tem documentos de apoio e exige comprovante.", comprovanteExigido: true, comprovanteQuantidade: 2,
      comprovanteInstrucoes: ["Foto da capa do PCA", "Comprovante de protocolo"],
    });
    await tarefa({ projetoId: pLicenca.id, nome: "Pagar taxa de licenciamento", status: "CANCELADO", prazo: dia(-15), responsavelUsuarioId: admin.id, descricao: "Tarefa cancelada." });
    await tarefa({ projetoId: pLicenca.id, nome: "Tarefa desativada", status: "A_INICIAR", prazo: dia(10), ativo: false, desativadoEm: dia(-2), desativadoPor: admin.id });
    await tarefa({ projetoId: pLicenca.id, nome: "Definir cronograma (sem prazo)", status: "A_INICIAR", responsavelUsuarioId: interno.id });
    const tRejeitada = await tarefa({
      projetoId: pLicenca.id, nome: "Medição de ruído", status: "EM_ANDAMENTO", prazo: dia(2), responsavelUsuarioId: externo.id,
      descricao: "Conclusão rejeitada e pedido de prazo recusado.",
    });
    const tCopia = await tarefa({ projetoId: pLicenca.id, nome: "Relatório fotográfico (segunda campanha)", status: "A_INICIAR", prazo: dia(37), responsavelUsuarioId: externo.id });
    await historico({ tarefaId: tCopia.id, evento: "DUPLICADO", autorId: admin.id, autorNome: admin.nome, antes: tFotos.nome, depois: tCopia.nome, criadoEm: horasAtras(5) });
    for (const t of [tExigencia, tFotos, tRejeitada, tCopia]) await acessoExterno(externo.id, t.id);

    await db.documento.createMany({
      data: [
        { clienteId: completo.id, projetoId: pLicenca.id, tarefaId: tPca.id, nome: "Modelo de PCA", classificacao: "OPERACIONAL", link: "https://drive.google.com/file/d/cenario-modelo-pca" },
        { clienteId: completo.id, projetoId: pLicenca.id, tarefaId: tPca.id, nome: "Termo de referência do órgão", classificacao: "OPERACIONAL", link: "https://drive.google.com/file/d/cenario-termo-referencia" },
      ],
    });

    // Histórico de prazo, responsável e cobrança.
    await historico({ tarefaId: tExigencia.id, evento: "PRAZO", autorId: admin.id, autorNome: admin.nome, antes: dia(-20).toISOString().slice(0, 10).split("-").reverse().join("/"), depois: dia(-8).toISOString().slice(0, 10).split("-").reverse().join("/"), criadoEm: horasAtras(24 * 15) });
    await historico({ tarefaId: tExigencia.id, evento: "RESPONSAVEL", autorId: admin.id, autorNome: admin.nome, antes: interno.nome, depois: externo.nome, criadoEm: horasAtras(24 * 14) });
    await historico({ tarefaId: tExigencia.id, evento: "COBRANCA", autorId: admin.id, autorNome: admin.nome, depois: externo.nome, criadoEm: horasAtras(26) });

    // ---- subtarefas ----
    const subtarefa = (dados: Prisma.SubtarefaUncheckedCreateInput) => db.subtarefa.create({ data: { ...criadoPor, ...dados } });
    await subtarefa({ tarefaId: tVistoria.id, titulo: "Agendar com o cliente", status: "CONCLUIDO", prazo: dia(-5), atribuidoAUsuarioId: interno.id, etiquetas: ["Campo"] });
    await subtarefa({ tarefaId: tVistoria.id, titulo: "Levar GPS e câmera", status: "A_INICIAR", prazo: dia(0), atribuidoAUsuarioId: interno.id });
    await subtarefa({ tarefaId: tVistoria.id, titulo: "Confirmar acesso à propriedade", status: "EM_ANDAMENTO", prazo: dia(-1), atribuidoAId: helena.id, descricao: "Atribuída à pessoa envolvida do cliente." });

    const sFotosCampo = await subtarefa({ tarefaId: tFotos.id, titulo: "Fotos das lagoas de tratamento", status: "CONCLUIDO", prazo: dia(-2), atribuidoAUsuarioId: externo.id });
    const sFotosDrone = await subtarefa({
      tarefaId: tFotos.id, titulo: "Imagens de drone", status: "EM_ANDAMENTO", prazo: dia(4), atribuidoAUsuarioId: externo.id,
      descricao: "Pedido de conclusão da subtarefa aguardando conferência.",
    });
    await subtarefa({ tarefaId: tFotos.id, titulo: "Legenda das fotos", status: "A_INICIAR", prazo: dia(6), atribuidoAUsuarioId: externo.id, etiquetas: ["Escritório"] });
    await subtarefa({ tarefaId: tFotos.id, titulo: "Fotos da área de reserva (cancelada)", status: "CANCELADO", prazo: dia(1), atribuidoAUsuarioId: externo.id });

    const sExigencia = await subtarefa({ tarefaId: tExigencia.id, titulo: "Refazer análise de solo", status: "EM_ANDAMENTO", prazo: dia(-4), atribuidoAUsuarioId: externo.id, descricao: "Pedido de prazo aprovado e impedimento pendente." });
    await subtarefa({ tarefaId: tExigencia.id, titulo: "Revisar texto da resposta", status: "A_INICIAR", prazo: dia(-1), atribuidoAUsuarioId: admin.id });
    await subtarefa({ tarefaId: tExigencia.id, titulo: "Subtarefa desativada", status: "A_INICIAR", prazo: dia(3), atribuidoAUsuarioId: externo.id, ativo: false, desativadoEm: dia(-1), desativadoPor: admin.id });

    await subtarefa({ tarefaId: tPca.id, titulo: "Diagnóstico do meio físico", status: "A_INICIAR", prazo: dia(12), atribuidoAUsuarioId: interno.id, comprovanteExigido: true, comprovanteQuantidade: 1, comprovanteInstrucoes: ["Mapa assinado"] });
    await subtarefa({ tarefaId: tPca.id, titulo: "Planilha de custos para a contabilidade", status: "A_INICIAR", prazo: dia(15), atribuidoAId: contabilidade.id });

    // ---- conclusões, pedidos de prazo e conversas ----
    await db.solicitacaoConclusao.create({
      data: { tarefaId: tFotos.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(20), statusAnterior: "EM_ANDAMENTO", observacaoEnvio: "Relatório finalizado, conforme combinado." },
    });
    await db.solicitacaoConclusao.create({
      data: { subtarefaId: sFotosDrone.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(6), statusAnterior: "EM_ANDAMENTO", observacaoEnvio: "Voo feito pela manhã." },
    });
    await solicitacaoDecidida(
      { subtarefaId: sFotosCampo.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(24 * 3), statusAnterior: "EM_ANDAMENTO" },
      { status: "APROVADA", decididoEm: horasAtras(24 * 2) },
    );
    await solicitacaoDecidida(
      { tarefaId: tRejeitada.id, solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(24 * 4), statusAnterior: "EM_ANDAMENTO" },
      { status: "REJEITADA", decididoEm: horasAtras(24 * 3), comentarioDecisao: "Faltou a medição noturna. Refaça e envie de novo." },
    );

    await db.pedidoPrazo.create({
      data: { tarefaId: tExigencia.id, tipo: "PRAZO", solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(30), prazoAtual: dia(-8), prazoNovo: dia(10), motivo: "O laboratório atrasou a entrega dos laudos." },
    });
    await db.pedidoPrazo.create({
      data: { subtarefaId: sExigencia.id, tipo: "IMPEDIMENTO", solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(10), prazoAtual: dia(-4), motivo: "A área está alagada e não dá para coletar." },
    });
    await db.pedidoPrazo.create({
      data: {
        subtarefaId: sExigencia.id, tipo: "PRAZO", solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(24 * 12), prazoAtual: dia(-10), prazoNovo: dia(-4),
        motivo: "A análise precisa ser refeita pelo laboratório.", prazoSubstituido: dia(-10), status: "APROVADO", decididoPorId: admin.id, decididoPorNome: admin.nome, decididoEm: horasAtras(24 * 11), respostaDecisao: "Aprovado.",
      },
    });
    await db.pedidoPrazo.create({
      data: {
        tarefaId: tRejeitada.id, tipo: "PRAZO", solicitadoPorId: externo.id, solicitadoPorNome: externo.nome, solicitadoEm: horasAtras(24 * 2), prazoAtual: dia(2), prazoNovo: dia(20),
        motivo: "Equipamento em manutenção.", status: "RECUSADO", decididoPorId: admin.id, decididoPorNome: admin.nome, decididoEm: horasAtras(24), respostaDecisao: "O cliente precisa do resultado nesta semana.",
      },
    });

    await db.mensagemItem.createMany({
      data: [
        { tarefaId: tExigencia.id, externoId: externo.id, externoNome: externo.nome, autorId: externo.id, autorNome: externo.nome, texto: "Bom dia! O laboratório só entrega na semana que vem. Posso pedir mais prazo?", criadoEm: horasAtras(32) },
        { tarefaId: tExigencia.id, externoId: externo.id, externoNome: externo.nome, autorId: admin.id, autorNome: admin.nome, texto: "Pode sim, Eduardo. Faça o pedido pelo sistema, que eu aprovo.", criadoEm: horasAtras(31) },
        { subtarefaId: sExigencia.id, externoId: externo.id, externoNome: externo.nome, autorId: externo.id, autorNome: externo.nome, texto: "Choveu muito, a área está alagada.", criadoEm: horasAtras(11) },
      ],
    });

    // ---- comentários ----
    await db.comentario.createMany({
      data: [
        { projetoId: pLicenca.id, autorId: admin.id, texto: "Projeto iniciado. Cliente pediu prioridade na vistoria.", visivelCliente: true, criadoEm: horasAtras(24 * 59) },
        { projetoId: pLicenca.id, autorId: interno.id, texto: "Comentário interno: o cliente ainda não mandou a matrícula.", criadoEm: horasAtras(24 * 4) },
        { tarefaId: tFotos.id, autorId: admin.id, texto: `@${interno.nome} confira as fotos antes de eu aprovar, por favor.`, mencoesUsuarioIds: [interno.id], criadoEm: horasAtras(18) },
        { tarefaId: tFotos.id, autorId: interno.id, texto: "Conferi, estão boas. Link da pasta abaixo.", link: "https://drive.google.com/drive/folders/cenario-fotos", criadoEm: horasAtras(16) },
        { subtarefaId: sFotosDrone.id, autorId: externo.id, texto: "Subi as imagens em alta resolução.", criadoEm: horasAtras(6) },
        { tarefaId: tMatricula.id, autorId: usuarioCliente.id, texto: "Estamos buscando a matrícula no cartório.", visivelCliente: true, criadoEm: horasAtras(24 * 2) },
      ],
    });

    // ---- outorga (externo sem empresa) ----
    const tColeta = await tarefa({ projetoId: pOutorga.id, nome: "Coleta de amostras", status: "EM_ANDAMENTO", prazo: dia(-12), responsavelUsuarioId: externoSemEmpresa.id, descricao: "Externo sem empresa, atrasada há 12 dias." });
    const tVazao = await tarefa({ projetoId: pOutorga.id, nome: "Teste de vazão", status: "A_INICIAR", prazo: dia(1), responsavelUsuarioId: externoSemEmpresa.id, descricao: "Vence amanhã." });
    const tRequerimento = await tarefa({ projetoId: pOutorga.id, nome: "Requerimento de outorga", status: "CONCLUIDO", prazo: dia(-30), responsavelUsuarioId: externoSemEmpresa.id });
    for (const t of [tColeta, tVazao, tRequerimento]) await acessoExterno(externoSemEmpresa.id, t.id);
    await solicitacaoDecidida(
      { tarefaId: tRequerimento.id, solicitadoPorId: externoSemEmpresa.id, solicitadoPorNome: externoSemEmpresa.nome, solicitadoEm: horasAtras(24 * 32), statusAnterior: "EM_ANDAMENTO" },
      { status: "APROVADA", decididoEm: horasAtras(24 * 31) },
    );
    await historico({ tarefaId: tColeta.id, evento: "COBRANCA", autorId: admin.id, autorNome: admin.nome, depois: externoSemEmpresa.nome, criadoEm: horasAtras(24 * 3) });
    await subtarefa({ tarefaId: tColeta.id, titulo: "Coleta no ponto 1", status: "CONCLUIDO", prazo: dia(-14), atribuidoAUsuarioId: externoSemEmpresa.id });
    await subtarefa({ tarefaId: tColeta.id, titulo: "Coleta no ponto 2", status: "EM_ANDAMENTO", prazo: dia(-12), atribuidoAUsuarioId: externoSemEmpresa.id });

    // ---- concluído, cancelado, a iniciar ----
    for (const [nome, prazo] of [["Inventário de campo", -60], ["Relatório final", -35], ["Entrega ao cliente", -31]] as const) {
      await tarefa({ projetoId: pInventario.id, nome, status: "CONCLUIDO", prazo: dia(prazo), responsavelUsuarioId: admin.id });
    }
    await tarefa({ projetoId: pManejo.id, nome: "Diagnóstico inicial", status: "CANCELADO", prazo: dia(-20), responsavelUsuarioId: admin.id });
    await tarefa({ projetoId: pManejo.id, nome: "Proposta de zoneamento", status: "CANCELADO", prazo: dia(-10) });
    await tarefa({ projetoId: pCar.id, nome: "Georreferenciamento", status: "A_INICIAR", responsavelUsuarioId: interno.id });
    await tarefa({ projetoId: pDesativado.id, nome: "Tarefa de projeto desativado", status: "EM_ANDAMENTO", prazo: dia(5), responsavelUsuarioId: admin.id });

    // ---- pessoa física ----
    const tPotabilidade = await tarefa({ projetoId: pPoco.id, nome: "Análise de potabilidade", status: "EM_ANDAMENTO", prazo: dia(5), responsavelUsuarioId: externoSemEmpresa.id });
    const tCadastroPoco = await tarefa({ projetoId: pPoco.id, nome: "Cadastro do poço no órgão", status: "A_INICIAR", prazo: dia(4), responsavelUsuarioId: admin.id });
    await acessoExterno(externoSemEmpresa.id, tPotabilidade.id);
    await db.pedidoPrazo.create({
      data: { tarefaId: tPotabilidade.id, tipo: "IMPEDIMENTO", solicitadoPorId: externoSemEmpresa.id, solicitadoPorNome: externoSemEmpresa.nome, solicitadoEm: horasAtras(3), prazoAtual: dia(5), motivo: "O proprietário não liberou o acesso ao poço." },
    });
    await db.comentario.create({ data: { tarefaId: tCadastroPoco.id, autorId: admin.id, texto: "Aguardando o pagamento da primeira parcela.", criadoEm: horasAtras(8) } });

    // ---- recorrência: as 5 periodicidades, com ocorrências anteriores ----
    const series: { nome: string; periodicidade: "SEMANAL" | "MENSAL" | "TRIMESTRAL" | "SEMESTRAL" | "ANUAL"; passo: number; diaSemana?: number }[] = [
      { nome: "Leitura do hidrômetro", periodicidade: "SEMANAL", passo: 7, diaSemana: dia(2).getUTCDay() },
      { nome: "Relatório mensal de efluentes", periodicidade: "MENSAL", passo: 30 },
      { nome: "Análise trimestral do corpo receptor", periodicidade: "TRIMESTRAL", passo: 91 },
      { nome: "Relatório semestral ao órgão", periodicidade: "SEMESTRAL", passo: 182 },
      { nome: "Renovação anual do cadastro técnico", periodicidade: "ANUAL", passo: 365 },
    ];
    for (const [indice, serie] of series.entries()) {
      const proximo = indice === 1 ? -2 : indice + 2; // a mensal fica atrasada; as outras vencem nos próximos dias
      const comum = { projetoId: pMonitoramento.id, nome: serie.nome, periodicidade: serie.periodicidade, diaSemana: serie.diaSemana ?? null, responsavelUsuarioId: indice % 2 === 0 ? interno.id : admin.id };
      const primeira = await tarefa({ ...comum, status: "CONCLUIDO", prazo: dia(proximo - 2 * serie.passo) });
      await tarefa({ ...comum, status: "CONCLUIDO", prazo: dia(proximo - serie.passo), serieId: primeira.id, prazoOriginal: primeira.prazo });
      const atual = await tarefa({ ...comum, status: indice === 1 ? "EM_ANDAMENTO" : "A_INICIAR", prazo: dia(proximo), serieId: primeira.id, prazoOriginal: primeira.prazo });
      if (indice === 1) {
        await db.documento.create({ data: { clienteId: minimo.id, projetoId: pMonitoramento.id, tarefaId: atual.id, nome: "Planilha de vazões", link: "https://drive.google.com/file/d/cenario-planilha-vazoes" } });
      }
    }
    const encerrada = await tarefa({ projetoId: pMonitoramento.id, nome: "Vistoria semestral (série encerrada)", periodicidade: "SEMESTRAL", status: "CONCLUIDO", prazo: dia(-200), responsavelUsuarioId: admin.id });
    await tarefa({ projetoId: pMonitoramento.id, nome: encerrada.nome, periodicidade: "SEMESTRAL", status: "CONCLUIDO", prazo: dia(-18), serieId: encerrada.id, prazoOriginal: encerrada.prazo, serieEncerradaEm: dia(-18), responsavelUsuarioId: admin.id });

    // ---- laudo técnico ----
    const laudo = await db.laudoTecnico.create({ data: { clienteId: completo.id, nome: "Laudo ambiental da propriedade", tipo: "AMBIENTAL", responsavelId: admin.id } });
    const anotacao = await db.anotacaoLaudoTecnico.create({ data: { laudoId: laudo.id, autorId: admin.id, texto: "Área de preservação permanente às margens do rio, com 30 m de largura." } });
    await db.linkAnotacaoLaudoTecnico.create({ data: { anotacaoId: anotacao.id, url: "https://drive.google.com/file/d/cenario-mapa-app", ordem: 0 } });
    await db.anotacaoLaudoTecnico.create({ data: { laudoId: laudo.id, autorId: interno.id, texto: "Reserva legal averbada na matrícula." } });

    // ---- avisos no sino ----
    await db.notificacao.createMany({
      data: [
        { usuarioId: admin.id, evento: "CONCLUSAO_SOLICITADA", titulo: "Conclusão solicitada", mensagem: `${externo.nome} pediu a conclusão de "${tFotos.nome}".`, url: `/tarefas/${tFotos.id}`, alvoTipo: "TAREFA", alvoId: tFotos.id, criadaEm: horasAtras(20) },
        { usuarioId: admin.id, evento: "PEDIDO_PRAZO_RECEBIDO", titulo: "Pedido de prazo", mensagem: `${externo.nome} pediu mais prazo em "${tExigencia.nome}".`, url: `/tarefas/${tExigencia.id}`, alvoTipo: "TAREFA", alvoId: tExigencia.id, criadaEm: horasAtras(30) },
        { usuarioId: admin.id, evento: "MENSAGEM_ITEM", titulo: "Nova mensagem", mensagem: `${externo.nome} escreveu em "${sExigencia.titulo}".`, url: `/tarefas/${tExigencia.id}?subtarefa=${sExigencia.id}`, alvoTipo: "SUBTAREFA", alvoId: sExigencia.id, lida: true, criadaEm: horasAtras(11) },
        { usuarioId: interno.id, evento: "NOVO_COMENTARIO", titulo: "Você foi mencionado", mensagem: `${admin.nome} mencionou você em "${tFotos.nome}".`, url: `/minhas-tarefas/${tFotos.id}`, alvoTipo: "TAREFA", alvoId: tFotos.id, criadaEm: horasAtras(18) },
        { usuarioId: interno.id, evento: "ATRIBUICAO_RECEBIDA", titulo: "Novo projeto", mensagem: `Você foi atribuído ao projeto "${pLicenca.nome}".`, lida: true, criadaEm: horasAtras(24 * 59) },
        { usuarioId: externo.id, evento: "COBRANCA", titulo: "Cobrança", mensagem: `${admin.nome} pede uma atualização sobre "${tExigencia.nome}".`, url: `/minhas-tarefas/${tExigencia.id}`, alvoTipo: "TAREFA", alvoId: tExigencia.id, criadaEm: horasAtras(26) },
        { usuarioId: externo.id, evento: "PEDIDO_PRAZO_RESPONDIDO", titulo: "Pedido de prazo recusado", mensagem: `Seu pedido em "${tRejeitada.nome}" foi recusado.`, url: `/minhas-tarefas/${tRejeitada.id}`, alvoTipo: "TAREFA", alvoId: tRejeitada.id, lida: true, criadaEm: horasAtras(24) },
        { usuarioId: usuarioCliente.id, evento: "TAREFA_CONCLUIDA", titulo: "Etapa concluída", mensagem: `A etapa "${tLevantamento.nome}" foi concluída.`, criadaEm: horasAtras(24 * 41) },
      ],
    });

    return db.usuario.findMany({
      where: { id: { in: [admin.id, interno.id, internoSemProjeto.id, externo.id, externoSemEmpresa.id, usuarioCliente.id, usuarioClientePf.id] } },
      select: { id: true, nome: true, email: true, perfil: true, cargo: true, senhaHash: true },
      orderBy: { criadoEm: "asc" },
    });
  }, { timeout: 180_000, maxWait: 15_000 });
  console.log(`Rodada ${r} criada: 4 clientes, 9 projetos, tarefas em todos os status, recorrências, pedidos, conversas, comentários, laudo e avisos.`);
  await imprimirAcessos(equipe);
}

// ---------- desativar ----------

async function desativar() {
  const agora = new Date();
  const dados = { ativo: false, desativadoEm: agora };
  const resultado = await prisma.$transaction(async (tx) => {
    const clientes = await tx.cliente.findMany({ where: { razaoSocial: { startsWith: PREFIXO }, ativo: true }, select: { id: true } });
    const ids = clientes.map((c) => c.id);
    // Primeiro os itens e depois o cliente: o RLS já esconderia os filhos, mas assim cada tela também filtra por "ativo".
    const subtarefas = await tx.subtarefa.updateMany({ where: { tarefa: { projeto: { clienteId: { in: ids } } }, ativo: true }, data: dados });
    const tarefas = await tx.tarefa.updateMany({ where: { projeto: { clienteId: { in: ids } }, ativo: true }, data: dados });
    const projetos = await tx.projeto.updateMany({ where: { clienteId: { in: ids }, ativo: true }, data: dados });
    await tx.documento.updateMany({ where: { clienteId: { in: ids }, ativo: true }, data: dados });
    await tx.pessoaEnvolvida.updateMany({ where: { clienteId: { in: ids }, ativo: true }, data: dados });
    const clientesDesativados = await tx.cliente.updateMany({ where: { id: { in: ids } }, data: dados });
    const usuarios = await tx.usuario.updateMany({ where: { email: { startsWith: "cenario-r", endsWith: `@${DOMINIO}` }, ativo: true }, data: dados });
    await tx.prestador.updateMany({ where: { nome: { startsWith: PREFIXO }, ativo: true }, data: { ativo: false } });
    return { clientes: clientesDesativados.count, projetos: projetos.count, tarefas: tarefas.count, subtarefas: subtarefas.count, usuarios: usuarios.count };
  }, { timeout: 60_000 });
  console.log(`Cenários desativados: ${resultado.clientes} clientes, ${resultado.projetos} projetos, ${resultado.tarefas} tarefas, ${resultado.subtarefas} subtarefas e ${resultado.usuarios} usuários.`);
}

// ---------- entrada ----------

async function main() {
  if (process.env.CENARIOS_CONFIRMAR !== "staging") {
    throw new Error("Defina CENARIOS_CONFIRMAR=staging: este script cria dados fictícios e só deve rodar no staging ou no banco local.");
  }
  const acao = process.argv[2];
  if (acao === "popular") await popular();
  else if (acao === "desativar") await desativar();
  else throw new Error('Use "popular" ou "desativar".');
}

main()
  .catch((erro) => {
    console.error(erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
