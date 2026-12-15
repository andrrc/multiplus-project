# Pendências na lista e na ficha de clientes do interno

**Aprovada e implementada em 15/12/2026.**

No [protótipo 06-clientes](../../telas-novas/colaborador-interno/06-clientes.html), a lista mostra as pendências pessoais e a ficha mostra também os atrasos da equipe. O exemplo usa sete pendências próprias, duas delas atrasadas. O quadro geral da ficha inclui um terceiro atraso, de um colaborador externo. Antes da mudança, **Com atraso** incluía cliente com tarefa ou subtarefa vencida visível de qualquer responsável. A ficha listava os projetos acessíveis e suas previsões.

## Lista

- Agregar por cliente apenas os itens visíveis dos projetos **A iniciar** ou **Em andamento**. Aplicar o mesmo recorte aos indicadores da ficha.
- Calcular **Pendências** a partir das tarefas e subtarefas próprias visíveis ao interno, somadas por cliente, seguindo o contador de **Meus projetos**. Exibir o número de atrasadas quando houver. Nos demais casos mostrar o número de abertas ou **Nenhuma**.
- Nos filtros, **Com pendências minhas** exige pelo menos um item próprio aberto e **Com atraso** exige pelo menos um item próprio vencido. Cada aba conta os clientes que passam pela busca, segmento e Cidade/UF antes de aplicar a seleção da aba.
- O prazo vencido do projeto continua sinalizado na navegação de projetos. Nesta lista a situação do cliente vem dos itens pessoais, como no exemplo do protótipo.

## Ficha

| Quadro | Recomendação |
|---|---|
| Projetos ativos | Contar os projetos visíveis com status **A iniciar** ou **Em andamento**. O cartão de projetos continua dando acesso ao histórico dos projetos já encerrados. |
| Pendências | Somar o quadro geral dos projetos visíveis em aberto. Contar cada tarefa ou subtarefa aberta vencida uma vez e separar **suas**, **de colaborador externo** e **outras**, nessa ordem de prioridade. Encerrar a tarefa retira suas subtarefas da contagem geral. |
| Próximo prazo | Mostrar a tarefa aberta com o prazo mais próximo a partir de hoje, entre os projetos visíveis em aberto. Mostrar a data, a tarefa e o selo do semáforo. Se só houver tarefas abertas sem prazo ou em conferência, usar os estados de **Meus projetos**. Se as abertas com prazo já estiverem todas atrasadas, mostrar **Sem prazo a vencer**. |
| Minhas pendências | Mostrar os mesmos totais pessoais da lista, indicando quantas estão atrasadas. |

A consulta usa o alcance atual do interno sobre cada item. Para os contadores pessoais, valem a atribuição por conta ou pela pessoa vinculada e a regra vigente de **Meus projetos**. Um item próprio em conferência segue pendente e fica fora dos atrasos. Um item sem prazo segue pendente. Tarefas que aguardam documento ou órgão ambiental seguem a regra vigente de itens abertos. Vencimento hoje ainda conta como em dia pelo calendário de Brasília. A subtarefa pessoal aberta sob tarefa encerrada segue a regra pessoal atual. A regra geral exclui esse ramo, como no detalhe do projeto.

## Exemplos para aprovação

| Situação visível no cliente | Lista | Quadro geral da ficha |
|---|---|---|
| Uma tarefa própria em dia e uma subtarefa de colega atrasada | Uma aberta e entra em **Com pendências minhas** | Um atraso da equipe |
| Uma tarefa própria atrasada e uma subtarefa de externo atrasada | Uma atrasada e entra nas duas abas | Dois atrasos, um seu e um de externo |
| Previsão do projeto vencida e todas as tarefas em dia | Entra em **Com pendências minhas** se houver item próprio aberto | Nada atrasado |
| Único item próprio aguarda conferência com arquivo | Uma aberta e entra em **Com pendências minhas** | Nada atrasado |

**Aceite.** Conferir as quatro situações acima, prazos de hoje e ontem, subtarefa aberta com tarefa encerrada, itens desativados, acessos parciais e cliente fora do escopo. Verificar que a lista e o quadro pessoal da ficha dão o mesmo total e que as três contagens do quadro geral somam seu total. Fazer a consulta sob RLS, sem abrir leitura de itens nem adicionar dados cadastrais.

[Regra de Meus projetos](meus-projetos-atraso-e-ordenacao.md) · [Regra aprovada da divisão das pendências](projeto-interno-pendencias.md) · [Consulta atual da lista de clientes](../../src/lib/clientes.ts)
