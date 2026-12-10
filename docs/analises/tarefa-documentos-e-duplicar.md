# Análise: documentos de apoio da tarefa e "Duplicar tarefa" pela administração

- **Data:** 2026-12-10
- **Pedido original:** alinhar `/tarefas/[id]` ao protótipo `telas-novas/sistema-gestao-multiplus/05-tarefa.html`
  ("vamos seguir com a página que você analisou"). O restante da tela foi alinhado sem mudança de dado ou de
  permissão. Faltam dois itens do protótipo que pedem decisão antes do código:
  1. o bloco "Documentos de apoio" na coluna lateral da tarefa;
  2. "Duplicar tarefa" no menu "Mais ações" da administração.
- **Status:** aprovada pelo André em 2026-12-10 ("Aprovo a análise de documentos e duplicar tarefa, pode implementar"), itens 1 a 3 com as propostas. Implementada em 2026-12-10 (migration `20261210180000_documentos_da_tarefa_e_duplicar_pela_administracao`). Ajuste na implementação: o ramo do CLIENTE em `documentos_select` passou a exigir `tarefaId` nulo, porque o portal lê os documentos pelo projeto e, sem isso, o documento da tarefa chegaria ao cliente, contra a tabela de permissões abaixo.

## 1. Documentos de apoio da tarefa

**Hoje.** `Documento` pertence ao cliente e, opcionalmente, a um projeto (`clienteId`, `projetoId`). Não há vínculo
com tarefa. A RLS de leitura é larga: o interno lê os documentos do cliente de qualquer projeto atribuído a ele, e o
externo lê os documentos do cliente quando tem ao menos uma tarefa desse cliente.

**Proposta.**

- Migration nova: `documentos.tarefaId TEXT NULL` com FK para `tarefas` (ON DELETE SET NULL) e índice. O documento
  de tarefa continua com `clienteId` e `projetoId` da tarefa, para não mudar as consultas atuais.
- A RLS **não muda**: quem já lê documentos do cliente continua lendo; a escrita continua só da administração.
- No detalhe da tarefa, o bloco "Documentos de apoio" lista os documentos ativos da tarefa, com "Adicionar" (nome e
  link, como no projeto) e o ícone de pasta ou arquivo. O servidor confere que a tarefa é do projeto e do cliente
  informados, monta os campos um a um e aceita só links `http`/`https` (mesma validação de hoje).
- Na tela do colaborador (`/minhas-tarefas/[id]`), os documentos da tarefa aparecem junto dos do projeto.
- A próxima ocorrência da série recorrente leva os documentos junto (o modelo de planilha serve a todos os meses);
  duplicar a tarefa não leva (decisão pedida abaixo).
- Testes: integração do vínculo (recusa tarefa de outro projeto e link `javascript:`) e do RLS (interno atribuído lê,
  cliente não lê); browser do "Adicionar".

**Alternativa sem migration:** mostrar ali os documentos do projeto. Não recomendo: repete o bloco da tela do projeto
e não deixa separar o modelo de planilha de uma tarefa da pasta geral.

**Ponto de atenção (já existe hoje, não é criado por esta proposta):** o externo com uma tarefa do cliente lê todos
os documentos desse cliente. Se a cliente quiser restringir o externo aos documentos das tarefas dele, isso é outra
análise de RLS.

## 2. "Duplicar tarefa" pela administração

**Hoje.** Só o interno duplica (`/minhas-tarefas/[id]/duplicar`), pela função `duplicar_tarefa_pelo_interno`, que
recusa qualquer perfil diferente de `ADMIN_INTERNO`. A administração cria tarefas do zero e duplica projetos, mas não
tarefas.

**Proposta.**

- Migration nova com `duplicar_tarefa` (redefinida a partir do corpo de `20261203170000_subtarefa_a_iniciar`) que
  aceita `ADMIN` em qualquer tarefa ativa e mantém a regra atual do interno (só em tarefa de projeto atribuído). Copia
  o mesmo que hoje: nome novo, prazo novo, responsável escolhido, descrição, comprovante e subtarefas não canceladas
  como "A iniciar"; nunca recorrência, datas e responsáveis das subtarefas nem envios. Grava `DUPLICADO` no histórico.
- Rota `/tarefas/[id]/duplicar` com o mesmo formulário (nome, prazo, responsável do projeto) e o item "Duplicar
  tarefa" no menu "Mais ações", antes de "Desativar tarefa".
- Testes: integração (ADMIN duplica tarefa de qualquer projeto; interno continua só no atribuído; externo e cliente
  recusados) e browser do menu.

## 3. Permissões

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Vincular documento à tarefa | Sim | Não | Não | Não |
| Ler documento da tarefa | Sim | Como hoje (documentos do cliente do projeto atribuído) | Como hoje | Não |
| Duplicar tarefa | **Passa a poder** | Como hoje (só projeto atribuído) | Não | Não |

## 4. Decisões pedidas

1. Aprovar o vínculo de documento à tarefa (`documentos.tarefaId`), sem mudar a RLS?
2. Os documentos da tarefa vão para a próxima ocorrência da série recorrente? (Proposta: sim; na duplicação, não.)
3. Aprovar "Duplicar tarefa" para a administração, com a mesma cópia que o interno faz hoje?
