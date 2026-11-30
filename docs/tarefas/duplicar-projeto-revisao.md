# REVISÃO da tarefa duplicar-projeto — Duplicar projeto

> O revisor **não edita** a branch revisada. Este relatório foi escrito em um worktree de leitura dela (`claude/revisao-duplicar-projeto`, criada a partir do commit revisado) e vai à pessoa responsável. A correção, se houver, é do autor. Veja a seção 9 de [../colaboracao-multiagente.md](../colaboracao-multiagente.md).

| Campo | Valor |
|---|---|
| **Tarefa** | `duplicar-projeto` (arquivo `docs/tarefas/duplicar-projeto.md`) |
| **Branch revisada** | `codex/duplicar-projeto`, no commit `eeb53e0` (1 commit sobre `origin/staging`; a branch ainda não estava publicada no remoto quando a revisão começou) |
| **Revisor** | claude |
| **Data** | 2026-11-23 |
| **Veredito** | **aprovar com ressalvas** (nenhum achado crítico ou alto; dois achados médios de teste e três baixos) |

## 1. O que foi conferido

- [x] O escopo da tarefa foi respeitado. `git diff --stat origin/staging...codex/duplicar-projeto` lista 10 arquivos, todos permitidos: `src/lib/duplicar-projeto.ts` (novo), três arquivos novos em `src/app/(painel)/projetos/[id]/duplicar/`, uma linha em `src/app/(painel)/projetos/[id]/page.tsx`, os três testes novos, `docs/funcionalidades/projetos.md` e `docs/tarefas/duplicar-projeto.md`. Nenhum arquivo de `prisma/`, `src/ui/`, `navegacao.ts`, `globals.css`, `package*.json`, `src/lib/projetos-tarefas.ts`, CI ou configuração de testes foi tocado, e as notas de planejamento e decisões ficaram na seção 8 da tarefa.
- [x] Aderência ao `AGENTS.md` e à arquitetura: regra em `src/lib`, tela em `src/app`, nenhum componente novo em `src/ui`, comentários e mensagens em português.
- [x] Padrões de código, nomenclatura e comentários.
- [x] Segurança: permissão no servidor **e** no RLS. `duplicarProjeto` exige `ADMIN` no domínio (`src/lib/duplicar-projeto.ts:76`), a Server Action chama `exigirAdmin()` (`actions.ts:9`), a página usa `exigirAcessoARota("/projetos")`, rota que `navegacao.ts:26` limita a `ADMIN`, e o RLS recusa a criação de projeto pelos outros perfis (testado). A Server Action não repassa formulário: os dois argumentos vêm de `bind` e são revalidados na consulta (`id`, `clienteId`, `ativo`, `cliente.ativo`). Nenhum dado sensível é lido além do necessário (nada de valor contratado nem de documentos).
- [x] Tratamento de erros e mensagens: projeto inexistente, desativado ou de outro cliente devolve "Projeto ativo não encontrado neste cliente." ao formulário; o `redirect` fica fora do `try`.
- [x] Possíveis regressões: a única mudança em arquivo existente é um `Link` condicional por `projeto.ativo` no cabeçalho (`projetos/[id]/page.tsx:76`). Nenhuma função de `src/lib` ou componente de `src/ui` foi alterado, então não há outros usos a procurar.
- [x] Contratos e integrações: não há migration, rota `/api` nem mudança de assinatura. A numeração hierárquica vem dos gatilhos de `20261029120000_ids_hierarquicos`, que usam contador atômico (`INSERT ... ON CONFLICT DO UPDATE`) e participam da transação, então o rollback também desfaz a numeração. A cópia não dispara notificações (nada chama `dispararNotificacao*`).
- [x] Testes: cobrem o perfil permitido e os três negados; não afrouxam asserção; sem `skip`, `only` ou `todo`. Ver os achados 1 e 2.
- [x] Complexidade desnecessária, duplicação, dependência nova: nenhuma dependência nova. A gravação direta pelo Prisma em vez de `criarTarefa`/`criarSubtarefa` é **justificada**: `criarTarefa` exige prazo (`projetos-tarefas.ts`, "Informe um prazo válido."), e a cópia nasce sem datas.
- [x] Verificações rodadas: ver o resultado abaixo.

