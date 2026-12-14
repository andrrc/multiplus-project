# TAREFA next-dev-cache-jornadas — reaproveitar compilação nas jornadas

| Campo | Valor |
|---|---|
| **ID** | next-dev-cache-jornadas |
| **Agente responsável** | devin |
| **Branch** | `devin/1797251201-next-dev-cache-jornadas`, a partir de `origin/staging` |
| **Worktree** | `~/repos/multiplus-next-dev-cache` |
| **Estado** | em andamento |
| **Quem aprovou o escopo** | Aprovação final na revisão do PR pelo responsável |
| **Revisor** | Pessoa responsável |

## 1. Objetivo

Reduzir os minutos de runner das duas partes das jornadas reaproveitando o cache de compilação do Next dev.

## 2. Contexto da funcionalidade

O CI já guarda o Chromium e as dependências Node, mas não a compilação do Turbopack. A mudança não altera dados, permissões, RLS ou regras de prazo.

## 3. Escopo

**Arquivos permitidos:** `.github/workflows/ci.yml`, `playwright.config.ts`, este arquivo e `docs/tarefas/README.md`.

**Arquivos compartilhados reservados:** `.github/workflows/ci.yml` e `playwright.config.ts`.

**Fora do escopo:** mudanças nos testes, workers, divisão em partes, asserções, cobertura e limites de tempo existentes.

## 4. Dependências

- O PR #12 já foi integrado a `staging`; o cache do Node permanece independente.

## 5. Contratos e interfaces relevantes

O Playwright encerra normalmente o servidor Linux das jornadas antes de salvar o cache. A janela de encerramento é limitada e não altera o limite de início do servidor nem o dos testes.

## 6. Critérios de aceite

- [ ] Comprovar que o cache do Turbopack é gravado após o encerramento pelo Playwright.
- [ ] Medir ganho líquido no CI (restauração + Playwright + gravação) por parte, sem mudar testes ou cobertura.
- [ ] Comparar p50/p90 com o baseline semanal e do mesmo dia, distinguindo a primeira execução das quentes do mesmo SHA.

## 7. Testes obrigatórios

- Executar as duas partes das jornadas no workflow, sem alterar os testes existentes.
- Conferir a restauração/gravação do cache e a contagem de testes nas execuções medidas.

## 8. Notas para o planejamento e as decisões

Manter o cache apenas se o ganho líquido justificar a transferência e a gravação.

## 9. Resumo da implementação

- Verificação local com Next 16.5.1 e Playwright 1.64.1: o encerramento por SIGTERM com a espera pelo Turbopack deixou arquivos de cache em disco.
- Medições no CI: pendentes.
