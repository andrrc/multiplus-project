import type { Locator } from "@playwright/test";

/**
 * Espera o React hidratar o elemento antes de a jornada interagir com ele. Num campo controlado (como as buscas das listas),
 * o que se digita antes da hidratação é apagado quando ela termina e nenhum evento chega ao componente: a busca nunca é
 * aplicada e a jornada falha só quando a máquina está lenta. O React marca o elemento com `__reactProps$...` ao hidratar.
 */
export async function aguardarHidratacao(elemento: Locator): Promise<void> {
  await elemento.evaluate(async (no) => {
    for (let tentativa = 0; tentativa < 200; tentativa += 1) {
      if (Object.keys(no).some((chave) => chave.startsWith("__reactProps$"))) return;
      await new Promise((resolver) => setTimeout(resolver, 50));
    }
    throw new Error("O elemento não foi hidratado em 10 segundos.");
  });
}
