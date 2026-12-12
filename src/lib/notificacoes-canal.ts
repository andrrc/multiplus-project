import { Client, type Notification } from "pg";
import { prisma } from "@/lib/prisma";
import { sinalNotificacaoDoUsuario } from "@/lib/notificacoes-toasts";

/**
 * Canal único de `LISTEN notificacoes_novas` por processo, compartilhado por todos os streams SSE abertos.
 * Cada aba registra um assinante; o sinal é entregue só aos assinantes do `usuarioId` indicado no payload.
 * A revalidação de sessão também é centralizada: um timer por processo consulta, de uma vez, todos os usuários conectados.
 */

export const CANAL_NOTIFICACOES = "notificacoes_novas";
export const INTERVALO_REVALIDACAO_MS = 60_000;

export type SinalNotificacao = NonNullable<ReturnType<typeof sinalNotificacaoDoUsuario>>;

export type AssinanteNotificacoes = {
  usuarioId: string;
  versaoSessao: number;
  /** Vencimento do JWT (epoch em ms): depois dele o stream expira, mesmo com a conta válida no banco. */
  tokenExpiraEm: number;
  aoSinal: (sinal: SinalNotificacao) => void;
  /** `sessaoExpirada` indica que o stream deve avisar o navegador antes de fechar. */
  encerrar: (sessaoExpirada: boolean) => void;
};

type EstadoCanal = {
  cliente: Client | null;
  conectando: Promise<Client> | null;
  assinantes: Map<string, Set<AssinanteNotificacoes>>;
  revalidacao: ReturnType<typeof setInterval> | null;
};

const globalCanal = globalThis as unknown as { canalNotificacoes: EstadoCanal | undefined };
const estado: EstadoCanal = (globalCanal.canalNotificacoes ??= {
  cliente: null,
  conectando: null,
  assinantes: new Map(),
  revalidacao: null,
});

function usuarioDoPayload(payload: string) {
  try {
    const { usuarioId } = JSON.parse(payload) as { usuarioId?: unknown };
    return typeof usuarioId === "string" ? usuarioId : null;
  } catch {
    return null;
  }
}

function rotear(mensagem: Notification) {
  if (mensagem.channel !== CANAL_NOTIFICACOES || !mensagem.payload) return;
  const usuarioId = usuarioDoPayload(mensagem.payload);
  const assinantes = usuarioId ? estado.assinantes.get(usuarioId) : undefined;
  if (!usuarioId || !assinantes?.size) return;
  const sinal = sinalNotificacaoDoUsuario(mensagem.payload, usuarioId);
  if (!sinal) return;
  for (const assinante of [...assinantes]) assinante.aoSinal(sinal);
}

function totalAssinantes() {
  let total = 0;
  for (const assinantes of estado.assinantes.values()) total += assinantes.size;
  return total;
}

function descartarCliente(cliente: Client) {
  if (estado.cliente !== cliente) return;
  estado.cliente = null;
  cliente.removeListener("notification", rotear);
  void cliente.end().catch(() => undefined);
}

function encerrarTodos(sessaoExpirada: boolean) {
  const todos = [...estado.assinantes.values()].flatMap((assinantes) => [...assinantes]);
  for (const assinante of todos) assinante.encerrar(sessaoExpirada);
}

function conectar(): Promise<Client> {
  if (estado.cliente) return Promise.resolve(estado.cliente);
  if (estado.conectando) return estado.conectando;

  const cliente = new Client({ connectionString: process.env.APP_DATABASE_URL });
  const aoFalhar = (erro: Error) => {
    if (estado.cliente !== cliente) return;
    console.error("[notificacoes] conexão do canal encerrada:", erro);
    descartarCliente(cliente);
    // Os navegadores reconectam pelo `retry` do SSE e reabrem o canal.
    encerrarTodos(false);
  };
  cliente.on("error", aoFalhar);
  cliente.on("end", () => aoFalhar(new Error("Conexão encerrada pelo servidor.")));

  estado.conectando = (async () => {
    try {
      await cliente.connect();
      await cliente.query(`LISTEN ${CANAL_NOTIFICACOES}`);
    } catch (erro) {
      await cliente.end().catch(() => undefined);
      throw erro;
    }
    cliente.on("notification", rotear);
    estado.cliente = cliente;
    return cliente;
  })().finally(() => {
    estado.conectando = null;
  });
  return estado.conectando;
}

async function revalidarSessoes() {
  const agora = Date.now();
  for (const assinantes of [...estado.assinantes.values()]) {
    for (const assinante of [...assinantes]) if (agora >= assinante.tokenExpiraEm) assinante.encerrar(true);
  }
  const ids = [...estado.assinantes.keys()];
  if (ids.length === 0) return;
  let usuarios: { id: string; ativo: boolean; perfil: string; versaoSessao: number }[];
  try {
    usuarios = await prisma.usuario.findMany({
      where: { id: { in: ids } },
      select: { id: true, ativo: true, perfil: true, versaoSessao: true },
    });
  } catch (erro) {
    console.error("[notificacoes] falha ao revalidar sessões do SSE:", erro);
    for (const id of ids) for (const assinante of [...(estado.assinantes.get(id) ?? [])]) assinante.encerrar(true);
    return;
  }
  const porId = new Map(usuarios.map((usuario) => [usuario.id, usuario]));
  for (const id of ids) {
    const usuario = porId.get(id);
    for (const assinante of [...(estado.assinantes.get(id) ?? [])]) {
      const valido = usuario && usuario.ativo && usuario.perfil !== "CLIENTE" && usuario.versaoSessao === assinante.versaoSessao;
      if (!valido) assinante.encerrar(true);
    }
  }
}

function remover(assinante: AssinanteNotificacoes) {
  const assinantes = estado.assinantes.get(assinante.usuarioId);
  if (!assinantes?.delete(assinante)) return;
  if (assinantes.size === 0) estado.assinantes.delete(assinante.usuarioId);
  if (totalAssinantes() > 0) return;
  if (estado.revalidacao) clearInterval(estado.revalidacao);
  estado.revalidacao = null;
  if (estado.cliente) descartarCliente(estado.cliente);
}

/**
 * Registra o assinante no canal compartilhado, abrindo o `LISTEN` se ainda não houver um.
 * Quando a promessa resolve, o `LISTEN` já está ativo. Devolve a função que remove o assinante.
 */
export async function assinarNotificacoes(assinante: AssinanteNotificacoes): Promise<() => void> {
  let cliente = await conectar();
  // O canal pode ter sido fechado (último assinante saiu ou a conexão caiu) enquanto esta chamada aguardava.
  while (estado.cliente !== cliente) cliente = await conectar();

  let assinantes = estado.assinantes.get(assinante.usuarioId);
  if (!assinantes) estado.assinantes.set(assinante.usuarioId, (assinantes = new Set()));
  assinantes.add(assinante);
  if (!estado.revalidacao) {
    estado.revalidacao = setInterval(() => void revalidarSessoes(), INTERVALO_REVALIDACAO_MS);
    estado.revalidacao.unref?.();
  }
  return () => remover(assinante);
}
