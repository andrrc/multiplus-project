/**
 * "Comentários e histórico" do projeto e da tarefa (Fase 4a-2): os comentários e os eventos automáticos numa só lista, do mais
 * novo para o mais antigo, com o filtro Tudo / Comentários / Histórico e o "Mostrar mais". O filtro e o limite vêm da URL.
 */
import Link from "next/link";
import { listarComentariosRecentes, listarUsuariosMencionaveis, podeMarcarVisivelAoCliente } from "@/lib/comentarios";
import { formatarDataHoraBrasilia } from "@/lib/datas";
import {
  FILTROS_DA_LINHA, LIMITE_INICIAL_DA_LINHA, filtroDaLinha, juntarLinhaDoTempo, limiteDaLinha, listarEventosDaLinhaDoTempo,
  type EventoDaLinha, type FiltroDaLinha,
} from "@/lib/linha-do-tempo";
import { obterContexto } from "@/server/auth/contexto";
import { comTransacaoCompartilhada } from "@/lib/prisma-app";
import { Cartao } from "@/ui/cartao";
import { FormularioComentario } from "./projetos/formulario-comentario";
import { ItemDeComentario } from "./projetos/comentarios";

/** Dia em que o registro automático entrou no ar (migration 20261202180000): antes dele, as alterações não foram guardadas. */
const INICIO_DO_REGISTRO_AUTOMATICO = new Date("2026-12-02T00:00:00.000Z");

/**
 * Evento automático numa linha discreta, como o `.sys` do protótipo 04-projeto: um ponto alinhado aos avatares e o texto
 * "Status · tarefa X: A iniciar → Em andamento · Talita · 09/12/2026, 10:15", que quebra em mais linhas só se faltar espaço.
 */
function ItemDeEvento({ evento }: { evento: EventoDaLinha }) {
  return (
    <li className="flex items-baseline gap-3 border-t border-linha px-5 py-2.5 text-[13px] leading-[1.45] text-cinza first:border-t-0">
      <span aria-hidden="true" className="flex w-8 shrink-0 justify-center">
        <span className="h-1.5 w-1.5 -translate-y-px rounded-full bg-linha-forte" />
      </span>
      <p className="min-w-0 flex-1 break-words">
        <span className="font-medium text-ink">{evento.rotulo}</span>
        {evento.contexto && <> · {evento.contexto}</>}
        {(evento.antes || evento.depois) && (
          <>
            {": "}
            {evento.antes && <span>{evento.antes}</span>}
            {evento.antes && evento.depois && <span aria-hidden="true"> → </span>}
            {evento.depois && <span className="text-ink">{evento.depois}</span>}
          </>
        )}
        {evento.detalhe && <> · {evento.detalhe}</>}
        {evento.motivo && <> · Motivo: {evento.motivo}</>}
        {" · "}
        {/* Autor e data num elemento só: "quem · quando", lido junto. */}
        <span>{evento.autorNome && <>{evento.autorNome} · </>}<span className="tabular-nums">{formatarDataHoraBrasilia(evento.criadoEm)}</span></span>
      </p>
    </li>
  );
}

type Parametros = { [nome: string]: string | undefined };

export async function LinhaDoTempo({ alvo, nivel, entidadeId, criadoEm, caminho, parametros }: {
  alvo: { projetoId: string } | { tarefaId: string };
  nivel: "projeto" | "tarefa";
  entidadeId: string;
  /** Data de criação do item da página: antes do registro automático, a tela avisa que o histórico não é completo. */
  criadoEm: Date;
  /** Caminho da própria página, para os links do filtro e do "Mostrar mais". */
  caminho: string;
  /** Parâmetros atuais da URL: os que não são da linha do tempo são preservados nos links. */
  parametros: Parametros;
}) {
  const ctx = await obterContexto();
  const filtro = filtroDaLinha(parametros.linha);
  const limite = limiteDaLinha(parametros.limite);
  const [{ comentarios, total: totalDeComentarios }, usuariosMencionaveis, eventos] = await comTransacaoCompartilhada(ctx, () => Promise.all([
    listarComentariosRecentes(ctx, alvo, limite),
    listarUsuariosMencionaveis(ctx, alvo),
    listarEventosDaLinhaDoTempo(ctx, alvo),
  ]));
  const { itens, temMais } = juntarLinhaDoTempo(comentarios, eventos, { filtro, limite, totalDeComentarios });

  const href = (novoFiltro: FiltroDaLinha, novoLimite: number) => {
    const busca = new URLSearchParams();
    for (const [nome, valor] of Object.entries(parametros)) if (valor && nome !== "linha" && nome !== "limite") busca.set(nome, valor);
    if (novoFiltro !== "tudo") busca.set("linha", novoFiltro);
    if (novoLimite > LIMITE_INICIAL_DA_LINHA) busca.set("limite", String(novoLimite));
    const texto = busca.toString();
    return `${caminho}${texto ? `?${texto}` : ""}#linha-do-tempo`;
  };
  const anteriorAoRegistro = criadoEm < INICIO_DO_REGISTRO_AUTOMATICO;
  const mostraEventos = filtro !== "comentarios";

  return (
    <Cartao
      id="linha-do-tempo"
      titulo={<>Comentários e histórico{nivel === "tarefa" ? " da tarefa" : ""} <span className="rounded-full bg-papel px-2 py-px text-xs font-semibold tabular-nums text-ink">{totalDeComentarios + eventos.length}</span></>}
      acao={
        <div role="group" aria-label="Filtrar comentários e histórico" className="flex gap-1">
          {FILTROS_DA_LINHA.map((aba) => (
            <Link
              key={aba.valor}
              href={href(aba.valor, LIMITE_INICIAL_DA_LINHA)}
              scroll={false}
              aria-current={aba.valor === filtro ? "true" : undefined}
              className={`inline-flex min-h-11 items-center rounded-selo px-2.5 text-[13px] hover:bg-papel hover:text-ink md:min-h-8 ${aba.valor === filtro ? "bg-selecionado font-semibold text-ink" : "font-medium text-cinza"}`}
            >
              {aba.rotulo}
            </Link>
          ))}
        </div>
      }
      semMargem
    >
      <FormularioComentario nivel={nivel} entidadeId={entidadeId} usuariosMencionaveis={usuariosMencionaveis} podeMarcarVisivel={podeMarcarVisivelAoCliente(ctx.perfil, alvo)} />
      {itens.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-cinza">
          {filtro === "comentarios" ? "Nenhum comentário ainda." : filtro === "historico" ? "Nenhuma alteração registrada." : "Nenhum comentário nem alteração registrada."}
        </p>
      ) : (
        <ol>
          {itens.map((item) => (item.tipo === "COMENTARIO"
            ? <ItemDeComentario key={`comentario-${item.id}`} comentario={item.comentario} podeRetirarDoPortal={ctx.perfil === "ADMIN"} />
            : <ItemDeEvento key={item.id} evento={item.evento} />))}
        </ol>
      )}
      {temMais && (
        <div className="border-t border-linha px-5 py-3 text-center">
          <Link href={href(filtro, limite + LIMITE_INICIAL_DA_LINHA)} scroll={false} className="text-[13px] font-semibold text-azul-esc hover:underline">Mostrar mais</Link>
        </div>
      )}
      {mostraEventos && anteriorAoRegistro && (
        <p className="border-t border-linha px-5 py-3 text-xs text-faint">Alterações feitas antes de 02/12/2026 não foram registradas.</p>
      )}
    </Cartao>
  );
}
