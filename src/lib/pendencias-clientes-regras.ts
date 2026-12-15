import { dataDeHojeEmSaoPaulo } from "@/lib/datas";
import { descricaoSemProximaEntrega, proximaEntrega } from "@/lib/lista-meus-projetos";

type TarefaComPrazo = { ativo: boolean; status: string; prazo: Date | null; emConferenciaDesde: Date | null };

export function proximoPrazoDoCliente<T extends TarefaComPrazo>(abertas: readonly T[], agora = new Date()) {
  const hoje = dataDeHojeEmSaoPaulo(agora);
  const tarefa = proximaEntrega(abertas.filter((item) => item.prazo && item.prazo.getTime() >= hoje));
  if (tarefa) return { tarefa, descricao: null };
  const temPrazoEmContagem = abertas.some((item) => item.prazo && !item.emConferenciaDesde);
  return { tarefa: null, descricao: temPrazoEmContagem ? "Sem prazo a vencer" : descricaoSemProximaEntrega(abertas) };
}
