import Link from "next/link";
import { rotaPedidoPrazo, type PedidoComAlvo } from "@/lib/pedidos-prazo";
import { rotuloTipoPedido } from "@/lib/pedidos-prazo-regras";
import { quandoEnviado } from "@/lib/painel";
import { Cartao } from "@/ui/cartao";

export function PedidosPrazoPendentes({
  pedidos, perfil,
}: { pedidos: PedidoComAlvo[]; perfil: "ADMIN" | "ADMIN_INTERNO" }) {
  if (pedidos.length === 0) return null;
  return (
    <Cartao id="pedidos-prazo" titulo="Aguardando sua decisão" semMargem>
      <ul className="divide-y divide-linha">
        {pedidos.map((pedido) => {
          const tarefa = pedido.tarefa ?? pedido.subtarefa?.tarefa;
          if (!tarefa) return null;
          return (
            <li key={pedido.id} className="min-w-0 px-5 py-3.5 [overflow-wrap:anywhere] hover:bg-cabecalho">
              <p className="font-medium text-ink">
                <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-faint">{pedido.tarefa ? "Tarefa" : "Subtarefa"}</span>
                <Link href={rotaPedidoPrazo(perfil, tarefa.id, pedido.subtarefaId, pedido.id)} className="hover:text-azul-esc">
                  {pedido.tarefa?.nome ?? pedido.subtarefa?.titulo}
                </Link>
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-cinza">
                <span>{rotuloTipoPedido(pedido.tipo)}</span>
                <span>Enviado por {pedido.solicitadoPorNome} {quandoEnviado(pedido.solicitadoEm)}</span>
              </p>
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}
