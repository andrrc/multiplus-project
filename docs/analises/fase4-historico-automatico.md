# Análise: histórico automático de projeto, tarefa e subtarefa (Fase 4)

- **Data:** 2026-12-02
- **Pedido original:** item "Histórico automático junto dos comentários" do [planejamento](planejamento-diferencas-prototipos.md) (Fase 4), previsto nas seções 4.5 e 4.6 e na tabela de melhorias (item 3, prioridade alta) de `telas-novas/sistema-gestao-multiplus/00-especificacao.md`.
- **Status:** **aprovada em 2026-12-02**, com as sete decisões da seção 8 como estão (a 7 ficou mais simples, veja a nota nela). Entregas 4a-1 (captura, publicada em `a6d10f9`) e 4a-2 (linha do tempo) feitas em 2026-12-02; a análise está concluída.
- **Por que primeiro:** "cobrar responsável", avisos com contexto e o resumo mensal precisam de um lugar para registrar o que aconteceu. O histórico é esse lugar.

## 1. O que existe hoje

| Peça | Situação |
|---|---|
| Tabela `historico_itens` (3b) | Só inserção, imutável, ligada a tarefa **ou** subtarefa. Quem escreve são as funções do banco que **o interno** usa (criar, duplicar, editar, trocar status, cancelar). |
| Edições da **administração** | **Não entram.** `atualizarTarefa`, `atualizarStatusTarefa`, `atualizarProjeto`, `atualizarStatusProjeto`, `atualizarSubtarefa` e o desativar/reativar fazem `UPDATE` direto pelo Prisma, sem registrar nada. |
| Projeto | Não tem histórico nenhum. |
| Eventos que já têm tabela própria | Pedido, confirmação e rejeição de conclusão (`solicitacoes_conclusao`, com o motivo da decisão), pedidos de prazo e impedimento (`pedidos_prazo`), comprovantes enviados (`arquivos_comprovante`) e documento adicionado (`documentos`). Cada um já guarda quem, quando e o quê. |
| Telas | O cartão "Histórico de alterações" existe na tarefa do interno e na da administração, mas só mostra o que o interno fez. O protótipo pede **"Comentários e histórico" juntos**, do mais novo ao mais antigo, no projeto e na tarefa. |

Consequência: hoje o histórico é incompleto de um jeito enganoso. Uma tarefa que a administração mudou de prazo e de responsável mostra "Nenhuma alteração registrada".

## 2. Como registrar: gatilho no banco, não código na aplicação

A administração grava por `UPDATE` direto em pelo menos seis funções de `src/lib/projetos-tarefas.ts`, algumas passando todos os campos mesmo quando nada mudou. Registrar pela aplicação exigiria mexer em todas elas e qualquer caminho novo esqueceria de registrar.

**Proposta:** gatilhos `AFTER UPDATE` em `projetos`, `tarefas` e `subtarefas` que **comparam o valor antigo com o novo** e gravam um evento por campo que mudou. Assim:

- Cobre toda escrita, hoje e no futuro (ações da administração, funções do banco, cascatas), sem alterar as funções TypeScript.
- Salvar sem mudar nada **não grava nada**.
- O autor vem da sessão (`app_current_usuario_id()`), nunca do chamador. Quando não há sessão (rotina do sistema, seed, migration), o autor é **"Sistema"**, sem usuário.
- Segue o padrão já adotado no projeto: "regra que o RLS sozinho não cobre vira trigger".

**Sem duplicar o que o interno já registra.** As funções do interno (3b) já gravam o próprio evento e sinalizam a passagem com `app.edicao_interno = 'TAREFA:<id>'` ou `'SUBTAREFA:<id>'` em volta do `UPDATE`. O gatilho **não grava** quando essa sinalização aponta para a própria linha. Resultado: as funções da 3b e os testes delas ficam como estão, e não existem migrations nem funções publicadas para reescrever.

### 2.1 Mudanças no banco (uma migration)

