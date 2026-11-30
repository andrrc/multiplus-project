import type { Perfil } from "@prisma/client";
import { formatarDataHoraBrasilia } from "@/lib/datas";
import type { AlvoMensagem, ConversaDoItem } from "@/lib/mensagens-item";
import { Cartao } from "@/ui/cartao";
import { FormularioMensagem } from "./formulario";

type Props = {
  tarefaId: string;
  alvo: AlvoMensagem;
  /** Nome do item, para a equipe saber de qual conversa se trata. */
  tituloDoItem: string;
  conversas: ConversaDoItem[];
  perfil: Perfil;
};

function Mensagens({ conversa, ehExterno }: { conversa: ConversaDoItem; ehExterno: boolean }) {
  if (conversa.mensagens.length === 0) return null;
  return (
    <ul className="space-y-2">
      {conversa.mensagens.map((mensagem) => (
        <li key={mensagem.id}
          className={`min-w-0 rounded-controle px-3 py-2 text-sm [overflow-wrap:anywhere] ${mensagem.doExterno ? "bg-papel" : "bg-azul-cl"}`}>
          <p className="text-xs text-cinza">
            {ehExterno && mensagem.doExterno ? "Você" : mensagem.autorNome} · {formatarDataHoraBrasilia(mensagem.criadoEm)}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap">{mensagem.texto}</p>
        </li>
      ))}
    </ul>
  );
}

/** A conversa de um item. O externo vê só a dele; a equipe vê uma por externo responsável (e as antigas, para consulta). */
export function CartaoMensagens({ tarefaId, alvo, tituloDoItem, conversas, perfil }: Props) {
  if (conversas.length === 0) return null;
  const ehExterno = perfil === "ADMIN_EXTERNO";
  return (
    <div id={`mensagens-${alvo.id}`} className="min-w-0 scroll-mt-24 [overflow-wrap:anywhere]">
      <Cartao titulo={ehExterno ? "Mensagens com a Múltiplus" : `Mensagens do colaborador externo: ${tituloDoItem}`}>
        <div className="space-y-5">
          {conversas.map((conversa) => (
            <section key={conversa.externoId} aria-label={ehExterno ? "Sua conversa" : `Conversa com ${conversa.externoNome}`}
              className="min-w-0 space-y-3">
              {!ehExterno ? (
                <h3 className="text-sm font-semibold">
                  {conversa.externoNome}
                  {!conversa.responsavel ? <span className="ml-2 text-xs font-normal text-cinza">não é mais o responsável</span> : null}
                </h3>
              ) : null}
              <Mensagens conversa={conversa} ehExterno={ehExterno} />
              {conversa.mensagens.length === 0 && conversa.podeEscrever ? (
                <p className="text-sm text-cinza">
                  {ehExterno ? "Escreva aqui para falar com a Múltiplus sobre este item." : "Ainda não há mensagens nesta conversa."}
                </p>
              ) : null}
              {conversa.podeEscrever ? (
                <FormularioMensagem tarefaId={tarefaId} alvo={alvo} externoId={ehExterno ? undefined : conversa.externoId}
                  rotulo={ehExterno ? "Sua mensagem" : `Responder a ${conversa.externoNome}`} />
              ) : ehExterno ? (
                <p className="text-sm text-cinza">Este item está fechado. Para falar com a Múltiplus, use os contatos em Instruções.</p>
              ) : (
                <p className="text-sm text-cinza">Esta conversa fica só para consulta: a pessoa não é mais responsável por este item.</p>
              )}
            </section>
          ))}
        </div>
      </Cartao>
    </div>
  );
}
