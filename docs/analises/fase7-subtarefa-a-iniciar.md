# Análise: situação "A iniciar" da subtarefa (Fase 7)

- **Data:** 2026-12-03
- **Pedido original:** item "Status 'A iniciar' de subtarefa" do [planejamento](planejamento-diferencas-prototipos.md) (Fase 7, classe C). Na especificação dos protótipos (`telas-novas/sistema-gestao-multiplus/00-especificacao.md`, seção 6, item 4): "a subtarefa não tem o status 'A iniciar' e já nasce 'Em andamento'. Incluir." A Talita confirmou em 23/11/2026 que precisa e, na mesma data, que o duplicar projeto copia as subtarefas como "A iniciar".
- **Status:** **aprovada em 03/12/2026, com as cinco recomendações (1a a 5a), e implementada** (seção 10). A decisão 1 também foi perguntada à Talita no PDF de previsão; se a resposta dela for outra, ajusta-se só quem vê o botão "Começar".
- **Classe:** C. Muda um enum do banco, a regra de quem altera a situação da subtarefa (RN-004) e as regras que dizem se uma subtarefa está aberta.

## 1. O que o protótipo pede

1. A subtarefa ganha a situação **"A iniciar"**, antes de "Em andamento", como a tarefa já tem.
2. A subtarefa nova nasce "A iniciar". Na duplicação de projeto, as subtarefas copiadas também (resposta da Talita).
3. O protótipo **não diz** quem passa a subtarefa para "Em andamento". Essa pergunta foi para a Talita no PDF de previsão (etapa 7.1) e é a decisão 1 abaixo.

## 2. O que existe hoje

- **Enum.** `StatusSubtarefa` tem só `EM_ANDAMENTO`, `CONCLUIDO` e `CANCELADO`, sem `@map`: o banco guarda a chave. O padrão da coluna é `EM_ANDAMENTO`. A tarefa já tem `A_INICIAR` (com o rótulo "A iniciar" gravado no banco).
- **Quem muda a situação.**
  - A **administração** muda para qualquer situação (`atualizarStatusSubtarefa`, seletor na tela da tarefa).
  - O **responsável** (externo ou interno) não muda a situação diretamente: pede a conclusão (`solicitar_conclusao`) e a administração ou o interno do projeto decidem. O gatilho `subtarefas_enforce_rn004` recusa qualquer outra escrita de status vinda de quem não é administração.
  - O **interno do projeto** edita título, descrição, prazo e responsável (`editar_subtarefa_pelo_interno`) e cancela (`cancelar_item_pelo_interno`), mas não troca a situação da subtarefa.
- **"Aberta" hoje é `EM_ANDAMENTO`.** Muitas regras testam igualdade com `EM_ANDAMENTO` em vez de "não concluída nem cancelada". Com uma quarta situação, cada uma precisa ser revista (lista na seção 4).
- **Prazo e atraso.** O semáforo (`calcularPercentualEmDia`) e a cobrança (`item_do_pedido_prazo`) já tratam como aberta qualquer situação fora de concluída e cancelada: para eles, "A iniciar" funciona sem mudança. Os pontos que testam `EM_ANDAMENTO` direto (faixa de atrasados dos clientes, minhas pendências, aguardando outras pessoas) deixariam de contar a subtarefa "A iniciar" se não forem ajustados.

## 3. Proposta

1. **Nova situação `A_INICIAR`** no enum da subtarefa, com o rótulo "A iniciar" em todas as telas, no PDF e no histórico automático.
2. **Toda subtarefa nova nasce "A iniciar"**: criação pela administração (que continua podendo escolher outra situação no formulário), pelo interno, pelo responsável que cria subtarefas, ao duplicar tarefa, ao duplicar projeto e na próxima ocorrência de tarefa recorrente.
3. **"Aberta" passa a ser "A iniciar" ou "Em andamento"** em todas as regras. Uma subtarefa "A iniciar" com prazo vencido **está atrasada**, como a tarefa "A iniciar" já fica hoje.
4. **Passagem para "Em andamento"** conforme a decisão 1. A recomendação é dar ao responsável um botão **"Começar"**, e também fazer a passagem automática quando ele envia o primeiro comprovante ou pede a conclusão a partir de "A iniciar" (começar fica implícito). A administração continua mudando para qualquer situação.
5. **Voltar para "A iniciar"** só a administração, como já acontece com qualquer troca de situação fora do pedido de conclusão.
6. **Subtarefas que já existem** ficam como estão ("Em andamento"), sem conversão automática.

