/**
 * Apoio da jornada encadeada (`jornada-perfis.spec.ts`): convite do primeiro administrador, entrada pelo link de definir
 * senha, uma sessão de navegador por perfil e conferências comuns de layout.
 */
import { expect, type Browser, type Page } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { aguardarHidratacao } from "../hidratacao";

export const SENHA_TESTE = "SenhaForte123!";
export const URL_BASE = "http://localhost:3105";
export const CELULAR = { width: 375, height: 812 } as const;
export const DESKTOP = { width: 1280, height: 800 } as const;

/**
 * Cria o administrador e o convite dele, como faz o `prisma/seed.ts`: é o único dado semeado da jornada. Devolve o token
 * cru, que só existe aqui (o banco guarda o hash).
 */
export async function criarAdminComConvite(db: PrismaClient, nome: string, email: string) {
  const token = randomBytes(32).toString("hex");
  const usuario = await db.usuario.create({ data: { nome, email, perfil: "ADMIN" } });
  await db.tokenAcesso.create({ data: {
    usuarioId: usuario.id,
    tipo: "DEFINIR_SENHA",
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiraEm: new Date(Date.now() + 3_600_000),
  } });
  return { usuarioId: usuario.id, token };
}

/** Abre o link de definir senha (link completo ou só o token), cria a senha e espera sair das telas públicas. */
export async function definirSenhaEEntrar(page: Page, linkOuToken: string, senha = SENHA_TESTE) {
  const destino = linkOuToken.includes("/definir-senha")
    ? new URL(linkOuToken).pathname + new URL(linkOuToken).search
    : `/definir-senha?token=${linkOuToken}`;
  await page.goto(destino);
  const campo = page.getByLabel("Nova senha");
  await aguardarHidratacao(campo);
  await campo.fill(senha);
  await page.getByLabel("Confirmar senha").fill(senha);
  await page.getByRole("button", { name: "Definir senha e entrar" }).click();
  await expect(page).not.toHaveURL(/\/(login|definir-senha)/);
}

/** Entra pelo formulário de login (e-mail e senha). */
export async function entrarComSenha(page: Page, email: string, senha = SENHA_TESTE) {
  await page.goto("/login");
  const campo = page.getByLabel("E-mail");
  await aguardarHidratacao(campo);
  await campo.fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

/** Uma sessão de navegador separada (cookies próprios) para cada perfil da jornada. */
export async function novaSessao(browser: Browser, viewport: { width: number; height: number }) {
  const contexto = await browser.newContext({ baseURL: URL_BASE, viewport });
  return { contexto, page: await contexto.newPage() };
}

export const semRolagemLateral = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** CPF válido e aleatório (com os dígitos verificadores), para o cadastro de cliente pessoa física. */
export function gerarCpf(): string {
  const base = Array.from({ length: 9 }, () => randomInt(10));
  if (base.every((digito) => digito === base[0])) base[0] = (base[0] + 1) % 10;
  const digito = (numeros: number[]) => {
    const soma = numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  const primeiro = digito(base);
  const segundo = digito([...base, primeiro]);
  return [...base, primeiro, segundo].join("");
}