1. **`historico_itens` ganha `projetoId`** (opcional, `ON DELETE CASCADE`). A restrição "um só alvo" passa a valer entre os três (`num_nonnulls = 1`). Índice por `projetoId, criadoEm`.
2. **Novos valores de `evento`** no `CHECK`: `ATIVADO` e `DESATIVADO` (desativar e reativar, como pede a RF-039) e `STATUS` já existente para o status do projeto.
3. **Função interna `registrar_alteracao_automatica`** (`SECURITY DEFINER`, `SET search_path = public`, `REVOKE` de `PUBLIC`, **sem `GRANT`** à aplicação): resolve o autor, resolve os **nomes** (responsável, atribuído) para o histórico ser legível mesmo se a pessoa for desativada, e insere. Só os gatilhos a chamam.
4. **Três gatilhos** (`projetos`, `tarefas`, `subtarefas`), `AFTER UPDATE`, que chamam a função acima por campo alterado.
5. **Política de leitura** de `historico_itens` ampliada para o projeto: administração, e interno **atribuído ao projeto** (função `interno_atribuido_ao_projeto`, já existente). Sem `INSERT`, `UPDATE` nem `DELETE` para a aplicação.
6. **Gatilho de imutabilidade ajustado** para aceitar uma única mudança: `autorId` passando de um valor para `NULL` (o `ON DELETE SET NULL` quando um usuário é apagado). O nome do autor fica gravado. Isso elimina a dependência de ordem na limpeza dos testes que a 3b teve de contornar, e passa a ser necessário porque agora quase todo teste que edita algo gera histórico.

### 2.2 O que cada gatilho registra

| Item | Campos observados | Evento | Antes → depois |
|---|---|---|---|
| Projeto | `nome`, `descricao`, `numeroProposta`, `dataInicio`, `dataPrevistaConclusao` | `EDITADO` (datas: `PRAZO`) | texto curto, até 500 caracteres, como hoje |
| Projeto | `status` | `STATUS` | rótulo do status |
| Tarefa | `nome`, `descricao`, `periodicidade`, exigência de comprovante | `EDITADO` | idem |
| Tarefa | `prazo` | `PRAZO` | datas em `dd/mm/aaaa` |
| Tarefa | `status` | `STATUS` | rótulo do status |
| Tarefa | `responsavelId`, `responsavelUsuarioId` | `RESPONSAVEL` | **nomes**, não ids |
| Subtarefa | `titulo`, `descricao`, `prazo`, `status`, atribuído | os mesmos eventos | idem |
| Qualquer um | `ativo` | `DESATIVADO` / `ATIVADO` | vazio |

**Nunca entram no histórico:** valor contratado (`valores_projeto`, tabela à parte e confidencial), chaves de arquivo, e-mails, telefones e qualquer dado de cliente além do nome já exibido. O histórico é lido pelo interno, e o valor é só da administração.

**Não registramos a criação feita pela administração.** "Criado por" e "criado em" já estão no registro do item (`criadoPorNome`, `criadoEm`). O interno continua registrando a criação pelas funções dele.

## 3. Eventos que já têm tabela: não copiar, juntar na tela

Duplicar em `historico_itens` o que `solicitacoes_conclusao`, `pedidos_prazo` e `documentos` já guardam criaria duas fontes para a mesma verdade e abriria a chance de divergirem. A linha do tempo **junta na leitura**:

| Evento na linha do tempo | Fonte | Detalhe mostrado |
|---|---|---|
| Conclusão pedida / confirmada / rejeitada | `solicitacoes_conclusao` | quem pediu, quem decidiu, **motivo da rejeição** |
| Pedido de prazo ou impedimento, aceito ou recusado | `pedidos_prazo` | tipo, prazo pedido, decisão e motivo |
| Comprovantes enviados | `solicitacoes_conclusao` (quantidade) | "Enviou N comprovantes" (sem os arquivos) |
| Documento adicionado ao projeto | `documentos` | nome do documento (sem o link) |
| Comentário | `comentarios` | como já é hoje |

Cada fonte é lida **pela política de leitura dela**: quem não enxerga a tabela não vê o evento. A junção e a ordenação ficam numa função pura em `src/lib` (testável sem banco).

**Fora da linha do tempo, por decisão de privacidade:** a conversa do externo com a Múltiplus (`mensagens_item`), que é um canal próprio e imutável por item.