## 4. O que muda, ponto a ponto

**Banco (migrations novas; nenhuma migration publicada é alterada):**

| Ponto | Hoje | Passa a |
|---|---|---|
| Enum `StatusSubtarefa` | 3 valores | `ALTER TYPE ... ADD VALUE 'A_INICIAR' BEFORE 'EM_ANDAMENTO'`, numa migration **só para isso**: o Postgres não deixa usar o valor novo na mesma transação que o criou |
| Padrão da coluna `subtarefas.status` | `EM_ANDAMENTO` | `A_INICIAR` (segunda migration) |
| `subtarefas_enforce_rn004` (versão de `20261202140000_interno_edita_itens`) | só a administração troca a situação | aceita também a passagem `A_INICIAR` → `EM_ANDAMENTO` feita pelo responsável ou pelo interno do projeto, conforme a decisão 1, sem mudar nenhum outro campo |
| `solicitar_conclusao` (versão de `20261117120000_comprovantes_etapa1`) | exige `EM_ANDAMENTO` | aceita `A_INICIAR`; com a decisão 1a, passa a subtarefa para `EM_ANDAMENTO` antes de gravar o pedido, e o `statusAnterior` fica `EM_ANDAMENTO` |
| `registrar_arquivo_comprovante` (mesma migration) | exige `EM_ANDAMENTO` | aceita `A_INICIAR` (e, com a decisão 1a, passa para `EM_ANDAMENTO`) |
| `editar_subtarefa_pelo_interno` e `cancelar_item_pelo_interno` (Fase 3b) | só subtarefa `EM_ANDAMENTO`; o cancelamento em cascata da tarefa só cancela as `EM_ANDAMENTO` | aceitam as duas situações abertas; a cascata cancela também as "A iniciar" (hoje ficariam abertas numa tarefa cancelada) |
| Política de inserção do interno (`20261202120000_interno_cria_itens`) | exige `status = 'EM_ANDAMENTO'` | exige `A_INICIAR` |
| `duplicar_tarefa_pelo_interno` e `concluir_tarefa` (cópia das subtarefas na recorrência, versão de `20261124160000_foto_exemplo_comprovante`) | copiam como `EM_ANDAMENTO` | copiam como `A_INICIAR` (decisão 2) |
| `rotulo_do_status_do_historico` | não conhece `A_INICIAR` | "A iniciar" |
| `item_do_pedido_prazo` e `cobrar_responsavel` | já usam "não concluída nem cancelada" | sem mudança |

**Servidor e telas:**

- `projetos-tarefas.ts`: padrão das criações (linhas de `criarSubtarefa` e da criação pela tarefa), aprovação do pedido de conclusão (hoje exige `EM_ANDAMENTO`) e o filtro de subtarefas sem responsável.
- Regras de "aberta" que testam `EM_ANDAMENTO`: `clientes.ts` (clientes com atraso), `aguardando-outras-pessoas.ts`, `comprovantes-arquivos.ts`, `lista-meus-projetos.ts` (minhas pendências), `minhas-tarefas-lista.ts` e as páginas de tarefa, subtarefas, editar e cancelar do interno. A proposta é uma função única `subtarefaAberta(status)`, para não repetir a lista em cada lugar.
- Rótulos (`Record<StatusSubtarefa, string>` em 5 arquivos e no PDF): "A iniciar". O TypeScript acusa cada `Record` incompleto, o que ajuda a não esquecer nenhum.
- Botão **"Começar"** na tela do responsável (externo e interno) quando a subtarefa está "A iniciar" (decisão 1).
- `duplicar-projeto.ts`: as subtarefas copiadas usam o padrão da coluna, então passam a nascer "A iniciar" sem mudança de código (conferir no teste).
- Etiqueta visual "A iniciar" com o mesmo tom neutro que a tarefa "A iniciar" já usa.

## 5. Fora do escopo

- Converter subtarefas existentes para "A iniciar" (decisão 3).
- Contador novo de "não iniciadas" em painéis: o progresso continua "X de Y concluídas".
- Aviso ao responsável quando a subtarefa começa ou deixa de começar: é assunto da régua de avisos (Fase 6).
- Mudar as situações da tarefa: ela já tem "A iniciar".

## 6. Decisões que preciso de você

