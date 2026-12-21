# Escopo do detalhe de tarefa e subtarefa do colaborador externo

**21/12/2026 · Proposta para aprovação.**

A especificação limita o externo aos itens próprios. O teste com duas contas do mesmo cliente confirmou que, quando uma conta tem só uma subtarefa, o detalhe da tarefa principal ainda mostra a descrição dela. Com atribuição à tarefa principal, o detalhe também pode mostrar subtarefas de outra pessoa. A abertura focada pela lista já mostra a subtarefa certa, com seus comprovantes e sua conversa. [Especificação do externo](../../telas-novas/sistema-gestao-multiplus-colaborador-externo/00-especificacao-colaborador-externo.md#31-o-que-ele-vê) · [Decisão sobre subtarefas na lista](externo-subtarefas-minhas-tarefas.md)

## Recomendação

Atribuição ou responsabilidade direta permite abrir a própria tarefa. A responsabilidade por uma subtarefa permite abrir o detalhe dessa subtarefa, com o nome da tarefa principal como contexto. Os nomes do cliente e do projeto continuam como texto, conforme a decisão aprovada. [Nomes no detalhe](restricao-externo-e-agenda-interno.md#10-perguntas-em-aberto)

| Vínculo e destino solicitado | Resultado proposto |
|---|---|
| O externo tem vínculo com a tarefa principal e abre a tarefa | Mostrar a tarefa, com suas orientações, documentos autorizados, pedidos e envios que a conta pode ler. Na seção de subtarefas, mostrar só as próprias. |
| O externo abre diretamente uma subtarefa própria | Mostrar a subtarefa em foco, com prazo, descrição, instruções, conversa, pedidos e próprios comprovantes. Os nomes da tarefa principal, do projeto e do cliente identificam o contexto. |
| Link antigo para a tarefa principal, com uma única subtarefa própria e sem vínculo com a tarefa | Redirecionar para essa subtarefa. |
| Link antigo para a tarefa principal, com várias subtarefas próprias e sem vínculo com a tarefa | Mostrar uma lista curta de subtarefas próprias para escolher a entrega. Usar os nomes de contexto e os links diretos de cada item. |
| O item deixou de pertencer à conta ou o registro está indisponível | Responder com a página de item indisponível. Uma subtarefa indicada explicitamente precisa pertencer à tarefa indicada e à conta atual. |

## Aplicação da regra

- Reaproveitar os vínculos de **Minhas tarefas** para distinguir tarefa própria de acesso por subtarefa, inclusive quando uma conta de prestador atende mais de um cliente.
- Aplicar a restrição na consulta do servidor e na política do banco. Para autorizar o detalhe ou resolver um link antigo, ler primeiro só o necessário para verificar o vínculo e decidir o destino. Quando o vínculo vem da subtarefa, limitar os dados da tarefa principal aos nomes de contexto e aos campos indispensáveis às ações autorizadas da subtarefa.
- Revisar também carregamentos de arquivos, documentos, conversas e pedidos associados. Cada consulta deve continuar verificando o próprio item. O histórico do externo deve mostrar seus envios, com a resposta de quem os decidiu.

## Validação

- Com duas contas do mesmo cliente, conferir a tarefa atribuída diretamente, a subtarefa própria e a subtarefa de outra pessoa no mesmo projeto. Verificar também atribuições de pessoas do mesmo prestador em clientes diferentes.
- Cobrir links antigos com uma e com várias subtarefas próprias, mudança de responsável, item indisponível e acesso direto ao item de outra pessoa.
- Conferir que o externo consegue enviar comprovante, pedir prazo, consultar o retorno e usar a conversa no item próprio. Rodar as jornadas da administração e do interno para verificar o alcance de conferência já aprovado.

**Decisão para aprovação.** Restringir o detalhe aos itens próprios e usar o redirecionamento ou a escolha de subtarefa nos links antigos, conforme a quantidade de subtarefas da conta.