**Previsto, não implementado agora:** o evento `COBRANCA` ("Cobrar responsável", que o protótipo registra no histórico) entra quando o "Cobrar" for feito, ainda na Fase 4. O `CHECK` do evento será ampliado por aquela migration.

## 4. Quem vê o quê

| Pergunta | Admin | Interno atribuído ao projeto | Interno sem atribuição | Externo | Cliente |
|---|---|---|---|---|---|
| Ver o histórico do projeto, da tarefa e da subtarefa | Sim | **Sim** (como na 3b) | Não | Não | Não |
| Ver o evento de rejeição com o motivo | Sim | Sim | Não | Já vê o motivo no aviso e nas mensagens | Não |
| Escrever no histórico | Só pelos gatilhos | Só pelas funções da 3b | Não | Não | Não |
| Alterar ou apagar um evento | Ninguém | Ninguém | Ninguém | Ninguém | Ninguém |

Nenhuma permissão nova de escrita é aberta. A única mudança de leitura é o interno atribuído passar a ver o histórico **do projeto** (hoje só vê o da tarefa), o que o protótipo do interno (`04-projeto.html`) já mostra.

## 5. Telas

- **Projeto** (`/projetos/[id]` e `/meus-projetos/[id]`): o cartão "Comentários" passa a se chamar **"Comentários e histórico"**, com os dois misturados do mais novo ao mais antigo, e um filtro **Tudo / Comentários / Histórico**. O formulário de comentário continua no topo.
- **Tarefa** (`/tarefas/[id]` e `/minhas-tarefas/[id]`): o cartão "Histórico de alterações" é absorvido pela mesma linha do tempo, que também traz os eventos das subtarefas (com o título delas), como hoje.
- **Evento:** ícone discreto, texto "Fulano mudou o prazo de 10/12/2026 para 20/12/2026", data e hora de Brasília (`formatarDataHoraBrasilia`). Evento do "Sistema" aparece sem avatar de pessoa.
- Mobile em 375 px sem rolagem horizontal, só tokens de cor.
- Paginação: os 50 mais recentes, com "Mostrar mais".

## 6. Riscos e decisões de implementação

| Risco | Tratamento |
|---|---|
| **Gatilho dispara em escrita do sistema** (recorrência, rotinas). | Autor "Sistema" quando não há sessão. A desativação não precisa de tratamento especial: a cascata é por herança (ADR-008) e só o item desativado é alterado. |
| **Duplicar o evento do interno.** | Gatilho ignora a linha quando `app.edicao_interno` aponta para ela. Teste dedicado: uma edição do interno gera **um** evento, não dois. |
| **Testes existentes passam a gerar histórico** e a limpeza apaga usuários antes de tarefas. | Gatilho de imutabilidade aceita `autorId` → `NULL` (seção 2.1, item 6). Suítes rodadas uma por vez para confirmar. |
| **Vazamento pelo texto do histórico.** | Lista fechada de campos (seção 2.2). Valor contratado fora. Nomes de pessoas só os que a tela do item já mostra. |
| **Dado antigo sem histórico.** | Não há retroativo: o histórico começa na data da migration, e a tela diz "Registro automático desde 02/12/2026" quando o item é anterior. |
| **Crescimento da tabela.** | Um evento por campo realmente alterado, só por ação humana. Sem limpeza automática; retenção entra em `pendencias-antes-producao.md`. |
| **Migration publicada é imutável.** | Tudo em migration nova; nenhuma função da 3b é reescrita. |

## 7. Testes

- **Integração (RLS e gatilho), perfil permitido e negado:**
  - administração muda status, prazo, responsável, nome e descrição da tarefa, da subtarefa e do projeto: um evento por campo, com autor, nomes e valores antigo e novo;
  - salvar o formulário sem mudar nada: **zero eventos**;
  - mudar vários campos de uma vez: um evento por campo, na ordem;
  - desativar e reativar item: `DESATIVADO` e `ATIVADO`;
  - mudança sem sessão (como dona das tabelas): autor "Sistema";
  - edição do interno pelas funções da 3b: **exatamente um** evento por mudança;
  - o valor contratado **nunca** aparece em nenhum evento;
  - leitura: administração e interno atribuído veem; interno sem atribuição, externo e cliente recebem lista vazia;
  - `UPDATE` e `DELETE` direto no histórico falham; `ON DELETE SET NULL` do autor passa e o nome permanece;
  - nenhuma função de escrita do histórico é executável pela role da aplicação.
