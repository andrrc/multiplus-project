import { comContextoDeUsuario, type ContextoUsuario } from "@/lib/prisma-app";
import { armazenarModeloInstrucao, lerObjeto, removerObjeto } from "@/lib/storage";
import { detectarTipoComprovante } from "@/lib/comprovantes-arquivos";
import { validarEmail } from "@/lib/validacao";
import {
  ERRO_LIMITE_MODELOS,
  ErroValidacaoInstrucoes,
  LIMITE_NOME_CONTATO_GERAL,
  lerModeloParaCadastro,
  linkWhatsApp,
  urlDeIncorporacao,
  urlHttps,
  validarTituloModelo,
} from "@/lib/instrucoes-regras";

const camposConfiguracao = {
  videoUrl: true,
  contatoGeralNome: true,
  contatoGeralTelefone: true,
  contatoGeralEmail: true,
  politicaPrivacidadeUrl: true,
} as const;

const camposModelo = { id: true, titulo: true, tipo: true, nomeOriginal: true } as const;

export type ConfiguracaoInstrucoes = { [Campo in keyof typeof camposConfiguracao]: string | null };
export type ContatoCoordenador = { nome: string; telefone: string | null; itens: { id: string; nome: string }[] };

function exigirAdministrador(ctx: ContextoUsuario): void {
  if (ctx.perfil !== "ADMIN") throw new Error("Ação restrita ao Administrador.");
}

export async function buscarInstrucoesDoExterno(ctx: ContextoUsuario) {
  if (ctx.perfil !== "ADMIN_EXTERNO") throw new Error("Área exclusiva do colaborador externo.");
  return comContextoDeUsuario(ctx, async (tx) => {
    const [configuracao, modelos, contatos] = await Promise.all([
      tx.configuracaoInstrucao.findUniqueOrThrow({ where: { id: 1 }, select: camposConfiguracao }),
      tx.modeloInstrucao.findMany({ where: { ativo: true }, orderBy: [{ titulo: "asc" }, { id: "asc" }], select: camposModelo }),
      tx.$queryRaw<ContatoCoordenador[]>`SELECT nome, telefone, itens FROM contatos_do_externo()`,
    ]);
    return { configuracao, modelos, contatos };
  });
}

export async function buscarConfiguracaoInstrucoes(ctx: ContextoUsuario) {
  exigirAdministrador(ctx);
  return comContextoDeUsuario(ctx, async (tx) => {
    const [configuracao, modelos] = await Promise.all([
      tx.configuracaoInstrucao.findUniqueOrThrow({ where: { id: 1 }, select: camposConfiguracao }),
      tx.modeloInstrucao.findMany({ orderBy: [{ ativo: "desc" }, { criadoEm: "desc" }, { id: "desc" }], select: { ...camposModelo, ativo: true } }),
    ]);
    return { configuracao, modelos };
  });
}

export async function atualizarConfiguracaoInstrucoes(ctx: ContextoUsuario, valores: ConfiguracaoInstrucoes): Promise<void> {
  exigirAdministrador(ctx);
  const videoUrl = valores.videoUrl?.trim() || null;
  const politicaPrivacidadeUrl = valores.politicaPrivacidadeUrl?.trim() || null;
  const contatoGeralNome = valores.contatoGeralNome?.trim() || null;
  const contatoGeralTelefone = valores.contatoGeralTelefone?.trim() || null;
  const contatoGeralEmail = valores.contatoGeralEmail?.trim() || null;
  if (videoUrl && !urlDeIncorporacao(videoUrl)) {
    throw new ErroValidacaoInstrucoes("Informe um link HTTPS de vídeo do YouTube ou do Google Drive.");
  }
  if (politicaPrivacidadeUrl && !urlHttps(politicaPrivacidadeUrl)) {
    throw new ErroValidacaoInstrucoes("Informe um link HTTPS para a política de privacidade.");
  }
  if (contatoGeralEmail && !validarEmail(contatoGeralEmail)) {
    throw new ErroValidacaoInstrucoes("Informe um e-mail de contato válido.");
  }
  if (contatoGeralNome && contatoGeralNome.length > LIMITE_NOME_CONTATO_GERAL) {
    throw new ErroValidacaoInstrucoes(`O nome do contato geral deve ter até ${LIMITE_NOME_CONTATO_GERAL} caracteres.`);
  }
  if (contatoGeralTelefone && !linkWhatsApp(contatoGeralTelefone)) {
    throw new ErroValidacaoInstrucoes("Informe um telefone brasileiro com DDD para usar o WhatsApp.");
  }
  await comContextoDeUsuario(ctx, (tx) => tx.configuracaoInstrucao.update({
    where: { id: 1 },
    data: {
      videoUrl,
      politicaPrivacidadeUrl,
      contatoGeralEmail,
      contatoGeralNome,
      contatoGeralTelefone,
    },
  }));
}

export async function cadastrarModeloInstrucao(ctx: ContextoUsuario, tituloDoFormulario: string, arquivo: File): Promise<void> {
  exigirAdministrador(ctx);
  const titulo = validarTituloModelo(tituloDoFormulario);
  const { dados, tipo, nomeOriginal, extensao } = await lerModeloParaCadastro(arquivo);
  const chave = await armazenarModeloInstrucao(dados, tipo, extensao);
  try {
    await comContextoDeUsuario(ctx, (tx) => tx.modeloInstrucao.create({
      data: { titulo, chave, nomeOriginal, tipo, tamanhoBytes: dados.length, criadoPorId: ctx.usuarioId },
      select: { id: true },
    }));
  } catch (erro) {
    // Remove apenas o objeto recém-enviado cujo cadastro falhou, como no envio de comprovantes.
    await removerObjeto(chave).catch(() => undefined);
    if (erro instanceof Error && erro.message.includes(ERRO_LIMITE_MODELOS)) {
      throw new ErroValidacaoInstrucoes(ERRO_LIMITE_MODELOS);
    }
    throw erro;
  }
}

export async function desativarModeloInstrucao(ctx: ContextoUsuario, id: string): Promise<void> {
  exigirAdministrador(ctx);
  await comContextoDeUsuario(ctx, (tx) => tx.modeloInstrucao.updateMany({
    where: { id, ativo: true }, data: { ativo: false },
  }));
}

export async function abrirModeloInstrucao(ctx: ContextoUsuario, id: string) {
  if (ctx.perfil !== "ADMIN" && ctx.perfil !== "ADMIN_EXTERNO") return null;
  const modelo = await comContextoDeUsuario(ctx, (tx) => tx.modeloInstrucao.findFirst({
    where: { id, ativo: true },
    select: { chave: true, tipo: true, nomeOriginal: true, tamanhoBytes: true },
  }));
  if (!modelo || !/^modelos\/[0-9a-f-]{36}\.[a-z0-9]+$/.test(modelo.chave)) return null;
  const dados = await lerObjeto(modelo.chave);
  if (dados.length !== modelo.tamanhoBytes || detectarTipoComprovante(dados, modelo.chave) !== modelo.tipo) return null;
  return { dados, tipo: modelo.tipo, nomeOriginal: modelo.nomeOriginal };
}