1. **Quem passa a subtarefa de "A iniciar" para "Em andamento"?** (pergunta também enviada à Talita)
   - **a) Recomendado:** o responsável, pelo botão "Começar"; e automaticamente quando ele envia o primeiro comprovante ou pede a conclusão. O interno do projeto também pode usar "Começar". A administração muda para qualquer situação.
   - b) Só a administração e o interno do projeto, manualmente.
   - c) Só automático (comprovante ou pedido de conclusão), sem botão.
2. **Onde a subtarefa nasce "A iniciar"?**
   - **a) Recomendado:** em todos os caminhos de criação, inclusive a próxima ocorrência da recorrência.
   - b) Em todos, menos na recorrência, que continua nascendo "Em andamento".
3. **Subtarefas que já existem:**
   - **a) Recomendado:** ficam "Em andamento". Não dá para saber, pelos dados, quais começaram de fato.
   - b) Passam para "A iniciar" as que não têm comprovante, pedido nem comentário.
4. **Atraso:** a subtarefa "A iniciar" com prazo vencido conta como atrasada?
   - **a) Recomendado:** sim, como a tarefa "A iniciar" hoje.
   - b) Não, até começar.
5. **Pedido de conclusão devolvido** de uma subtarefa que estava "A iniciar":
   - **a) Recomendado:** volta para "Em andamento", porque o pedido já a fez começar (com a decisão 1a).
   - b) Volta para "A iniciar".

## 7. Riscos

- **Enum no Postgres.** O valor novo exige uma migration separada antes de qualquer uso; já há precedente (`20261022110000_evento_conclusao_solicitada`). O deploy aplica as duas em ordem.
- **Regras espalhadas.** São cerca de 10 funções SQL e 15 arquivos de código que testam `EM_ANDAMENTO`. O risco é esquecer uma e deixar a subtarefa "A iniciar" fora de uma lista ou de um atraso. A função única e os testes por regra reduzem isso.
- **RN-004.** A passagem pelo responsável abre uma exceção nova no gatilho. Ela precisa aceitar só `A_INICIAR` → `EM_ANDAMENTO`, só para o atribuído (ou o interno do projeto), sem mexer em nenhum outro campo, como a regra de conclusão já faz.
- **Testes existentes.** Vários testes criam subtarefas e esperam `EM_ANDAMENTO` como padrão. Onde o teste depende disso, ele passa a informar a situação; nenhuma asserção é afrouxada.

## 8. Entregas

Uma entrega só (7.1), com duas migrations em sequência:

1. **Migration A:** `ADD VALUE 'A_INICIAR'`.
2. **Migration B:** padrão da coluna, gatilho RN-004, funções de conclusão, comprovante, edição, cancelamento, duplicação, recorrência, política de inserção do interno e rótulo do histórico, cada uma partindo do corpo da migration mais recente que a define.
3. **Servidor e telas:** função única de "aberta", padrões de criação, aprovação do pedido, botão "Começar", rótulos e etiqueta.
4. **Documentação:** `docs/funcionalidades/subtarefas.md` (situações e RN-004), `tarefas.md` onde cita a situação da subtarefa, o planejamento e as decisões.

## 9. Testes

- **Unitários:** `subtarefaAberta` e o semáforo com subtarefa "A iniciar" vencida (atrasada) e sem prazo.
- **Integração (perfil permitido e negado):**
  - o responsável começa a própria subtarefa; outro externo, o cliente e o interno de outro projeto são recusados pelo servidor e pelo gatilho;
  - o responsável não consegue, pelo caminho de começar, mudar outro campo nem concluir;
  - pedido de conclusão e comprovante a partir de "A iniciar" (passam para "Em andamento"); devolução volta para "Em andamento";
  - cancelamento em cascata cancela as subtarefas "A iniciar";
  - duplicar tarefa, duplicar projeto e recorrência criam as subtarefas "A iniciar";
  - histórico grava "A iniciar → Em andamento";
  - "A iniciar" vencida entra na faixa de clientes com atraso e nas minhas pendências.
- **Navegador:** o responsável vê "A iniciar", toca em "Começar" no celular e a subtarefa passa a "Em andamento"; a administração vê a etiqueta no desktop.

## 10. Implementação (03/12/2026)

