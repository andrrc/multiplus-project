import type { Perfil } from "@prisma/client";
import { auth, signOut } from "@/server/auth";
import { obterContexto } from "@/server/auth/contexto";
import { contarNotificacoesNaoLidas } from "@/lib/notificacoes";
import { buscarPastasDriveDoCliente } from "@/lib/pasta-drive";
import { linkDoMenuDocumentos, type LinkDocumentos } from "@/lib/pasta-drive-regras";
import { podeGerarToastsDemonstracao } from "@/lib/notificacoes-toasts";
import { carregarShellDoCliente } from "@/lib/portal-cliente";
import Link from "next/link";
import { BotaoNovo } from "./botao-novo";
import { CampoBusca } from "./busca/campo-busca";
import { CascaPainel } from "./casca-painel";
import { IconePerfil, IconeSair } from "./icones-shell";
import { NavegacaoCelularExterno, NavegacaoPainel } from "./navegacao-painel";
import { BarraDoCliente } from "./portal/barra-do-cliente";
import { ToastNotifications } from "./toast-notifications";

/**
 * Rótulos exibidos ao usuário (reunião de aprovação da Sprint 2) — os valores do enum
 * `Perfil` no banco (ADMIN_INTERNO/ADMIN_EXTERNO) não mudam, só o texto na UI/e-mails.
 * O perfil da Talita aparece como "Administração" (rótulo neutro, decidido em 13/11/2026).
 */
const NOME_PERFIL: Record<string, string> = {
  ADMIN: "Administração",
  ADMIN_INTERNO: "Colaborador interno",
  ADMIN_EXTERNO: "Colaborador externo",
  CLIENTE: "Cliente",
};

/** RF-043 — o menu mostra só o que o perfil acessa; item inacessível não aparece. */
function Navegacao({ perfil, naoLidas, linkDocumentos, empresa }: { perfil: Perfil; naoLidas: number; linkDocumentos: LinkDocumentos; empresa?: string | null }) {
  return <NavegacaoPainel perfil={perfil} naoLidas={naoLidas} linkDocumentos={linkDocumentos} tituloDoCliente={empresa} />;
}

function BotaoSair({ classe }: { classe: string }) {
  return (
    <form action={async () => {
      "use server";
      await signOut({ redirectTo: "/login" });
    }}>
      <button type="submit" title="Sair" aria-label="Sair" className={classe}><IconeSair /></button>
    </form>
  );
}

/** O cliente vê o cargo ao lado do perfil e o nome do interno pode quebrar linha. */
function BlocoUsuario({ nome, perfil, cargo }: { nome?: string | null; perfil: string; cargo?: string | null }) {
  const inicial = (nome ?? "?").trim().charAt(0).toUpperCase();
  const classeNome = perfil === "ADMIN_INTERNO" ? "break-words" : "truncate";
  const classeIcone =
    "flex h-11 w-11 items-center justify-center rounded-controle text-menu-inativo hover:bg-branco/10 hover:text-branco lg:h-8 lg:w-8";
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-tinta2 font-[family-name:var(--font-interface)] text-sm font-semibold text-branco"
      >
        {inicial}
      </span>
      <div className="min-w-0 leading-snug">
        <p className={`${classeNome} font-[family-name:var(--font-interface)] text-sm font-medium text-branco`}>{nome}</p>
        <p className="break-words text-xs text-menu-inativo">{NOME_PERFIL[perfil] ?? perfil}{perfil === "CLIENTE" && cargo ? ` · ${cargo}` : ""}</p>
      </div>
      <div className="ml-auto flex shrink-0 gap-0.5">
        <Link href="/meu-perfil" title="Meu perfil" aria-label="Meu perfil" className={classeIcone}>
          <IconePerfil />
        </Link>
        <BotaoSair classe={classeIcone} />
      </div>
    </div>
  );
}

/** O "Novo" do colaborador interno: só tarefa e subtarefa, nos projetos atribuídos a ele (Fase 3b). */
const ATALHOS_DO_INTERNO = [
  { href: "/meus-projetos/nova-tarefa", rotulo: "Nova tarefa" },
  { href: "/meus-projetos/nova-subtarefa", rotulo: "Nova subtarefa" },
];

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const ctx = await obterContexto();
  const usuario = session!.user;
  const [naoLidas, pastas, shellDoCliente] = await Promise.all([
    ctx.perfil === "CLIENTE" ? 0 : contarNotificacoesNaoLidas(ctx),
    buscarPastasDriveDoCliente(ctx),
    ctx.perfil === "CLIENTE" ? carregarShellDoCliente(ctx) : null,
  ]);
  const linkDocumentos = linkDoMenuDocumentos(pastas);

  return (
    <>
      <CascaPainel
        navegacao={<Navegacao perfil={ctx.perfil} naoLidas={naoLidas} linkDocumentos={linkDocumentos} empresa={shellDoCliente?.empresa} />}
        rodape={<BlocoUsuario nome={usuario.name} perfil={ctx.perfil} cargo={shellDoCliente?.cargo} />}
        acoes={ctx.perfil === "ADMIN" ? <BotaoNovo /> : ctx.perfil === "ADMIN_INTERNO" ? <BotaoNovo atalhos={ATALHOS_DO_INTERNO} /> : undefined}
        busca={ctx.perfil === "ADMIN" || ctx.perfil === "ADMIN_INTERNO" ? <CampoBusca /> : undefined}
        barra={shellDoCliente ? <BarraDoCliente unidades={shellDoCliente.unidades} /> : undefined}
        navegacaoInferior={ctx.perfil === "ADMIN_EXTERNO" ? <NavegacaoCelularExterno naoLidas={naoLidas} /> : undefined}
        acaoCelular={ctx.perfil === "ADMIN_EXTERNO" ? <BotaoSair classe="grid h-11 w-11 place-items-center rounded-controle text-ink hover:bg-papel lg:hidden" /> : undefined}
      >
        {children}
      </CascaPainel>
      {ctx.perfil !== "CLIENTE" && <ToastNotifications
        usuarioId={ctx.usuarioId}
        versaoSessao={session!.user.versaoSessao}
        perfil={ctx.perfil}
        naoLidasIniciais={naoLidas}
        demoDisponivel={podeGerarToastsDemonstracao(ctx.perfil, process.env.NODE_ENV)}
      />}
    </>
  );
}
