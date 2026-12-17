"use client";

import type { Perfil } from "@prisma/client";
import Link from "next/link";
import { menuDoPerfil, type ItemMenu } from "@/lib/navegacao";
import type { LinkDocumentos } from "@/lib/pasta-drive-regras";
import { IconePasta, IconePerfil, IconeRota } from "./icones-shell";
import { NavLink } from "./nav-link";

// A organização é visual: a lista de rotas e permissões continua em menuDoPerfil.
const gruposAdmin = [
  { titulo: "Dia a dia", rotas: ["/painel", "/agenda", "/notificacoes"] },
  { titulo: "Trabalho", rotas: ["/projetos", "/tarefas", "/subtarefas"] },
  { titulo: "Cadastros", rotas: ["/clientes", "/usuarios"] },
  { titulo: "Configurações", rotas: ["/etiquetas", "/configuracoes"] },
];
const gruposEquipe = [
  { titulo: "Dia a dia", rotas: ["/painel", "/minha-agenda", "/minhas-tarefas", "/minhas-notificacoes"] },
  { titulo: "Trabalho", rotas: ["/meus-projetos", "/meus-clientes"] },
];
const gruposInterno = [
  { titulo: "Dia a dia", rotas: ["/painel", "/minha-agenda", "/minhas-notificacoes"] },
  { titulo: "Trabalho", rotas: ["/meus-projetos", "/minhas-tarefas"] },
  { titulo: "Consulta", rotas: ["/meus-clientes"] },
];

/** "Meu perfil" fica no rodapé do menu (ícone ao lado do nome), não na lista de itens. */
const ROTAS_FORA_DA_LISTA = new Set(["/meu-perfil", "/busca"]);

const ATALHOS_EXTERNOS = [
  { href: "/minhas-tarefas", rotulo: "Tarefas" },
  { href: "/minhas-notificacoes", rotulo: "Avisos" },
  { href: "/instrucoes", rotulo: "Instruções" },
  { href: "/meu-perfil", rotulo: "Perfil" },
];

export function NavegacaoCelularExterno({ naoLidas }: { naoLidas: number }) {
  const rotas = new Set(menuDoPerfil("ADMIN_EXTERNO").map((item) => item.href));
  return (
    <nav aria-label="Menu do colaborador externo"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-linha bg-branco pb-[env(safe-area-inset-bottom)] lg:hidden">
      {ATALHOS_EXTERNOS.filter(({ href }) => rotas.has(href)).map(({ href, rotulo }) => (
        <NavLink key={href} href={href} naBarraInferior>
          <span className="relative">
            {href === "/meu-perfil" ? <IconePerfil /> : <IconeRota href={href} />}
            {href === "/minhas-notificacoes" && naoLidas > 0 && (
              <span aria-label={`${naoLidas} ${naoLidas === 1 ? "aviso não lido" : "avisos não lidos"}`}
                className="absolute -top-1.5 left-full -ml-1 rounded-full bg-critico px-1 text-[10px] font-semibold tabular-nums text-branco">
                {naoLidas > 99 ? "99+" : naoLidas}
              </span>
            )}
          </span>
          {rotulo}
        </NavLink>
      ))}
    </nav>
  );
}

function Item({ item, naoLidas, excluir }: { item: ItemMenu; naoLidas: number; excluir?: string[] }) {
  const avisos = item.href === "/notificacoes" || item.href === "/minhas-notificacoes";
  return (
    <NavLink href={item.href} excluir={excluir}>
      <IconeRota href={item.href} />
      <span>
        {avisos ? "Avisos" : item.rotulo}
        {avisos && <span className="sr-only"> (Notificações)</span>}
      </span>
      {avisos && naoLidas > 0 && (
        <span
          aria-label={`${naoLidas} não lido${naoLidas === 1 ? "" : "s"}`}
          className="ml-auto min-w-[22px] rounded-full bg-branco/15 px-[7px] py-px text-center text-xs font-semibold tabular-nums text-branco"
        >
          {naoLidas > 99 ? "99+" : naoLidas}
        </span>
      )}
    </NavLink>
  );
}

