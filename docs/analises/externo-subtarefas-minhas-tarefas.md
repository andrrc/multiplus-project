# Subtarefas em Minhas tarefas do colaborador externo

**17/12/2026 · Aprovada e implementada.**

O protótipo agrupa os itens do externo por situação do envio e usa em cada cartão o prazo e os comprovantes daquele item. Hoje a consulta da página busca tarefas e inclui a tarefa principal quando o externo é responsável por uma subtarefa dela. No navegador, uma conta que recebeu apenas “Fotos do reservatório”, com prazo vencido, viu o cartão “Inspeção geral” com o prazo futuro da tarefa principal. A subtarefa apareceu somente dentro do detalhe. [Protótipo e especificação](../../telas-novas/sistema-gestao-multiplus-colaborador-externo/00-especificacao-colaborador-externo.md) · [Consulta e detalhe atuais](../../src/lib/projetos-tarefas.ts)

## Recomendação

Mostrar um cartão para cada tarefa ou subtarefa própria. O cartão usa o título, o prazo, a exigência de comprovante e o pedido de conclusão daquele item. Se houver uma tarefa e duas subtarefas próprias, entram três cartões. O resumo conta esses mesmos cartões. A lista comunica a situação de cada entrega mesmo quando os prazos e pedidos diferem dentro da mesma tarefa.

| Vínculo ou situação | Resultado proposto |
|---|---|
| Atribuição à tarefa ou responsabilidade pela tarefa | Cartão da tarefa. Atribuição e responsabilidade coincidentes geram um cartão. |
| Responsabilidade por uma subtarefa, pela conta ou pela pessoa envolvida vinculada | Cartão da subtarefa. A tarefa principal serve de contexto quando o externo só tem esse vínculo. |
| Responsabilidade pela tarefa e por uma de suas subtarefas | Um cartão de cada item próprio. Subtarefas de colegas ficam fora da lista. |
| A subtarefa tem prazo vencido e a tarefa principal vence depois | O cartão da subtarefa mostra atraso. O resumo conta um atraso nessa entrega. |
| O externo enviou comprovante só da subtarefa | A subtarefa aparece em **Aguardando conferência**, com a data do envio. A pausa se aplica a ela. |
| O envio da subtarefa foi devolvido | A subtarefa aparece em **Devolvidas para correção**, com o motivo do próprio pedido. |
| Subtarefa sem prazo | Mostra **Sem prazo** e fica após os itens com prazo do mesmo grupo de trabalho. |

Os grupos e a regra de pausa seguem o fluxo atual. Para os itens em trabalho, ordenar por vencimento crescente, com os títulos e IDs como desempate. A apresentação do histórico de itens encerrados pode ser revista separadamente.

## Abertura e escopo

- Reaproveitar o endereço de subtarefa que já funciona em Avisos, `/minhas-tarefas/<tarefa>?subtarefa=<id>#subtarefa-<id>`, para abrir expandido o item certo. No detalhe aberto por esse endereço, dar destaque ao título, ao prazo e às ações da subtarefa. Links antigos para a tarefa continuam válidos enquanto houver acesso ao contexto.
- Verificar no servidor se a subtarefa pertence à tarefa da URL e se o usuário é o responsável atual. Uma URL que combine IDs incorretos ou aponte para outro responsável não abre a subtarefa. Usar a RLS na consulta e conferir os vínculos com a conta e a pessoa envolvida, inclusive quando coincidem.
- Selecionar na consulta de lista só os campos que a tela precisa. Preservar o nome contextual de cliente e projeto onde já foi aprovado. Para o externo de um prestador de serviço, a elegibilidade continua vindo da atribuição ou da responsabilidade pelo item, conforme as regras vigentes. [Nomes no detalhe](restricao-externo-e-agenda-interno.md#10-perguntas-em-aberto) · [Prestador de serviço](externo-prestador-de-servico.md)
- Preservar os pedidos, comprovantes e mensagens existentes de cada item. A mudança não precisa criar uma atribuição adicional para a tarefa principal.

## Validação da proposta

- Integração para externo com tarefa própria, externo com só uma subtarefa, responsável em ambos os níveis, vínculo por pessoa envolvida e prestador autorizado. Conferir isolamento de outro externo, troca de responsável e inativação do item.
- Conferir prazo de hoje e atrasado, sem prazo, devolução e conferência. Repetir os casos com prazos divergentes entre tarefa e subtarefa e verificar a contagem do resumo.
- No navegador, abrir o cartão a 375 px e verificar que leva ao item certo, mostra seus comprovantes e mensagens e não abre outra subtarefa por URL.

**Decisão para aprovação.** Dar cartão e contagem próprios à subtarefa do externo, com abertura direta pelo endereço já usado nos avisos.
