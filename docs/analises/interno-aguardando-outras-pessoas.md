# Aguardando outras pessoas no trabalho do colaborador interno

**15/12/2026 · Aguardando aprovação.**

O Painel já reúne pedidos de conclusão pendentes e subtarefas abertas com outra pessoa. A aba **Minhas** filtra as tarefas relacionadas a essas esperas, mas deixa todas as subtarefas fora do resultado. A aba **Da equipe** ainda não tem o filtro. O cartão **Meus projetos** do Painel diz “itens seus abertos” e usa a lista **Fazer agora**, que exclui parte desses itens. [Painel](../../src/lib/painel-interno.ts) · [Seleção de Minhas tarefas](../../src/lib/minhas-tarefas-selecao.ts)

## 1. Quais itens estão em espera

Considerar tarefas e subtarefas abertas, ativas e visíveis ao interno. No grupo de espera, considerar subtarefas cuja tarefa-mãe esteja aberta e ativa. Avaliar as situações na ordem abaixo para que cada item tenha um destino e um motivo principal.

| Prioridade | Situação | Na interface |
|---|---|---|
| 1 | Pedido de conclusão com arquivos que o próprio interno pode decidir | **Para conferir**. O pedido aparece uma vez no bloco de comprovantes do Painel e conta no selo **Para conferir** do projeto. |
| 2 | Pedido de conclusão pendente, com ou sem arquivos, que cabe a outra pessoa decidir | **Aguardando confirmação**, com a data do envio quando visível. Usar **Administração · Confirmação da conclusão** no Painel, como na fila atual. |
| 3 | Tarefa **Aguardando documento do cliente** ou **Sob análise do órgão ambiental** | Indicar o nome do cliente ou **Órgão ambiental**, junto do status registrado na tarefa. |
| 4 | Subtarefa aberta com outra pessoa em uma tarefa de que o interno participa | Mostrar o nome e o papel quando disponíveis no acesso atual. Para este critério, o interno participa quando responde pela tarefa, tem atribuição direta a ela ou responde por uma de suas subtarefas. Mostrar **Cobrar** no Painel somente quando a ação vigente permitir. |

Os dois status da prioridade 3 pertencem à tarefa. Uma subtarefa própria que ainda pode ser executada mantém sua situação, mesmo quando a tarefa-mãe espera o cliente ou o órgão. Uma tarefa de outro responsável em **Em andamento** também segue seu fluxo normal, por si só. A cobrança usa as regras vigentes, inclusive para prestadores sem conta e para a aba **Da equipe**, onde o botão exige atraso. Cliente, órgão e fila de confirmação aparecem como responsáveis pela espera, sem botão de cobrança nessas linhas. [Protótipo do Painel](../../telas-novas/colaborador-interno/01-painel.html) · [Regras de cobrança](fase4-cobrar-responsavel.md)

## 2. Onde a regra aparece

| Tela | Proposta |
|---|---|
| **Painel** | Em **Aguardando outras pessoas**, reunir os itens do trabalho em que o interno participa, com uma linha por tarefa ou subtarefa que está efetivamente parada. Uma tarefa que depende apenas de uma subtarefa aparece por meio da linha dessa subtarefa. Se a tarefa tem um motivo próprio e uma subtarefa também está parada por motivo próprio, as duas aparecem. O cartão superior continua contando as linhas do bloco. **Fazer agora**, a faixa da semana e os cartões de prazos continuam mostrando o trabalho que o interno pode executar. A tarefa que depende de uma subtarefa sai de **Fazer agora**, inclusive quando o próximo passo é conferir o comprovante dessa subtarefa. |
| **Minhas tarefas** | Usar **Aguardando outras pessoas** nas abas **Minhas** e **Da equipe**. **Minhas** mantém seu alcance atual. Quando só uma subtarefa de outra pessoa explica a espera, mostrar a tarefa com a indicação da dependência se ela já fizer parte da seleção de **Minhas**. Uma subtarefa própria aguardando confirmação aparece pela própria linha. **Da equipe** filtra as linhas dos itens efetivamente em espera no seu escopo, incluindo as tarefas de colegas. As dependências podem aparecer na linha da tarefa em **Todos**. Um envio que o interno pode decidir aparece como **Conferir** em **Todos** e fica fora de **Aguardando outras pessoas**. |
| **Meus projetos** | Mostrar **“X aguardando terceiros”** quando houver itens do projeto no bloco de espera do Painel. O selo usa a mesma contagem, agrupada por projeto, e fica separado de **Para conferir**. A tarefa que apenas representa a dependência de uma subtarefa na lista **Minhas** não soma uma segunda espera. |

Em **Minhas tarefas**, manter `?aguardando=1` e aceitar o parâmetro também com `aba=equipe`. O filtro de espera pode ser combinado com busca, cliente, projeto, tipo, situação de prazo e, em **Da equipe**, responsável. A contagem do botão deve corresponder às linhas que aparecem ao ativá-lo com os demais filtros selecionados. Em **Todos**, ordenar os itens em espera após o trabalho que pode ser executado e antes dos encerrados, com a ordenação por prazo dentro do grupo e itens sem prazo no fim. A coluna **Status** continua mostrando o status real. O PDF das duas abas usa os mesmos filtros e a mesma ordem da tela. O PDF de **Meus projetos** mantém os indicadores atuais, pois o selo proposto é o do cartão. [Protótipo de Minhas tarefas](../../telas-novas/colaborador-interno/02-minhas-tarefas.html) · [Protótipo de Meus projetos](../../telas-novas/colaborador-interno/03-meus-projetos.html)

