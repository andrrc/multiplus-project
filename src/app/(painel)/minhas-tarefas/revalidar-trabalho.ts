import { revalidatePath } from "next/cache";

export function revalidarTrabalhoDoInterno() {
  revalidatePath("/painel");
  revalidatePath("/minhas-tarefas");
  revalidatePath("/meus-projetos");
  revalidatePath("/minha-agenda");
}