**Banco.**
- `20261203160000_subtarefa_a_iniciar_enum`: só o `ADD VALUE 'A_INICIAR' BEFORE 'EM_ANDAMENTO'`.
- `20261203170000_subtarefa_a_iniciar`: padrão da coluna `A_INICIAR`; gatilho RN-004 com a passagem de começar; funções novas
  `comecar_subtarefa` (botão, com `GRANT` à aplicação) e `iniciar_subtarefa_pelo_sistema` (sem `GRANT`: só as funções do banco a
  chamam); `solicitar_conclusao` e `registrar_arquivo_comprovante` começam a subtarefa "A iniciar"; edição, cancelamento (inclusive
  em cascata) e o histórico aceitam as duas situações abertas; `duplicar_tarefa_pelo_interno` e `concluir_tarefa` (recorrência)
  copiam como "A iniciar"; `rotulo_do_status_do_historico` ganhou "A iniciar"; a política de inserção do interno exige "A iniciar".
- **A passagem de começar no gatilho** só vale quando quem grava é a dona da tabela (função `SECURITY DEFINER`) e a variável
  `app.comecar_subtarefa` aponta para a própria subtarefa; mesmo assim, só aceita "A iniciar" → "Em andamento" sem nenhum outro
  campo diferente. A aplicação não consegue fingir essa passagem: a role dela não é a dona da tabela.
- **Pedido de conclusão a partir de "A iniciar":** a subtarefa começa antes de o pedido ser gravado, então o `statusAnterior` do
  pedido é "Em andamento" e a devolução volta para lá (decisão 5a) sem regra a mais.

**Servidor e telas.**
- `src/lib/situacao-subtarefa.ts`: `subtarefaAberta`, `SITUACOES_ABERTAS_SUBTAREFA`, `ROTULO_SITUACAO_SUBTAREFA` e
  `podeComecarSubtarefa`. Todas as regras que testavam `EM_ANDAMENTO` passaram a usar a função (clientes com atraso, minhas
  pendências, aguardando outras pessoas, situação do envio do comprovante, lista do colaborador, aprovação do pedido, páginas de
  editar e cancelar do interno, cobrança).
- `src/lib/comecar-subtarefa.ts` e `comecarSubtarefaAction`: o botão **Começar** aparece na subtarefa "A iniciar" para o
  responsável e para o interno do projeto, em `/minhas-tarefas/<id>`. A administração usa o seletor de situação, que já lista
  "A iniciar".
- Rótulo "A iniciar" nas telas da administração, no painel, no PDF e no formulário de nova subtarefa (que passou a sugerir
  "A iniciar").

**O que o teste achou.** A primeira versão de `comecar_subtarefa` deixava passar outro externo: sem responsável por usuário, as
comparações davam `NULL`, e `IF NOT (NULL)` não entra no bloco que recusa. A condição passou a usar `COALESCE(..., false)`. É o
mesmo tipo de defeito do `NULL = NULL` da RN-004 na sprint de correção.

**Testes.**
- Unitários: `tests/unit/situacao-subtarefa.unit.test.ts` (rótulos, aberta, quando o botão aparece, aguardando outras pessoas
  e minhas pendências com subtarefa "A iniciar" vencida).
- Integração: `tests/integration/subtarefa-a-iniciar.integration.test.ts` (15 casos: criação nos três caminhos; começar pelo
  responsável, pelo interno do projeto e pela administração; recusa de outro externo, do interno de outro projeto e do cliente,
  pelo servidor e chamando o banco direto; a função interna fechada à aplicação; tarefa fechada; atalho direto na tabela; a
  passagem do gatilho não serve para outro campo nem para concluir; pedido de conclusão e devolução; comprovante; cascata com o
  rótulo do histórico; cancelamento avulso; duplicar tarefa, duplicar projeto e recorrência; cliente em atraso).
- Testes antigos: os que criavam subtarefa pelo padrão da coluna e conferiam que a situação "não muda" passaram a criar a
  subtarefa já "Em andamento" (RN-004, cancelamento do interno, pedido de prazo, edição do interno, histórico, linha do tempo).
  Os que conferem criação, duplicação e cópia de projeto passaram a esperar "A iniciar", e a origem da duplicação da tarefa agora
  está "Em andamento", para provar que a cópia volta ao início. Nenhuma asserção foi afrouxada.
- Navegador: `tests/browser/subtarefa-a-iniciar.spec.ts`, o externo toca em "Começar" a 375 px, sem rolagem lateral. A etiqueta
  da administração no desktop não ganhou teste de navegador próprio: o rótulo é o mesmo objeto testado no unitário.
- Resultado: unitários 504 de 504; integração e smoke 567 de 567; navegador 27 de 27; typecheck e lint limpos.
