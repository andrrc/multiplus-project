# Conclusão de tarefas recorrentes pela edição

**Status. Duas recomendações aprovadas e implementadas em 22/12/2026.** A análise cobre **Editar tarefa** na administração, quando salvar o formulário muda o status para **Concluído**, e a configuração usada para gerar a próxima ocorrência e suas subtarefas.

## O que ocorria antes da correção

| Entrada | O que acontece ao selecionar **Concluído** |
|---|---|
| **Status no detalhe da tarefa ou do projeto**, sem pedido pendente | `concluirTarefa` chama a operação SQL que conclui e materializa a próxima ocorrência. A ação emite o aviso de conclusão. |
| **Editar tarefa**, sem pedido pendente | `atualizarTarefa` salva os campos e grava o status diretamente. A alteração de status aparece no histórico. A próxima ocorrência e o aviso de conclusão ficam ausentes. |
| **Editar tarefa**, com pedido pendente | Primeiro a edição é gravada. Em outra transação, o pedido é aprovado pela rotina de decisão, que conclui e materializa a próxima ocorrência com os dados então gravados. Se a decisão falhar depois da edição, os campos já podem ter sido salvos. |

A revisão anterior reproduziu a diferença no PostgreSQL de teste com duas tarefas mensais equivalentes e sem pedido pendente. A operação usada pelo detalhe criou **uma** próxima ocorrência. A operação usada pela edição criou **zero**. Os efeitos sobre avisos e a separação das transações foram verificados por leitura do código. [Revisão de consistência](consistencia-entre-perfis.md#continuação-da-revisão) · [Ações de edição e conclusão](<../../src/app/(painel)/projetos/actions.ts>) · [Serviços de tarefa](../../src/lib/projetos-tarefas.ts) · [Histórico automático](../../prisma/migrations/20261202180000_historico_automatico/migration.sql)

## 1. Compartilhar a operação de conclusão

**Recomendação.** Tratar a mudança efetiva para **Concluído** como uma conclusão, pelo formulário, pelo detalhe ou pelo cartão de tarefa no projeto. Na edição, validar os campos do formulário, aplicar as alterações e concluir na mesma transação de banco. A rotina comum faz a transição de status e materializa a próxima ocorrência, quando a regra vigente permite. Os campos editados que já são herdados na recorrência, como responsável e exigência de comprovante, passam para a nova ocorrência com seus valores salvos. [RF-006 e RN-008](../SRS_Multiplus_Software_v1.0.md#rf-006--recorrência-automática-de-tarefas) · [Função SQL vigente](../../prisma/migrations/20261214191000_classificacao_documentos/migration.sql)

- **Com pedido pendente de conclusão.** A ação continua sendo uma aprovação do pedido. A rotina de decisão grava o autor, o horário e o resultado na mesma transação da edição e da conclusão. O pedido e seus anexos continuam ligados à ocorrência concluída. Se o pedido selecionado tiver sido retirado ou decidido concorrentemente e a aprovação ficar inválida, o salvamento falha com orientação para recarregar, sem aplicar parte da edição nem concluir por outro caminho. [Regra atual de decisão](aprovacao-conclusao-tarefas-subtarefas.md)
- **Sem pedido pendente.** Aplicar a conclusão direta da administração. Se a tarefa já estava concluída, salvar os outros campos como uma edição comum. Aplicam-se as permissões atuais de edição, conclusão direta e aprovação delegada.
- **Histórico e avisos.** Registrar a transição real de status e emitir, depois do commit, o mesmo aviso de conclusão do detalhe, com os destinatários e preferências atuais. Quando houver aprovação, enviar também o resultado ao solicitante pelo fluxo existente. Salvar outra vez uma tarefa já concluída não dispara um segundo aviso. Atualizar as visões que mostram a tarefa e a próxima ocorrência, inclusive a Agenda. [Ações e eventos](<../../src/app/(painel)/projetos/actions.ts>)
- **Falha e concorrência.** Ler o estado atual da tarefa e do pedido sob as proteções da mesma transação e manter uma ordem de bloqueio compatível com a decisão existente. Se a gravação ou a conclusão falhar, reverter as alterações no banco. Envios repetidos ou concorrentes da conclusão da mesma tarefa devem produzir uma única transição e uma única ocorrência para a mesma série e data. Quando o próximo registro já existir, aproveitar o registro existente, preservando os seus dados.

**Integração com o código atual.** A gravação dos campos e as rotinas de conclusão e decisão devem poder usar a mesma transação. A edição entrega a tarefa ao procedimento `concluir_tarefa` ainda no status anterior, pois ele retorna imediatamente quando encontra **Concluído**. O procedimento já aceita a data da série para calcular as cópias das subtarefas. A proposta reaproveita esse parâmetro e os cálculos existentes, sem criar um segundo processo de recorrência. [Serviço de tarefas](../../src/lib/projetos-tarefas.ts) · [Procedimento SQL](../../prisma/migrations/20261214191000_classificacao_documentos/migration.sql)

## 2. Prazo, frequência e subtarefas no mesmo salvamento

**Recomendação.** Calcular a **data da próxima tarefa** com o prazo, a periodicidade e o dia semanal que acabaram de ser salvos, mantendo o `prazoOriginal` como âncora onde a regra da série o usa. Se só o prazo mudar, aplicar o cálculo atual, inclusive a regra para identificar a ocorrência da série a que pertence o prazo vigente. Se a periodicidade ou o dia semanal mudar junto com a conclusão, usar a configuração anterior para medir a distância das subtarefas até a ocorrência que está sendo encerrada e aplicar essa distância à nova data. Assim, mudar o calendário das próximas tarefas preserva os intervalos das subtarefas do ciclo que acabou. Na ativação de uma recorrência em uma tarefa avulsa, aplicar o cálculo e a referência definidos pela configuração salva, pois não havia um ciclo anterior. [Cálculo atual](../../src/lib/regras-projetos-tarefas.ts) · [Regra aprovada para as subtarefas](subtarefas-da-recorrencia-prorrogada.md)

| Cenário | Resultado proposto |
|---|---|
| Mensal de 10/01, com prazo alterado para 20/01. A subtarefa vencia em 05/01. | Conclui com prazo 20/01. A próxima tarefa é em **10/02** e a subtarefa copiada vence em **05/02**. |
| Mensal ancorada em 31/01/2027, com prazo alterado para 01/02. | O prazo ainda cai no ciclo de janeiro. A próxima ocorrência é **28/02/2027**. |
| A mesma tarefa com prazo alterado para 02/03/2027. | Pela regra atual, o prazo já pertence ao ciclo de 28/02. A próxima é **31/03/2027**. Exibir a data prevista no formulário ajuda a identificar o efeito antes de gravar. |
| Mensal ancorada em 10/01, alterada para trimestral no mesmo envio. | A próxima tarefa é em **10/04**. Uma subtarefa que vencia cinco dias antes da ocorrência atual vence em **05/04**. |
| Semanal de segunda, com prazo em 11/01/2027 e subtarefa em 08/01. Ao concluir, muda para quarta. | A próxima tarefa é em **13/01/2027**. Mantendo a distância original de três dias, a subtarefa copiada vence em **10/01/2027**. |
| Altera para **Sem recorrência**, ou a série já está encerrada. | A tarefa conclui sem criar uma próxima ocorrência. Ocorrências que já existem ficam como estão. |

**Alternativa para a mudança de frequência ou dia semanal.** Aplicar a configuração salva tanto ao próximo prazo quanto à referência das subtarefas. Isso reproduz o resultado de salvar a edição primeiro e concluir depois pelo detalhe. No exemplo semanal, a quarta de referência passa a ser **06/01**. A subtarefa de 08/01 fica dois dias depois da referência e a cópia vence em **15/01**, depois da nova tarefa em 13/01. A recomendação preserva a posição da subtarefa em relação ao ciclo que está sendo concluído quando o formulário recebe as duas mudanças juntas. Os exemplos de datas foram conferidos com as funções atuais de recorrência em 2027.

**Na tela.** Manter **Concluído** no seletor e **Salvar alterações** no formulário. Ao selecionar esse status para uma tarefa aberta, mostrar se o envio também aprova um pedido e, para recorrência ativa, a data da próxima ocorrência calculada a partir dos dados do formulário. A indicação atual da frequência usa o dia exibido no campo de prazo para recorrências mensais e anuais, embora o cálculo use a âncora da série. O resumo precisa refletir a mesma regra aplicada pelo servidor, inclusive quando a série estiver encerrada. [Formulário](<../../src/app/(painel)/tarefas/[id]/editar/page.tsx>) · [Campos da recorrência](<../../src/app/(painel)/projetos/campos-recorrencia.tsx>)

## Critérios de aceite

1. Concluir tarefas mensais equivalentes pelo detalhe e pela edição, sem editar o calendário, gera o mesmo próximo prazo e os mesmos efeitos observáveis de histórico, aviso, subtarefas e documentos de apoio. Verificar a ocorrência na Agenda como registro materializado.
2. Salvar com prazo editado dentro do ciclo mantém a âncora e a distância prevista das subtarefas. Conferir mês curto, prazo que cruza a ocorrência seguinte, troca para trimestral, mudança de dia semanal e **Sem recorrência**. Cobrir a mudança de regra com prazo editado no mesmo envio.
3. Concluir pela edição com pedido pendente confirma o pedido uma vez, registra quem decidiu, mantém seu comprovante e só gera a próxima ocorrência depois da aprovação. Uma falha na decisão impede o salvamento parcial dos campos. O interno, o externo e o cliente continuam sem acesso ao formulário administrativo.
4. Repetir o salvamento, fazer duas conclusões concorrentes da mesma tarefa ou encontrar a próxima ocorrência já criada mantém um único registro para a mesma série e prazo. Uma edição comum de tarefa concluída atualiza os campos permitidos sem reaplicar a conclusão. Uma falha após validar o formulário não deixa uma tarefa marcada como concluída sem a ocorrência que deveria gerar.
5. A jornada de navegador cobre o formulário administrativo com e sem pedido pendente. Os testes de integração conferem o estado persistido, a transação, a concorrência e as permissões. Os cenários de agenda e de cópia de documentos continuam sujeitos aos testes do módulo. [Testes de recorrência e aprovação](../../tests/integration/projetos-tarefas-a4.integration.test.ts) · [Testes de cópia de documentos](../../tests/integration/tarefa-documentos-e-duplicar.integration.test.ts)

## Aprovação

1. **Conclusão pela edição.** Usar a mesma operação de conclusão do detalhe, com edição, decisão do pedido quando aplicável e materialização na mesma transação.
2. **Edição da recorrência no mesmo envio.** Usar a configuração salva para calcular a próxima tarefa e, se a frequência ou o dia semanal mudar, preservar para as subtarefas a referência do ciclo que está sendo encerrado. Manter **Sem recorrência** como escolha para concluir sem gerar uma nova ocorrência.

A correção vale para novos salvamentos. Séries com ocorrências antigas ausentes devem ser avaliadas separadamente, pois o histórico pode incluir uma interrupção intencional ou uma ocorrência já cadastrada por outro caminho.