**Resultado das verificações (rodadas por mim no worktree de leitura, com o Postgres local no ar):** `bash scripts/agentes/verificar.sh --completo` — passou em 2026-11-23: arquivos sensíveis ok, typecheck ok, lint ok, 52 arquivos e 360 testes unitários, 43 arquivos e 343 testes de integração e smoke, e 8 jornadas de navegador (a do navegador repetiu uma vez, pela recusa conhecida do servidor do Next, e passou). Os números batem com os do resumo do autor. O rastro de erro de `loginAction` no log do servidor é de uma jornada de login inválido de outra tarefa, não da duplicação.

## 2. Achados

| # | Severidade | Arquivo:linha | O que está errado | Cenário em que falha | Sugestão |
|---|---|---|---|---|---|
| 1 | média | `tests/integration/duplicar-projeto.integration.test.ts:70-80` | A fixture não tem tarefa com **duas ou mais subtarefas ativas** nem tarefa **sem** subtarefa. Cada tarefa copiada tem exatamente uma subtarefa. O `createMany` de `duplicar-projeto.ts:101-103` (várias linhas num único `INSERT`) e o ramo `subtarefas.length > 0` falso nunca são exercitados. | Hoje a numeração funciona porque o contador é atômico e linha a linha, mas se alguém trocar o `createMany` por outra forma de gravação, ou mudar a ordem, nada acusa que a numeração da subtarefa (1, 2, 3...) saiu da ordem do original ou repetida. | Incluir na fixture uma tarefa com 2 ou 3 subtarefas ativas (e uma desativada no meio) e uma tarefa sem subtarefas, e afirmar `[["A", 1], ["B", 2]]` na cópia. |
| 2 | média | `tests/integration/duplicar-projeto.integration.test.ts:143-153` | O teste de atomicidade faz `ALTER TABLE "subtarefas" ADD CONSTRAINT ... NOT VALID` no banco compartilhado e a remove no `finally`. Funciona, mas é DDL numa tabela global (pede bloqueio exclusivo) e, se o processo morrer entre as duas instruções, a restrição fica no banco de teste. | Uma interrupção do teste (Ctrl+C, queda do processo) entre o `ADD` e o `DROP` deixa o `CHECK` no `multiplus_test`. O `globalSetup` recria o banco a cada execução, então o efeito é contido, mas o padrão é frágil e destoa dos demais testes. | Provocar a falha sem DDL: por exemplo, uma subtarefa de origem com `comprovanteQuantidade` inconsistente que quebre o `CHECK` existente ao ser copiada, ou um `vi.spyOn` no cliente transacional. Se a opção atual for mantida, registrar no cabeçalho do teste que ele altera o schema. |
| 3 | baixa | `src/app/(painel)/projetos/[id]/duplicar/page.tsx:12` | A página usa `buscarProjeto(ctx, id)` só para ler `nome` e `cliente.razaoSocial`. Essa função carrega o projeto com todas as tarefas, subtarefas, documentos e `valorContratado`. | Em projeto grande a confirmação faz uma consulta pesada para mostrar duas informações. O valor contratado não chega ao navegador, mas é lido sem necessidade. | Consulta enxuta (`select: { nome, clienteId, cliente: { select: { razaoSocial } } }`), na linha do que `camposOrigem` já faz na outra ponta. |
| 4 | baixa | `src/lib/duplicar-projeto.ts:75` e `actions.ts:8` | `clienteId` é argumento de `duplicarProjeto` e da Server Action, mas o projeto já determina o cliente. O parâmetro só serve para confirmar o vínculo (a tarefa pediu isso na seção 5) e está bem validado na consulta. | Nenhum cenário de falha; é redundância que obriga a página a repassar `projeto.clienteId`. | Manter se a intenção é defesa em profundidade; do contrário, derivar do projeto. Decisão do autor. |
| 5 | baixa | `src/lib/duplicar-projeto.ts:95-105` | A cópia grava uma tarefa por vez, em sequência, dentro de uma transação interativa (limite de 10 s em `prisma-app.ts`). | Projeto com centenas de tarefas pode se aproximar do limite. Para os tamanhos de hoje (dezenas de itens) não é problema. | Sem ação agora. Se os projetos crescerem, gravar as tarefas em lote e depois ligar as subtarefas. |

