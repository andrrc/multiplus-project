# Itens atribuídos a você em Meu perfil

**17/12/2026 · Aprovada e implementada.**

O `04-meu-perfil` apresenta o nome e a frequência dos itens. Os exemplos do HTML são recorrentes, e a especificação pede a frequência de cada item da lista. Antes desta entrega, **O que você acessa** lia as linhas de atribuição, mostrava nome e cliente e omitia a frequência. Na comparação em navegador, uma tarefa cujo único vínculo era a responsabilidade direta e uma subtarefa própria apareceram em **Minhas tarefas** e ficaram de fora de **Meu perfil**. [Protótipo](../../telas-novas/sistema-gestao-multiplus-colaborador-externo/04-meu-perfil.html) · [Especificação](../../telas-novas/sistema-gestao-multiplus-colaborador-externo/00-especificacao-colaborador-externo.md#55-meu-perfil-04-meu-perfilhtml)

## Recomendação

Chamar o quadro de **Itens atribuídos a você** e mostrar as tarefas e subtarefas próprias em aberto, inclusive as que aguardam conferência ou voltaram para correção. Usar os mesmos vínculos de **Minhas tarefas** e incluir o trabalho avulso para que o quadro represente o trabalho atual. [Consulta dos itens do externo](../../src/lib/itens-do-externo.ts)

| Exemplo | Resultado proposto |
|---|---|
| Tarefa mensal com duas ocorrências abertas atribuídas ao externo | Uma linha da série. Usar o nome e o endereço da ocorrência própria com o primeiro vencimento. Exibir **Todo mês**. |
| Tarefa trimestral sob responsabilidade direta, sem linha de atribuição | Uma linha com **A cada trimestre**. Se também houver atribuição, continua uma linha. |
| Tarefa pontual em aberto | Uma linha com **Avulsa**. |
| Subtarefa própria em uma tarefa cujo responsável é outra pessoa | Uma linha de **Subtarefa**, com o nome da tarefa principal como contexto e link para o item em foco. |
| Dois projetos têm séries com o mesmo título | Uma linha por série, identificada pelo ID da série. As linhas preservam o contexto para distinguir os projetos. |
| Restam apenas itens concluídos, cancelados ou desativados | Exibir **Você não tem itens em aberto**. |

## Critérios de consulta e apresentação

- Reaproveitar o escopo de **Minhas tarefas** no servidor, com RLS e verificação de conta ativa. Para tarefas, considerar atribuição ou responsabilidade pela conta ou pessoa envolvida. Para subtarefas, considerar a responsabilidade pelo próprio registro. Um prestador vê os itens próprios em cada cliente conforme os vínculos atuais. Se perder o vínculo, o item sai do quadro.
- Filtrar os itens em aberto antes de reunir as ocorrências por `serieId`. Quando houver mais de uma ocorrência elegível, preferir a primeira por data de vencimento, com prazo vazio ao fim e ID como desempate. Uma tarefa recorrente legada sem `serieId` fica em linha própria. Cada subtarefa aberta recebe uma linha pelo seu próprio prazo e responsável. Uma tarefa com série encerrada e ocorrência aberta permanece no quadro com **Série encerrada**.
- Mostrar nome, frequência quando aplicável e o contexto do projeto para tarefa ou da tarefa principal para subtarefa. Usar os destinos atuais de **Minhas tarefas**. Informar **Para mudar, fale com o coordenador** e dar acesso aos contatos das Instruções, que já incluem o contato geral.
- Aproveitar os campos já existentes de vínculo, status e recorrência. A proposta é de leitura e usa as rotas e permissões vigentes.

## Validação da proposta

- Testar atribuição e responsabilidade simultâneas, responsabilidade pela conta e pela pessoa envolvida, subtarefa própria com tarefa principal de outro responsável, atribuição trocada, desativação e isolamento entre usuários de um prestador.
- Cobrir tarefas avulsas, séries mensais e trimestrais, duplicidade de ocorrências da mesma série, séries homônimas, série encerrada, item em conferência e itens concluídos ou cancelados.
- No navegador, confirmar as linhas, a frequência e a abertura da subtarefa em foco. A 375 px, verificar a frequência ou o contexto abaixo do nome e o estado vazio.

**Decisão aprovada.** Mostrar os itens próprios em aberto no Meu perfil, incluindo avulsos e subtarefas, com uma linha por série de tarefas recorrentes.