## 3. Contagens e prazos

- **Itens seus abertos**, no cartão de cada projeto no Painel, passa a usar o mesmo total de **Minhas pendências** de **Meus projetos**. A contagem inclui tarefas e subtarefas próprias abertas, inclusive sem prazo, com dependência ou aguardando confirmação. O vínculo pela conta ou pela pessoa envolvida segue o critério existente. A subtarefa própria aberta de uma tarefa-mãe ativa já encerrada segue contando nas pendências pessoais, conforme a regra aprovada. O número independe do filtro e do dia selecionados em **Fazer agora**. [Contagem pessoal de projetos](../../src/lib/lista-meus-projetos.ts)
- **Aguardando outras pessoas** e **Aguardando terceiros** contam itens distintos por tipo e ID. **Para conferir** continua contando os pedidos que o interno pode decidir. Uma linha de lista pode indicar uma espera representada pela tarefa-mãe, por isso a contagem do filtro de **Minhas tarefas** acompanha as linhas da própria lista.
- A situação de espera e o prazo são calculados separadamente. A espera por cliente, órgão ou responsável, assim como um pedido sem comprovante, mantém o prazo em contagem. O item vencido pode entrar em **Aguardando outras pessoas** e no filtro de **Atrasados** de **Minhas tarefas**. Ele continua contando como atrasado onde a regra vigente considera todas as pendências, como **Minhas atrasadas**. Os cartões de prazo do Painel continuam vinculados a **Fazer agora**. A pausa permanece restrita ao pedido pendente com arquivo, no item enviado. Após rejeição ou retirada, o grupo é recalculado e o prazo original volta a contar. [Regra aprovada da pausa](comprovantes-etapa2-prazo.md) · [Janela de vencimentos do Painel](painel-janela-vencimentos.md)

## 4. Exemplos para aprovação

| Cenário em projeto em andamento | Painel e selo do projeto | Lista e prazo |
|---|---|---|
| Minha tarefa vencida espera um documento do cliente | Uma espera, com o nome do cliente. A tarefa conta em **Itens seus abertos**. | Entra nas duas abas quando visível e pode entrar também em **Atrasados**. |
| Minha tarefa sob análise do órgão tem uma subtarefa minha que posso executar | Uma espera pela tarefa. A subtarefa segue em **Fazer agora**. **Itens seus abertos** conta duas. | A tarefa passa no filtro de espera. A subtarefa mantém seu status e seu prazo. |
| Minha tarefa depende de duas subtarefas abertas de colegas | Duas esperas, uma por subtarefa. **Itens seus abertos** conta a tarefa, se for o único item próprio. | O filtro de **Minhas** mostra uma linha pela tarefa. O de **Da equipe** mostra as duas subtarefas visíveis. |
| Minha subtarefa espera confirmação há dois dias e foi enviada sem comprovante | Uma espera, com a data do envio. A subtarefa continua nas pendências próprias. | Entra no filtro de espera. Se venceu, continua atrasada. |
| Um externo envia comprovante que posso decidir em subtarefa da minha tarefa | Um envio em **Para conferir**. Esse envio soma zero em **Aguardando terceiros**. | A linha do envio mostra **Conferir** em **Todos**. O prazo da subtarefa fica pausado. |
| Tarefa própria tem status de espera e pedido de conclusão pendente com arquivo | Uma linha de confirmação. A data do envio prevalece na exibição. | A coluna **Status** conserva o status registrado e o prazo fica pausado até a decisão. |
| Colega tem uma tarefa sem vínculo com meu trabalho, em projeto que posso consultar por inteiro, e espera o órgão | A espera fica fora do Painel e do selo do projeto. | **Da equipe** mostra a tarefa no filtro de espera. |

## 5. Aceite e implementação após aprovação

- Usar uma regra compartilhada para determinar a espera, seu motivo principal e o item que a provoca. Reaproveitar a consulta de comprovantes que o interno pode decidir e as consultas com RLS. A proposta usa os dados e permissões existentes. O interno de um item consulta apenas o que já alcança, inclusive na exportação.
- Testar combinações de motivos no mesmo item, vínculos duplicados, tarefa e subtarefa com motivos próprios, registros encerrados ou desativados, pedido com e sem arquivo, retirada, rejeição e confirmação. Verificar a virada do prazo em Brasília e uma subtarefa sem prazo.
- Em integração, comparar um interno com atribuição integral, um com acesso por item e outro de fora do projeto. Conferir que o evento e a contagem só usam as linhas visíveis e que a ação **Conferir** continua restrita a quem pode decidir.
- No navegador, conferir os filtros das duas abas, os totais do botão e dos cartões, o selo por projeto e o contador de itens próprios antes e depois de um envio. Conferir a seleção e a ordem do PDF e a apresentação a 375 px.

**Recomendação para aprovação.** Implementar as três telas e a contagem pessoal do Painel em uma entrega, com prioridade para o próximo passo de cada item e a regra de prazo aprovada.
