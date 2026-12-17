# Permissão do colaborador externo para criar subtarefas

**17/12/2026 · Aprovada e implementada.**

O protótipo diz que o externo nunca cria subtarefas. Hoje, a administração pode habilitar **Permitir que o colaborador responsável crie subtarefas** na criação de uma tarefa. Se o externo é o responsável direto e a opção está habilitada, ele pode usar **Nova subtarefa** no detalhe. A nova subtarefa nasce **A iniciar** e fica atribuída à própria conta. A rota, a função de domínio e a política de inserção do banco dão suporte a esse fluxo. A permissão vigente está registrada no SRS e no módulo de subtarefas. [Especificação do protótipo](../../telas-novas/sistema-gestao-multiplus-colaborador-externo/00-especificacao-colaborador-externo.md) · [Matriz atual do módulo](../funcionalidades/subtarefas.md)

## Recomendação

Reservar a criação de subtarefas à administração e ao interno com acesso de escrita no projeto. A equipe define e atribui a subtarefa. O externo pode indicar a necessidade pelo canal **Mensagens com a Múltiplus** no item, quando a conversa estiver disponível. A alternativa é manter a delegação por tarefa, caso algum fluxo de trabalho dependa de o externo dividir a entrega por conta própria.

| Caso | Resultado proposto |
|---|---|
| Externo responsável por tarefa com a opção antiga habilitada | O botão sai. A URL direta e a criação pelo servidor e pelo banco são recusadas. |
| Externo ligado a um cliente ou a um prestador de serviço | A mesma regra de criação vale para os dois. |
| Subtarefa criada pelo externo antes da mudança | Continua com os mesmos dados, autoria, histórico, responsável e estado. Se ainda for responsável, pode começar e conduzir a entrega pelas ações já permitidas. |
| Administração ou interno do projeto | Continuam criando dentro das permissões atuais. O interno de fora do projeto continua sem acesso de escrita. |

## Aplicação da regra

- Remover a opção dos formulários e o ramo externo da autorização de criação no servidor. A rota de criação do colaborador continua servindo ao interno autorizado.
- Redefinir a política `subtarefas_insert` em uma migration nova. Conferir as regras equivalentes de Administração e do interno e manter a validação de autoria e de escopo nessas rotas. [Política atual](../../prisma/migrations/20261203170000_subtarefa_a_iniciar/migration.sql)
- A primeira entrega pode conservar os valores antigos do campo no banco. A autorização deixa de usá-los para permitir inserção pelo externo. Revisar os usos do campo nas duplicações e recorrências antes de propor eliminação da coluna.
- Atualizar a matriz do SRS e a documentação das tarefas e subtarefas com o início de vigência da nova regra. Preservar o registro das decisões anteriores.

## Validação da proposta

- Testar a recusa de externo de cliente e de prestador com a opção antiga habilitada, inclusive em chamada direta da função de domínio e inserção pela role do aplicativo. Testar administração e interno do projeto permitindo a criação, e interno alheio recusado.
- No navegador, conferir que o externo não recebe a ação e que o endereço direto é recusado. Em uma subtarefa já criada pelo externo, conferir que a pessoa ainda consegue agir conforme o vínculo e o estado do item.

**Decisão para aprovação.** Encerrar a delegação de criação ao externo, preservando as subtarefas existentes e o trabalho que já está atribuído.
