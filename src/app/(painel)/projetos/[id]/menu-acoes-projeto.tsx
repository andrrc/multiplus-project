"use client";

import type { ReactNode } from "react";
import { ICONES_DO_MENU, MenuMaisAcoes } from "@/ui/menu-mais-acoes";

/**
 * "Mais ações" do cabeçalho do projeto, como no protótipo `sistema-gestao-multiplus/04-projeto`: exportar o PDF,
 * duplicar e, depois de um separador, desativar (que ainda pede confirmação). O menu em si é o `MenuMaisAcoes`.
 */
export function MenuAcoesProjeto({ urlPdf, urlDuplicar, desativar }: {
  urlPdf: string;
  urlDuplicar: string;
  desativar: { titulo: string; descricao: ReactNode; action: () => Promise<void> };
}) {
  return (
    <MenuMaisAcoes
      itens={[
        { rotulo: "Exportar PDF do projeto", href: urlPdf, icone: ICONES_DO_MENU.baixar, arquivo: true },
        { rotulo: "Duplicar projeto", href: urlDuplicar, icone: ICONES_DO_MENU.duplicar },
      ]}
      desativar={{ rotulo: "Desativar projeto", ...desativar }}
    />
  );
}
