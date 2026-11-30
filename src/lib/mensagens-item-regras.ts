import type { Perfil } from "@prisma/client";

export const LIMITE_TEXTO_MENSAGEM = 2000;
export const ERRO_TEXTO_MENSAGEM = "Escreva uma mensagem de até 2.000 caracteres.";

/** Texto simples, sem anexo: tira os espaços das pontas e confere o tamanho, como a função do banco confere de novo. */
export function validarTextoMensagem(valor: string): string {
  const texto = valor.trim();
  if (!texto || [...texto].length > LIMITE_TEXTO_MENSAGEM) throw new Error(ERRO_TEXTO_MENSAGEM);
  return texto;
}

/** Onde a conversa de um item abre para cada perfil: a administração na tela de tarefa, os demais na do colaborador. */
export function rotaDaConversa(perfil: Perfil, tarefaId: string, subtarefaId: string | null): string {
  const rota = perfil === "ADMIN" ? "/tarefas" : "/minhas-tarefas";
  const consulta = subtarefaId ? `?subtarefa=${encodeURIComponent(subtarefaId)}` : "";
  return `${rota}/${encodeURIComponent(tarefaId)}${consulta}#mensagens-${encodeURIComponent(subtarefaId ?? tarefaId)}`;
}

/** O aviso leva só o aviso e o link: o texto da mensagem fica no sistema. */
export function textoDoAvisoDeMensagem(tituloDoItem: string, doExterno: boolean) {
  return {
    titulo: doExterno ? "Nova mensagem do colaborador" : "Nova mensagem da Múltiplus",
    mensagem: `Há uma nova mensagem em “${tituloDoItem}”. Abra o item para ler${doExterno ? " e responder" : ""}.`,
  };
}
