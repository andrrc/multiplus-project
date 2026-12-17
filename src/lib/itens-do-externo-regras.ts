import { calcularDiasRestantes } from "@/lib/datas";
import type { ItemDoExterno } from "@/lib/itens-do-externo";

export function organizarItensDoExterno(itens: ItemDoExterno[], diasAmareloAte: number, hoje = new Date()) {
  const paraFazer = itens.filter((item) => item.situacaoEnvio === "para_enviar");
  const devolvidas = itens.filter((item) => item.situacaoEnvio === "devolvida");
  const aguardando = itens.filter((item) => item.situacaoEnvio === "aguardando");
  const concluidas = itens.filter((item) => item.situacaoEnvio === "concluida");
  let atrasadas = 0;
  let proximas = 0;
  for (const item of itens) {
    if (item.situacaoEnvio === "concluida" || !item.prazo || item.emConferenciaDesde) continue;
    const dias = calcularDiasRestantes(item.prazo, hoje);
    if (dias < 0) atrasadas += 1;
    else if (dias <= diasAmareloAte) proximas += 1;
  }
  return { paraFazer, devolvidas, aguardando, concluidas, atrasadas, proximas };
}