- **Unitário:** a função pura que junta histórico, solicitações, pedidos de prazo, documentos e comentários (ordem, filtro, limite, texto de cada evento).
- **Jornada de navegador:** a administração edita prazo e responsável da tarefa e vê os dois eventos na linha do tempo; o interno atribuído vê o histórico do projeto.
- **Regressão:** suítes da administração, dos comprovantes, de prazo e da 3b seguem verdes **sem alterar asserção**.

## 8. Decisões que preciso de você

Todas têm recomendação e valem como padrão se você aprovar a análise como está.

1. **Registrar por gatilho no banco**, e não por código na aplicação (seção 2). É o que garante que nenhum caminho fique de fora.
2. **Escopo dos campos** da seção 2.2, com o valor contratado de fora para sempre.
3. **Juntar na leitura** os eventos que já têm tabela (seção 3), sem copiá-los.
4. **Interno atribuído lê o histórico do projeto**, além do da tarefa (seção 4). Externo e cliente continuam sem ler.
5. **Sem retroativo:** o histórico começa na data da migration.
6. **Gatilho de imutabilidade aceita só `autorId` → `NULL`** (seção 2.1, item 6).
7. **Desativar gera um evento no item desativado.** *Nota da implementação:* a cascata do ADR-008 é por herança e não marca os filhos (`src/lib/desativacao.ts`), então desativar um projeto gera um evento só, no projeto, e nada precisa ser agrupado.

## 9. Entregas propostas

Duas entregas, cada uma com commit próprio e publicação:

1. **4a-1: captura.** Migration (coluna `projetoId`, função interna, três gatilhos, política de leitura, ajuste do gatilho de imutabilidade), testes de integração da seção 7 e o cartão "Histórico" do projeto e da tarefa lendo da tabela. Já resolve "a administração muda e nada aparece".
2. **4a-2: linha do tempo.** A função de junção, "Comentários e histórico" no projeto e na tarefa, filtro Tudo / Comentários / Histórico, eventos de conclusão, prazo e documento, testes unitários e a jornada.

## 9.1 Nota da implementação da 4a-2

- **Sem migration:** os eventos vêm das tabelas que já existem. A única checagem nova é no servidor: o interno só lê a linha do tempo do projeto ou da tarefa a que está atribuído, porque a política de `documentos` o deixa ler os documentos de qualquer cliente (o teste de integração mostrou o vazamento do nome do documento).
- **No projeto** entram só as decisões de conclusão das tarefas (confirmada ou recusada) e os documentos; **na tarefa** entram também os pedidos de conclusão, os pedidos de prazo e impedimento e os eventos das subtarefas.
- **Ordem dos comentários:** passaram a aparecer do mais novo para o mais antigo no projeto e na tarefa, como pede o protótipo. A subtarefa mantém a lista própria.

## 10. Arquivos prováveis

- **Compartilhados (reservar):** `prisma/schema.prisma` e uma migration nova.
- **Novos:** `src/lib/linha-do-tempo.ts` (junção pura e consultas), `tests/integration/historico-automatico.integration.test.ts`, `tests/unit/linha-do-tempo.unit.test.ts`, `tests/browser/historico-automatico.spec.ts`.
- **Alterados:** `src/lib/escrita-do-interno.ts` (`listarHistoricoDaTarefa` passa a usar a linha do tempo), `src/app/(painel)/historico-item.tsx`, as quatro páginas de projeto e de tarefa e o componente de comentários.
- **Documentação, no mesmo commit:** `docs/funcionalidades/tarefas.md` e a de projetos, `planejamento-diferencas-prototipos.md`, `docs/decisoes-desenvolvimento.md` e `docs/pendencias-antes-producao.md` (retenção do histórico).

## 11. Perguntas para a Talita

Nenhuma bloqueia esta entrega. Duas ficam registradas para a Fase 5 (portal): se o cliente deve ver **alguns** eventos como "atualizações do projeto" (o protótipo do cliente fala em trilha de etapas), e quais.
