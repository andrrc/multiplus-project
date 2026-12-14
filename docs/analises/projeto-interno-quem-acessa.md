# Quem acessa este projeto na visão do interno

**Aprovada por André em 14/12/2026.**

O bloco da administração reúne administradores, colaboradores com atribuição ao projeto ou a itens e uma linha sobre o portal. A função atual é exclusiva da administração. Saber quem responde por uma tarefa e consultar todas as pessoas com acesso ao projeto são permissões diferentes.

## Alcance recomendado

Mostrar o bloco apenas ao **interno explicitamente atribuído ao projeto inteiro**, com conta, cliente e projeto ativos. O interno com vínculo apenas por tarefa ou subtarefa continua vendo os responsáveis autorizados nas suas linhas. Interno alheio, externo e cliente não consultam a lista. Como alternativa de menor exposição, o bloco pode apresentar apenas totais por papel.

No bloco nominal, mostrar nome de exibição, papel e alcance (projeto inteiro ou quantidade de itens visíveis). Marcar o próprio interno como “Você”. Contar cada tarefa ou subtarefa uma vez por pessoa, unificar vínculos duplicados e privilegiar “projeto inteiro” quando houver ambos. Incluir apenas contas ativas com acesso efetivo, cobrindo tanto atribuições explícitas como responsabilidade direta e vínculo de pessoa envolvida com conta. Uma pessoa cadastrada sem login não entra como pessoa com acesso. Mostrar o cliente como uma linha da empresa com “Portal do cliente · visão resumida” quando houver conta ativa no portal. Não expor nomes individuais do cliente, contatos ou identificadores pessoais.

**Implementação após aprovação.** Criar consulta restrita por projeto que verifique a sessão, a atribuição e o escopo no banco e devolva somente os campos necessários à apresentação. Preservar as políticas gerais de usuários e atribuições. O servidor deve usar a conexão restrita e a mesma verificação em acessos diretos. Um registro invisível ou alheio não deve revelar nomes ou contagens.

**Aceite.** Verificar administração e interno do projeto, interno apenas de item e interno alheio, externo e cliente. Cobrir acesso por mais de um vínculo, pessoa vinculada a conta, desativação, revogação da atribuição e cliente com zero ou várias contas de portal. Conferir que o bloco e o retorno do servidor contêm apenas os campos aprovados. O PDF do projeto mantém seu escopo de resumo e tarefas.

**Decisão de 14/12/2026.** O interno com atribuição ao projeto inteiro vê a lista nominal reduzida. As contas do portal aparecem em uma única linha da empresa.

Fontes: [lista administrativa](../../src/lib/acesso-projeto.ts), [decisão de escopo anterior](fase3-permissoes-colaborador-interno.md) e [protótipo](../../telas-novas/colaborador-interno/04-projeto.html).
