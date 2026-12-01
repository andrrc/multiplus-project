# TAREFA ci-cd-velocidade — acelerar o CI e o deploy

> Campo sem resposta fica como **pendente de validação**, nunca como suposição. Escopo pedido pelo usuário em 2026-12-02, a partir de um diagnóstico do push da `staging` (execução 46711265903, 18:08 → 18:24).

| Campo | Valor |
|---|---|
| **ID** | `ci-cd-velocidade` |
| **Agente responsável** | claude |
| **Branch** | `claude/ci-cd-velocidade` (criada a partir de `origin/staging`) |
| **Worktree** | `C:\Users\andre\orca\workspaces\multiplus-project\ci-cd-velocidade` (criado pelo Orca) |
| **Estado** | em andamento (entrega 1 feita; entregas 2 e 3 aguardam aprovação) |
| **Quem aprovou o escopo** | o usuário, em 2026-12-02, para o worktree e a entrega 1; as entregas 2 e 3 mudam o caminho do deploy e dependem de aprovação própria |
| **Revisor** | o usuário (muda CI, Docker e deploy, arquivos reservados) |
| **Criada em** | 2026-12-02 |

## 1. Objetivo

Um push na `staging` leva cerca de 15 minutos até o deploy terminar: 6,5 min do job de testes e 9 min do job de deploy, que só começa quando o primeiro acaba. Reduzir isso sem perder o que o pipeline garante hoje (a suíte vermelha bloqueia o deploy e o `/api/health` confirma que a aplicação subiu).

## 2. Contexto (medido na execução 46711265903, conferido no repositório)

| Etapa | Tempo |
|---|---|
| Job 1, testes (GitHub) | 6,5 min: Playwright 2m48s, Vitest 1m21s, `npm ci` 1m07s, typecheck, lint e Chromium ~50s |
| Job 2, deploy (só depois do job 1) | 9 min: envio do pacote 1m44s (6 s no deploy anterior, foi rede), `npm ci` no Docker da VPS 1m54s, gravação da imagem `multiplus-migrate` 1m20s, `next build` na VPS 2m20s, resto ~40 s |

- **O cache do `npm ci` na VPS quase nunca vale.** No estágio `deps` do `Dockerfile`, `COPY prisma ./prisma` vem **antes** do `RUN npm ci` (linhas 9 e 10). Qualquer migration nova muda a pasta `prisma/` e invalida o cache dali para baixo: o `npm ci` roda de novo e a imagem `migrate` (que parte de `deps`) é regravada com o `node_modules` inteiro. O projeto cria migration quase todo commit.
- **Não há `postinstall`** no `package.json`, então o `npm ci` não precisa da pasta `prisma/`. O `builder` já roda `npx prisma generate` depois do `COPY . .`.
- Os estágios `migrator` e `seeder` partem de `deps` e usam `prisma/` (migrations, schema e seed): é por isso que a pasta foi copiada cedo.
- O build é feito na VPS (compartilhada com outros projetos) e só depois dos testes; o CI roda tudo num job só, em sequência.
- A VPS não é o gargalo (carga 0,4, 8 GB livres, disco em 15%): o problema é a montagem do pipeline.

## 3. Entregas

1. **Cache do `npm ci` no Dockerfile** (esforço baixo, ~3 min por deploy). `deps` passa a ter só `package.json`, `package-lock.json` e o `npm ci`; `migrator` e `seeder` copiam `prisma/` depois. Migration nova deixa de invalidar o `npm ci`. **Feita nesta tarefa.**
2. **Build da imagem no GitHub Actions** (~5 a 6 min por deploy): um job em paralelo com os testes gera a imagem e a publica no GHCR; o deploy na VPS só baixa e sobe. Tira também o build da VPS compartilhada. **Pendente de aprovação:** muda `ci.yml`, `ops/deploy.sh` e `docker-compose.yml`, exige permissão `packages: write` e uma credencial de leitura do GHCR na VPS (secret novo), e a imagem passa a ser a mesma que os testes viram.
3. **CI em jobs paralelos** (~2 a 3 min): typecheck e lint, Vitest e Playwright em jobs separados (cada um com o seu Postgres e MinIO), cache do Chromium, e o `deploy` com `needs` dos três. **Pendente de aprovação:** muda o gate descrito no cabeçalho do `ci.yml`.

## 4. Escopo

**Permitido:** `Dockerfile` (entrega 1); `.github/workflows/ci.yml`, `ops/deploy.sh` e `docker-compose.yml` só depois da aprovação das entregas 2 e 3; esta tarefa e o registro em `docs/tarefas/README.md`.

**Proibido:** código de aplicação, testes e configuração de teste; migrations; o conteúdo do `.env` de produção; qualquer publicação (`git push`) sem pedido do usuário.

**Compartilhado reservado:** `Dockerfile`, `.github/workflows/ci.yml`, `ops/deploy.sh` e `docker-compose.yml`.

## 5. Critérios de aceite

- [ ] Entrega 1: com uma migration nova (e nada mais mudando), o `docker build` reaproveita o estágio `deps` (o `npm ci` aparece como `CACHED`); com o `package-lock.json` alterado, ele roda de novo.
- [ ] As imagens `migrator`, `seeder`, `storage-init` e `runner` continuam com o que usam (`prisma/` com migrations e `seed.ts`, `node_modules`).
- [ ] O `compose config` continua válido e nada do job `deploy` muda na entrega 1.
- [ ] Entregas 2 e 3 (se aprovadas): o gate `needs` continua bloqueando o deploy com a suíte vermelha, e o `/api/health` continua sendo o último passo.

## 6. Testes

- Entrega 1: `docker build --target deps` e `--target migrator` duas vezes, com uma pasta de migration de teste criada entre as duas (removida depois), e o mesmo com o `package-lock.json` tocado; conferir o que fica `CACHED`.
- Entregas 2 e 3: a prova final é a execução do CI depois do push, que é do usuário decidir.

## 7. Resumo da implementação (preenchido ao terminar)

**Entrega 1 (feita em 2026-12-02, sem commit até o usuário pedir).** `Dockerfile`: o estágio `deps` ficou só com `package.json`, `package-lock.json` e o `npm ci`; `migrator` e `seeder` ganharam `COPY prisma ./prisma` (o `seeder` perdeu o `COPY prisma/seed.ts`, que já vem na pasta). Medido no Docker local, em quatro construções:

| Construção | `npm ci` |
|---|---|
| primeira, do zero | rodou (75,7 s) |
| com uma migration nova e mais nada mudando | **`CACHED`** (e `deps`, `migrator` e `seeder` também) |
| `seeder` e `storage-init` depois dela | construíram sem erro; `deps` continuou `CACHED` |
| com o `package-lock.json` alterado | rodou de novo (correto) |

O `migrator` continua com `prisma/` (`migrations`, `schema.prisma` e `seed.ts`) e `node_modules/.bin/prisma`. Pasta de migration de teste e alteração do lock foram desfeitas, e as imagens de teste, removidas. Na VPS o ganho esperado é o `npm ci` de 1m54s e a regravação da imagem `migrate` (1m20s) deixarem de ocorrer quando só uma migration mudou.

**Entregas 2 e 3:** pendentes de aprovação do usuário (seção 3).