Não encontrei achado crítico nem alto: nenhum vazamento de dado, nenhuma permissão furada, nenhuma regra de negócio fora das cinco decisões da tarefa.

**Conferência das cinco decisões da seção 2 da tarefa:** (1) a subtarefa nasce `EM_ANDAMENTO` e o teste afirma isso; (2) os campos copiados são exatamente os listados, e o teste afirma a ausência de datas, status, comprovantes enviados, pedidos, comentários, documentos, valor, proposta, recorrência e responsáveis; (3) o nome é `Cópia de <nome>`; (4) a confirmação mostra o que será copiado e redireciona para o projeto novo; (5) só projeto, tarefa e subtarefa ativos são copiados (o teste inclui uma tarefa e uma subtarefa desativadas), e projeto desativado é recusado.

## 3. O que está bom

- Função pura `prepararCopiaDoProjeto`, separada da gravação, com teste unitário que usa uma origem cheia de campos que **não** devem ser copiados e exige igualdade estrita (`toStrictEqual`) com o resultado. É a melhor defesa contra copiar campo novo por engano no futuro.
- `satisfies Prisma.ProjetoSelect` em `camposOrigem`: o tipo da origem sai do próprio `select`, então a consulta e a cópia não divergem.
- O teste de integração compara o original **antes e depois** (`toEqual(original)`), incluindo documentos, comentários, valor e comprovantes, e verifica a autoria (`criadoPorNome`) preenchida pelo gatilho.
- Permissão testada nos dois níveis para os três perfis negados: o domínio recusa e a política de RLS recusa a criação de projeto.
- Atomicidade testada de verdade, com o projeto e as tarefas revertidos quando a subtarefa falha.
- Jornada de navegador que cobre cancelar sem criar nada, confirmar, abrir o projeto novo e a ausência de rolagem lateral a 375 px e no desktop.
- Escopo respeitado com disciplina: uma linha em arquivo existente, nenhum arquivo compartilhado tocado, nenhuma migration.

## 4. Falhas preexistentes encontradas

Nenhuma nos testes que rodei. Um ponto já documentado no protocolo: o servidor de desenvolvimento do Next pode recusar subir na primeira tentativa das jornadas (aviso de vulnerabilidade); o script repete uma vez.

## 5. Perguntas para a pessoa responsável

1. **Ordem de integração com a tarefa `etapa2-prazo`:** as duas editam `src/app/(painel)/projetos/[id]/page.tsx` (linhas diferentes) e acrescentam uma linha ao registro em `docs/tarefas/README.md`. Sugestão: integrar `duplicar-projeto` primeiro, por ser menor, e eu faço o rebase da `etapa2-prazo` depois.
2. **Status da subtarefa copiada** (decisão 1 da tarefa, já aprovada): fica `EM_ANDAMENTO` até a Fase 7. Quando o "A iniciar" da subtarefa entrar, a cópia e `solicitar_conclusao` precisam ser revistos juntos.
3. **Interação com a etapa 2 dos comprovantes:** a cópia leva a **configuração** de comprovante (`comprovanteExigido`, quantidade, instruções) sem prazo. Isso é coerente com a regra de pausa, que depende de pedido com arquivos, e não exige ajuste.
