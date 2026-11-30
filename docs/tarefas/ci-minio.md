# TAREFA ci-minio — MinIO no CI para as jornadas que gravam arquivo

> Campo sem resposta fica como **pendente de validação**, nunca como suposição. Escopo aprovado pelo usuário em 2026-11-30, na revisão cruzada da 4b ([revisao-etapa4b-instrucoes.md](revisao-etapa4b-instrucoes.md), pergunta 1): subir um MinIO no CI, em vez de trocar as jornadas por semeadura no banco.

| Campo | Valor |
|---|---|
| **ID** | `ci-minio` |
| **Agente responsável** | claude |
| **Branch** | `claude/ci-minio` (criada a partir de `origin/staging`) |
| **Worktree** | `C:\Users\andre\orca\workspaces\multiplus-project\ci-minio` (criado pelo Orca) |
| **Estado** | integrada em 2026-11-30 |
| **Quem aprovou o escopo** | o usuário, em 2026-11-30 |
| **Revisor** | o usuário (muda CI, arquivo reservado) |
| **Criada em** | 2026-11-30 |

## 1. Objetivo

O CI da `staging` está vermelho desde a integração da 4a: a jornada `tests/browser/foto-exemplo.spec.ts` anexa uma foto pela tela, o que grava no MinIO, e o job só sobe o Postgres (`connect ECONNREFUSED 127.0.0.1:9000`). Como o job de deploy depende dele (`needs: verificacao`), **enquanto estiver vermelho nada é implantado**. A 4b traz outra jornada com o mesmo padrão. O CI passa a subir um MinIO de teste e a repassar as variáveis do storage, e as jornadas ficam como estão.

## 2. Contexto

- **Origem:** execução do CI de `493f02f` (`gh run view 46480468058 --log-failed`).
- **Storage:** `src/lib/storage.ts` lê `MINIO_ENDPOINT` (padrão `localhost`), `MINIO_PORT` (9000), `MINIO_USE_SSL`, `MINIO_ROOT_USER` (padrão `multiplus`), `MINIO_ROOT_PASSWORD` (padrão vazio) e `MINIO_BUCKET`; `garantirBucketPrivado()` cria o bucket na primeira gravação, então o CI não precisa criá-lo.
- **Imagem (mudou durante a tarefa):** a do `docker-compose.yml` (`quay.io/minio/minio@sha256:14cea4...`) **não é mais baixável**: o `quay.io` responde 401 ao digest, o Docker Hub (`minio/minio`) nega acesso e o binário em `dl.min.io` responde 410. O CI usa `bitnamilegacy/minio` (MinIO 2025.4.22 reempacotado, sem atualizações), fixada por digest (`sha256:50cec18ac4184af4671a78aedd5554942c8ae105d51a465fa82037949046da01`). Serve só para teste (nasce e morre com o job, sem dado real). Essa imagem não precisa do argumento `server /data`.
- **Playwright:** `webServer.env` é somado ao ambiente do processo, então as variáveis do job chegam ao servidor das jornadas sem mexer em `playwright.config.ts`.
- Esta tarefa muda **CI**, que é arquivo compartilhado reservado. Não muda dado, permissão, RLS nem regra de prazo.

## 3. Escopo

**Permitido:**

- `.github/workflows/ci.yml` (**reservado por esta tarefa**): variáveis do MinIO no `env` do job `verificacao` e um passo que sobe o contêiner e espera ficar saudável, antes de "Suíte completa".
- `docs/pendencias-antes-producao.md` e `docs/funcionalidades/desenvolvimento-local.md`, só para registrar a dependência do CI no MinIO.
- Esta tarefa e o registro em `docs/tarefas/README.md`.

**Proibido:** qualquer arquivo de aplicação, de teste ou de configuração de teste (`playwright.config.ts`, `vitest*.mts`, `tests/**`); a etapa 4b e o que o Codex edita; `package*.json`; `ops/`; Docker; o job `deploy`; `docs/analises/planejamento-diferencas-prototipos.md` e `docs/decisoes-desenvolvimento.md` (notas na seção 8).

**Compartilhado reservado:** `.github/workflows/ci.yml`.

## 4. Dependências

- Precisa estar integrada antes de: `etapa4b-instrucoes` (a jornada dela depende deste MinIO).
- Depende de: nenhuma.

## 5. Contratos

- Senha efêmera do runner no `env`, como as do Postgres (o MinIO nasce e morre com o job): usuário e senha com o mínimo que o MinIO exige (senha de 8 caracteres ou mais).
- O passo usa `docker run` (mantém o digest explícito e a espera pela saúde do servidor) e **falha o job** se o MinIO não responder em `/minio/health/live` em até 30 segundos.
- Não alterar o job `deploy` nem o gate `needs: verificacao`.

## 6. Critérios de aceite

- [ ] O CI sobe o MinIO e as variáveis chegam ao servidor das jornadas; `foto-exemplo.spec.ts` passa no CI.
- [ ] Se o MinIO não subir, o passo falha com mensagem clara (e não as jornadas, depois, com erro de conexão).
- [ ] Nenhuma outra etapa do workflow muda; YAML válido.
- [ ] Teste local equivalente: o mesmo `docker run` numa porta livre, com o mesmo digest, e o `storage.ts` grava e lê um objeto nele.

## 7. Testes

- Validar o YAML localmente e rodar o passo equivalente no Docker, com o cliente `minio` do projeto (gravar e ler um objeto e criar o bucket).
- A prova final é a execução do CI depois do push (o usuário decide quando publicar; não acompanho o CI, só informo).

## 8. Notas para o planejamento e as decisões

Registrar a decisão "o CI sobe um MinIO de teste; as jornadas gravam arquivo de verdade" e a falha da revisão da 4a que a motivou.

## 9. Resumo da implementação (preenchido ao terminar)

- Commits e arquivos alterados: um commit em `claude/ci-minio` (`ci(minio): suba um MinIO de teste ...`), só `.github/workflows/ci.yml` (+29 linhas): variáveis `MINIO_*` no `env` do job e o passo "Subir o MinIO de teste", antes de "Suíte completa". Sem push.
- Decisões: imagem `bitnamilegacy/minio` por digest no lugar da oficial (indisponível, veja a seção 2); senha efêmera do runner no `env`.
- Verificações: YAML validado; o mesmo `docker run` numa porta livre ficou saudável na 2ª tentativa e o `storage.ts` do projeto (`garantirBucketPrivado`, `armazenarComprovante`, `lerObjeto`, `removerObjeto`) gravou e leu um objeto nele; o mesmo script sem MinIO falha, como no CI antigo. A prova final é a execução do CI depois do push (decisão do usuário).
- Pendências e riscos: (1) **produção**: `docker-compose.yml` fixa `quay.io/minio/minio@sha256:14cea4...`, que não baixa mais; hoje só funciona porque o servidor tem a imagem em cache, e uma máquina nova ou um `docker image prune` quebraria o deploy (registrado em `docs/pendencias-antes-producao.md`; é arquivo de `ops`/Docker, fora desta tarefa); (2) a imagem do CI não recebe atualizações.
