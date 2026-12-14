# Tarefas dos agentes

Esta pasta guarda o que Claude Code e Codex precisam para trabalhar em paralelo sem se atrapalhar: o registro das tarefas em andamento,
o modelo de tarefa e o modelo de relatório de revisão. O protocolo completo está em
[../colaboracao-multiagente.md](../colaboracao-multiagente.md).

## Como usar

1. Copie [MODELO-DE-TAREFA.md](MODELO-DE-TAREFA.md) para `docs/tarefas/<id>.md` (o id é o mesmo da branch: `claude/<id>` ou `codex/<id>`).
2. Preencha escopo, arquivos permitidos e proibidos, dependências e critérios de aceite. Uma tarefa sem isso não começa.
3. Registre a tarefa na tabela abaixo, **inclusive os arquivos compartilhados que ela reserva** (lista na seção 7 do protocolo).
4. Crie o ambiente: `bash scripts/agentes/novo-worktree.sh <claude|codex> <id>`.
5. Ao terminar, o agente preenche o "Resumo da implementação" no arquivo da tarefa e a pessoa atualiza o estado aqui.

O registro é de propósito simples: uma linha por tarefa. Quem integra o atualiza no merge para a `staging`, e quem cria uma tarefa nova
confere antes, em `origin/staging`, se o arquivo compartilhado que precisa já não foi reservado por outra tarefa.

## Estados

`proposta` (escrita, ainda sem aprovação) → `aprovada` → `em andamento` → `em revisão` → `integrada` ou `cancelada`.

## Tarefas em andamento

| ID | Título | Agente | Branch | Estado | Arquivos compartilhados reservados | Revisor | Atualizado em |
|---|---|---|---|---|---|---|---|
| [next-dev-cache-jornadas](next-dev-cache-jornadas.md) | Reaproveitar compilação nas jornadas | devin | `devin/1797251201-next-dev-cache-jornadas` | em andamento | `.github/workflows/ci.yml`, `playwright.config.ts` | Pessoa responsável (no PR) | 2026-12-14 |

## Tarefas encerradas

Depois do merge, a linha sai da tabela acima e vai para esta, só com ID, título, agente, data e número do Pull Request.

| ID | Título | Agente | Integrada em | Pull Request |
|---|---|---|---|---|
| [etapa2-analise](etapa2-analise.md) | Análise da etapa 2 dos comprovantes (o prazo para durante a conferência) | claude | 2026-11-23 | sem PR (merge local em `staging`) |
| [duplicar-projeto](duplicar-projeto.md) | Duplicar projeto | codex | 2026-11-23 | sem PR (merge local em `staging`); [revisão](duplicar-projeto-revisao.md) |
| [etapa2-prazo](etapa2-prazo.md) | Etapa 2 dos comprovantes (o prazo para durante a conferência) | claude | 2026-11-23 | sem PR (merge local em `staging`) |
| [pausa-prazo-visibilidade](pausa-prazo-visibilidade.md) | A pausa do prazo para quem lê o pedido mas não lê os arquivos | claude | 2026-11-24 | sem PR (merge local em `staging`) |
| [etapa3-pedido-prazo](etapa3-pedido-prazo.md) | Pedido de prazo e impedimento (etapa 3 dos comprovantes) | codex | 2026-11-24 | sem PR (merge local em `staging`); [revisão](revisao-etapa3-pedido-prazo.md) |
| [etapa4a-foto-exemplo](etapa4a-foto-exemplo.md) | Foto de exemplo do comprovante (etapa 4a) | codex | 2026-11-30 | sem PR (merge local em `staging`); [revisão](revisao-etapa4a-foto-exemplo.md) |
| [ci-minio](ci-minio.md) | MinIO no CI para as jornadas que gravam arquivo | claude | 2026-11-30 | sem PR (merge local em `staging`) |
| [etapa4b-instrucoes](etapa4b-instrucoes.md) | Página de Instruções de uso do externo (etapa 4b) | codex | 2026-11-30 | sem PR (merge local em `staging`); [revisão](revisao-etapa4b-instrucoes.md) |
| [etapa4c-mensagens](etapa4c-mensagens.md) | Mensagens do externo com a Múltiplus (etapa 4c) | claude | 2026-11-30 | sem PR (merge local em `staging`); [revisão](revisao-etapa4c-mensagens.md) |
| [ci-cd-velocidade](ci-cd-velocidade.md) | Acelerar o CI e o deploy (de ~15 para menos de 5 min por push) | claude | 2026-12-02 | sem PR (merge local em `staging`) |
