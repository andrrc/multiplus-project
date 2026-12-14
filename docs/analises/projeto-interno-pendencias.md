# Pendências do projeto e divisão por responsável

**Aprovada por André em 14/12/2026.**

Hoje o detalhe apresenta “Tarefas em aberto”, com a contagem das tarefas abertas vencidas. “Minhas pendências” já segue a lista do interno, contando tarefas e subtarefas próprias. O protótipo pede também o total de itens atrasados e uma explicação de quem responde por eles.

## Proposta para o quadro “Pendências”

Contar uma vez cada tarefa aberta vencida e cada subtarefa aberta vencida de tarefa aberta, dentro do conjunto visível ao usuário. Tarefa e subtarefa são entregas distintas, mesmo quando pertencem à mesma família. Excluir itens desativados, encerrados, sem prazo ou em conferência de comprovante. O dia do prazo ainda está em dia, pelo calendário de Brasília. A previsão vencida do próprio projeto aparece no selo de prazo e no filtro de Meus projetos. O quadro conta itens.

Distribuir cada item em uma única categoria. Prioridade proposta: **suas**, se o próprio interno é responsável por conta ou pessoa vinculada; **de colaborador externo**, se algum responsável visível é externo; **outras**, nos demais casos. “Outras” inclui equipe, pessoas sem conta, itens sem responsável e itens para os quais o interno não recebe identificação suficiente. Assim o total não revela dados fora do escopo. Exibir apenas categorias com contagem positiva e “Nada atrasado” quando o total for zero.

| Exemplo no mesmo projeto | Total | Distribuição |
|---|---:|---|
| Uma tarefa atrasada do interno e uma subtarefa atrasada de externo | 2 | 1 sua e 1 de colaborador externo |
| Uma tarefa atrasada com interno e externo na mesma atribuição de responsabilidade | 1 | 1 sua |
| Uma tarefa em dia, com duas subtarefas atrasadas de colegas e uma sem prazo | 2 | 2 outras |
| Um comprovante em conferência e um item com prazo hoje | 0 | Nada atrasado |

O contador “para conferir” segue os pedidos que o interno pode decidir, um por envio. O total pessoal continua seguindo Meus projetos, inclusive a regra existente para itens próprios. Na ocorrência excepcional de uma subtarefa aberta sob tarefa encerrada, o quadro geral segue a regra de excluir o ramo encerrado. Essa diferença deve constar na documentação dos contadores.

**Alternativa.** Manter a contagem atual de tarefas abertas e acrescentar apenas totais separados de tarefas e subtarefas vencidas, sem atribuição por papel. É mais simples, mas não responde quem precisa agir.

**Aceite.** Testar limites de data, conferência, cancelamento e acesso parcial por item. Validar que a soma das categorias corresponde ao total em toda combinação de responsáveis e que o item alheio invisível não altera os números. Reutilizar o escopo restrito da consulta atual. A proposta não exige novo dado cadastral.

**Decisão de 14/12/2026.** Cada tarefa ou subtarefa vencida entra uma vez no quadro. A prioridade é pessoal, de colaborador externo e outras. Filhos de tarefas encerradas ficam fora da contagem geral.

Fontes: [protótipo](../../telas-novas/colaborador-interno/04-projeto.html), [contadores pessoais](../../src/lib/lista-meus-projetos.ts) e [responsáveis da equipe](../../src/lib/itens-da-equipe.ts).
