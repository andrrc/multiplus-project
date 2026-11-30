# REVISÃO da tarefa etapa4c-mensagens — Mensagens do externo com a Múltiplus (etapa 4c)

> O revisor **não edita** a branch revisada. Revisor: **Codex** (relatório entregue pelo correio do Orca; salvo aqui pelo autor, sem mudança de conteúdo nas seções 1 a 5).

| Campo | Valor |
|---|---|
| **Tarefa** | `etapa4c-mensagens` (arquivo `docs/tarefas/etapa4c-mensagens.md`) |
| **Branch revisada** | `claude/etapa4c-mensagens`, no commit `0f79f68` (quatro commits sobre `origin/staging` em `5af3239`) |
| **Revisor** | codex (revisão estática; os resultados dos testes são os informados pelo autor) |
| **Data** | 2026-11-30 |
| **Veredito** | **pedir mudanças na primeira rodada; aprovada ao fim da terceira** (achados 1, 2, 4, 5 e 6 corrigidos; achado 3 decidido pelo usuário em 30/11/2026: item desativado segue a ocultação padrão; ressalva da seção 6 aceita pelo usuário) |

## 1. O que foi conferido

- Diff dos quatro commits, migration, políticas, funções, Server Action, rotas, renderização e testes. O worktree permaneceu limpo.
- Os três ramos de `comentario_alvo_acessivel` contra `20261002100000_area_exclusiva_cliente_sprint6`: os critérios de ADMIN e ADMIN_INTERNO são equivalentes aos anteriores e o CLIENTE continua negado. O `CREATE OR REPLACE` preserva o `GRANT`; as políticas de leitura e inserção e a rota de imagem seguem consultando sob RLS. A remoção do externo dos mencionáveis é coerente com a nova permissão, e o ajuste do teste RF-022 é legítimo (agora exige a ausência do externo atribuído e mantém a expectativa do cliente).
- Fluxo nominal dos avisos: o externo avisa ADMIN e internos ativos atribuídos ao projeto (sem o autor); a equipe avisa o dono da conversa; a seleção exclui CLIENTE, respeita a preferência por canal e reserva a chave da mensagem por destinatário; e-mail e aviso no sistema levam o título do item e o link, sem o texto.
- As telas renderizam o histórico no servidor; a jornada cobre os dois sentidos e a largura de 375 px e desktop com os dados das fixtures.

## 2. Achados

| # | Severidade | Arquivo e linha | Problema e cenário | Sugestão | Estado |
|---|---|---|---|---|---|
| 1 | Alta | `migration.sql:43` | O ramo da conversa própria não exige `ADMIN_EXTERNO`; `colaborador_responsavel_pelo_item` também aceita interno com responsabilidade direta. Quem passa de externo a interno e mantém o vínculo direto ainda lê o histórico sem a atribuição ao projeto. | Exigir `ADMIN_EXTERNO` e testar a mudança de perfil pela role restrita. | **Corrigido** (`54a4307`) |
| 2 | Média | `migration.sql:110` | O envio lê o estado sem trava e confere a responsabilidade antes de inserir; fechamento ou troca de responsável concorrente pode tornar as verificações obsoletas. | Serializar com a trava de tarefa e subtarefa da etapa 3. | **Corrigido** (`item_do_pedido_prazo(..., true)`) |
| 3 | Média | `projetos-tarefas.ts:755`, `comprovantes_etapa1/migration.sql:92` | A análise aprovada inclui itens desativados entre os que o externo lê e a equipe responde, mas a tela do colaborador exclui tarefas e subtarefas desativadas e a permissão do interno exige tarefa e cliente ativos. | Confirmar a regra com a pessoa responsável, alinhar tela e banco e testar. | **Aguarda decisão do usuário** |
| 4 | Média | `mensagens-item.ts:86` | A tela da equipe consulta usuários pela role dona para resolver nomes de conversas. | Resolver pelo contexto da aplicação. | **Corrigido** (`externoNome` na própria mensagem; sem consulta a usuários) |
| 5 | Média | `migration.sql:110`, `actions.ts:17` | Para quem não tem acesso, a resposta distingue item inexistente de item existente e vedado. | Uniformizar o erro. | **Corrigido** (mesmo erro; teste cobre item inexistente e vedado) |
| 6 | Baixa | `cartao.tsx:39` | Título e nomes no cartão sem quebra de palavra podem passar da largura a 375 px. | Permitir a quebra. | **Corrigido** (`[overflow-wrap:anywhere]`) |

## 3. O que está bom

- Histórico separado dos comentários, com autoria e destino definidos no banco; a role da aplicação só lê a tabela e o gatilho impede a alteração do conteúdo.
- Os testes cobrem leitura e escrita permitidas e negadas, troca de responsável, isolamento por subtarefa, os três níveis de comentários, preferências e deduplicação dos avisos. O corpo usa renderização como texto simples.

## 4. Falhas preexistentes

O primeiro início do servidor de desenvolvimento nas jornadas pode ser interrompido pelo aviso conhecido do Next (`npm run test:browser` no Git Bash, a partir de `origin/staging`); a repetição do script contorna.

## 5. Pergunta para a pessoa responsável

O histórico de um item **desativado** deve permanecer acessível ao externo responsável pela interface, com resposta disponível ao interno atribuído (como indicava a análise), ou deve seguir a ocultação padrão de itens desativados? A decisão define como alinhar as permissões da tela e do banco.

**Recomendação do autor:** seguir a ocultação padrão (RF-039 / ADR-008): o item desativado some das telas do externo e do interno, e só a administração o alcança (e continua lendo e respondendo). É o que o sistema já faz hoje, nada muda no código, e a análise passa a registrar que o texto "o externo lê o item desativado" não se aplica. Mudar para a outra regra exigiria uma exceção só para mensagens nas telas e nas políticas de leitura, sem uso real, porque o externo não chega à tela de um item desativado.

## 6. Reconferência das correções

**Terceira rodada (Codex, `7528515`):** achados 2 e 5 e a autorização antes da trava confirmados. **Ressalva aceita (a confirmar com o usuário):** um envio em andamento pode concluir se a remoção manual de atribuição confirmar entre a última leitura autorizada e o commit da mensagem (as transações não compartilham trava); para a resposta da equipe, o destinatário ainda pode receber o aviso. Efeito prático: uma mensagem enviada no mesmo instante da remoção, que some da leitura do externo logo depois. Sem vazamento de leitura. Fechar essa janela exigiria travar a tarefa em `removerAtribuicao`, mudança de outra regra.

**Segunda reconferência (Codex, `54a4307`):** achados 1, 4 e 6 confirmados; o 2 e o 5 tinham resíduos (trava antes da autorização; texto conferido antes do acesso), corrigidos pela nova ordem **acesso → texto → trava → revalidação → inserção** em `enviar_mensagem_item`, com teste de texto inválido por perfil. Sobre a remoção de atribuição manual sem a trava (`usuarios.ts`): mantida como está, pelo motivo registrado na seção 9 da tarefa (instantâneo novo por instrução; a mensagem enviada antes da remoção é válida e some da leitura do externo depois dela).

Verificações do autor depois de `54a4307`: 441 unitários; integração e smoke 407 (49 arquivos), com o banco de teste recriado; 13 jornadas, com o banco das jornadas recriado. **Atenção:** a migration não foi publicada e foi editada no lugar; quem já a aplicou localmente precisa recriar `multiplus_test` e `multiplus_test_e2e`, senão as telas que carregam mensagens quebram por falta da coluna `externoNome` (aconteceu na rodada de jornadas e foi resolvido recriando o banco).