/**
 * Fase 5.2 — "Documentos ↗" do cliente abre a pasta no Google Drive, em nova aba. Não é rota do sistema, por isso
 * fica fora de `MENU` (que também guarda as rotas) e só aparece com link cadastrado. Fase 5.2b: com mais de uma
 * pasta (empresa e unidades), leva ao cartão "Documentos" do Painel, que lista todas.
 */
function ItemDocumentos({ link }: { link: NonNullable<LinkDocumentos> }) {
  if (link.tipo === "painel") {
    return (
      <Link
        href={link.href}
        className="relative flex items-center gap-3 rounded-controle px-3 py-2 font-[family-name:var(--font-interface)] text-sm text-menu-texto hover:bg-branco/5 hover:text-branco max-lg:min-h-11"
      >
        <IconePasta />
        <span>Documentos</span>
      </Link>
    );
  }
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      className="relative flex items-center gap-3 rounded-controle px-3 py-2 font-[family-name:var(--font-interface)] text-sm text-menu-texto hover:bg-branco/5 hover:text-branco max-lg:min-h-11"
    >
      <IconePasta />
      <span>Documentos</span>
      <span aria-hidden="true" className="text-menu-inativo">↗</span>
      <span className="sr-only">(abre a pasta no Google Drive em nova aba)</span>
    </a>
  );
}

/** `tituloDoCliente`: o nome da empresa no grupo do menu do cliente, como no protótipo; sem ele, "Acompanhamento". */
export function NavegacaoPainel({ perfil, naoLidas = 0, linkDocumentos, tituloDoCliente }: {
  perfil: Perfil;
  naoLidas?: number;
  linkDocumentos?: LinkDocumentos;
  tituloDoCliente?: string | null;
}) {
  const itens = menuDoPerfil(perfil).filter((item) => !ROTAS_FORA_DA_LISTA.has(item.href));
  const grupos = perfil === "ADMIN" ? gruposAdmin
    : perfil === "ADMIN_INTERNO" ? gruposInterno
      : perfil === "CLIENTE" ? [{ titulo: tituloDoCliente || "Acompanhamento", rotas: ["/portal", "/portal/projetos", "/portal/relatorios"] }]
        : gruposEquipe;
  const porHref = new Map(itens.map((item) => [item.href, item]));
  const soltos = itens.filter((item) => !grupos.some((grupo) => grupo.rotas.includes(item.href)));
  // Sub-rota com item próprio (ex.: /portal/relatorios) não acende o item pai (/portal).
  const subrotas = (href: string) => itens.filter((outro) => outro.href.startsWith(`${href}/`)).map((outro) => outro.href);

  return (
    <>
      {grupos.map((grupo) => {
        const encontrados = grupo.rotas.flatMap((href) => {
          const item = porHref.get(href);
          return item ? [item] : [];
        });
        if (!encontrados.length) return null;
        return (
          <div key={grupo.titulo} role="group" aria-label={grupo.titulo} className="mt-[18px] first:mt-1">
            <p className="break-words px-3 pb-1.5 font-[family-name:var(--font-interface)] text-[11px] font-semibold uppercase tracking-[0.08em] text-menu-grupo">
              {grupo.titulo}
            </p>
            <div className="flex flex-col gap-0.5">
              {encontrados.map((item) => <Item key={item.href} item={item} naoLidas={naoLidas} excluir={subrotas(item.href)} />)}
              {perfil === "CLIENTE" && linkDocumentos && <ItemDocumentos link={linkDocumentos} />}
            </div>
          </div>
        );
      })}
      {soltos.map((item) => <Item key={item.href} item={item} naoLidas={naoLidas} />)}
    </>
  );
}
