# Agenda do colaborador interno — prazos, visitas e ocorrências

**15/12/2026 · Aguardando aprovação.** Referência de produto: RF-036, ADR-009 e protótipo `colaborador-interno/07-agenda`.

O protótipo mostra tarefas, subtarefas, previsões de conclusão de projeto e visitas com hora. A Agenda atual monta os eventos a partir de tarefas, inclusive as ocorrências projetadas e as visitas identificadas pelo status **Visita/reunião agendada**. O calendário, a lista, o painel do dia e o PDF já compartilham a seleção do mês. Hoje, duas tarefas diferentes com o mesmo nome, projeto e data podem aparecer como uma só. [Protótipo](../../telas-novas/colaborador-interno/07-agenda.html) · [Consulta e montagem](../../src/lib/projetos-tarefas.ts) · [Agenda atual](../funcionalidades/agenda.md)

## 1. Mostrar os prazos que já estão cadastrados

| Evento | Recomendação | Destino |
|---|---|---|
| **Subtarefa** | Usar seu próprio prazo, status e responsável por conta ou pessoa vinculada. Mostrar o nome da tarefa de origem. Incluir subtarefas cadastradas e ativas com prazo, inclusive as que permanecem abertas sob uma tarefa-mãe encerrada e ativa, com o status real da subtarefa. | Abrir a tarefa com a subtarefa selecionada e expandida. |
| **Prazo do projeto** | Usar a previsão de conclusão que o interno já pode consultar em **Meus projetos**, inclusive quando chega ao projeto por um item. Mostrar o marco uma vez por projeto. Usar a situação do próprio projeto para o semáforo. | Abrir o detalhe em **Meus projetos**. |

Calendário, lista, painel do dia e PDF mostram os mesmos eventos do mês, com tipo explícito. Dentro de um dia, mostrar primeiro as visitas com hora, em ordem de horário, e depois os demais eventos por nome. Usar o identificador como desempate. Eventos concluídos ou cancelados aparecem esmaecidos na data cadastrada. A Agenda exige data e cadastro ativo em toda a cadeia do item, inclusive cliente, projeto e tarefa-mãe. Subtarefas entram quando cadastradas. A projeção de recorrências continua a partir das séries de tarefas. [Especificação do interno](../../telas-novas/colaborador-interno/00-especificacao-colaborador-interno.md) · [Modelo de dados](../../prisma/schema.prisma)

### Filtros e acesso

| Filtro | Seleção proposta |
|---|---|
| **Todos** | Tarefas, subtarefas, prazos de projeto, visitas e ocorrências projetadas do escopo. |
| **Prazos** | Tarefas, subtarefas e prazos de projeto, excluídas as visitas e reuniões. |
| **Só os meus** | Tarefas, subtarefas e visitas sob responsabilidade do interno, inclusive as projeções de tarefas correspondentes. A atribuição a um projeto dá acesso ao marco, mas o cadastro do projeto carece de responsável individual. O marco fica em **Todos** e **Prazos**. |
| **Responsável** | Aplicar o responsável do próprio item em tarefas, subtarefas e visitas. **Sem responsável** seleciona itens cujo cadastro admite responsável e nenhum está vinculado. Para consultar marcos de projeto, usar **Todos os responsáveis**. |
| **Visitas e reuniões / Recorrentes** | O primeiro filtra visitas e reuniões. O segundo filtra tarefas de séries, incluindo projeções. A subtarefa de uma tarefa recorrente entra como prazo cadastrado da subtarefa. |
| **Cliente** | Combinar com qualquer opção acima. As opções de cliente e responsável vêm do escopo atual, inclusive de projetos com previsão e nenhum prazo de tarefa no mês. |

Manter `/minha-agenda` e seu PDF restritos ao colaborador interno. Consultar cada nível sob a RLS vigente. A atribuição a um item permite ler o projeto associado conforme o acesso atual. A leitura das subtarefas dos colegas exige que esse acesso já exista. Calcular **Você** pelo vínculo do próprio interno, inclusive quando ele acessa apenas o item e a consulta de nomes da equipe tem alcance menor. Selecionar apenas nome, identidade e contexto necessários, datas, status, recorrência e responsáveis. [Escopo da Agenda já aprovado](restricao-externo-e-agenda-interno.md) · [Filtros atuais](../../src/lib/agenda-itens.ts)

## 2. Fazer a faixa de atrasados abrir os mesmos itens que ela conta

Contar os eventos reais e abertos cuja data seja anterior tanto ao começo do mês exibido quanto ao dia atual em Brasília. Aplicar os filtros da Agenda ao conjunto. Incluir o marco de projeto vencido enquanto o projeto estiver **A iniciar** ou **Em andamento**. Na tarefa ou subtarefa, usar a regra de prazo já aprovada. Um pedido de conclusão pendente com comprovante suspende apenas o prazo do item enviado. Um pedido sem comprovante ou a espera pelo cliente ou órgão mantém a data em contagem.

**Ver atrasados** abre na própria Agenda uma lista dos itens contados, ordenada do vencimento mais antigo ao mais recente, com links para os registros. Recomendo esse destino porque hoje o atalho abre uma lista de tarefas, que não representa os marcos de projeto nem o recorte de meses anteriores. O PDF mensal segue a seleção do mês exibido. [Atalho atual](<../../src/app/(painel)/minha-agenda/page.tsx>) · [Pausa durante a conferência](comprovantes-etapa2-prazo.md)

## 3. Identificar cada ocorrência pelo registro ou pela série

- **Registros gravados.** Identificar tarefa, subtarefa e projeto por tipo e ID. Duas tarefas de mesmo nome e data aparecem separadamente, com destino próprio. Quando o nome coincidir no mesmo dia e projeto, mostrar também o código do item para distingui-las na tela e no PDF.
- **Projeções.** Usar a identidade da série, com o ID da tarefa raiz quando `serieId` estiver vazio, e o dia civil da ocorrência calculada. Uma projeção desse dia cede lugar à ocorrência cadastrada da mesma série. Séries diferentes continuam distintas. Reaproveitar a regra vigente de cálculo, incluindo as prorrogações. `prazoOriginal` é a âncora da série e pode ser igual em várias ocorrências. [Regra de projeção](../../src/lib/regras-projetos-tarefas.ts) · [Recorrência prorrogada](subtarefas-da-recorrencia-prorrogada.md)
- **Escopo da correção.** Aplicar a nova identidade à Agenda do interno e ao PDF dela. A Agenda administrativa segue o escopo anterior de RF-036. A mudança dessa outra Agenda pode ser aprovada em separado. [RF-036](../SRS_Multiplus_Software_v1.0.md#rf-036--agenda-mensal-do-administrador)

## 4. Registrar a hora da visita ou reunião

Recomendo uma segunda entrega para o dado novo. Usar a data que a Agenda já exibe para a visita e acrescentar uma **hora opcional por ocorrência** no cadastro da tarefa em **Visita/reunião agendada**. Representar a hora civil de Brasília em minutos desde meia-noite, admitir `00:00` e validar o intervalo de `00:00` a `23:59` no servidor e no banco. Exibir a hora em `HH:mm` no calendário, na lista, no painel do dia e no PDF. As visitas anteriores começam com o campo vazio e continuam aparecendo pela data. Usar a hora para exibição e ordem dentro do dia. Os atrasos e avisos seguem a data civil do prazo. [Horários em Brasília](padronizacao-horarios-brasilia.md)

Permitir que a administração informe a hora pelo formulário da tarefa. Permitir ao interno que já edita a tarefa aberta por atribuição ao projeto inteiro informar, alterar ou limpar a hora de uma tarefa avulsa, com as mesmas verificações e limites da edição atual. Para séries, a edição da hora fica com a administração, como a edição do prazo. Registrar a alteração no histórico. Cada ocorrência projetada ou criada pela recorrência começa com a hora em branco, pois a hora cadastrada vale para o evento específico. [Permissões de escrita do interno](fase3b-escrita-do-colaborador-interno.md)

O protótipo identifica também visitas concluídas. Hoje a categoria depende do status em vigor. Para conservar esse tipo no calendário e no PDF, recomendo registrar que a ocorrência foi agendada como visita, inclusive quando só tem data. Conservar esse vínculo ao concluir ou cancelar a visita. Se a tarefa voltar para outro status aberto, limpar o agendamento vigente e registrar a mudança no histórico. Preencher o vínculo inicial nas tarefas com status **Visita/reunião agendada**. [Visita concluída no protótipo](../../telas-novas/colaborador-interno/07-agenda.html#calWrap)

### Decisões para aprovação

1. **Prazos, identidade e navegação.** Aprovar subtarefas e marcos de projeto no calendário, na lista e no PDF do interno, com os filtros acima. Corrigir a identificação por registro ou série e levar **Ver atrasados** ao conjunto exato contado pela faixa. Esta entrega reaproveita os dados cadastrados.
2. **Hora e histórico de visita ou reunião.** Aprovar a hora opcional por ocorrência em Brasília, a conservação do tipo ao encerrar a visita e a edição conforme a regra acima. Esta entrega exige migration e revisão das funções de escrita e do histórico.

## Critérios de aceite

| Dado | Quando | Então |
|---|---|---|
| Uma subtarefa própria vence hoje e a tarefa-mãe vence em outro dia | O interno usa **Só os meus** e exporta o mês | A subtarefa aparece em seu próprio dia com o responsável correto. O link abre sua linha na tarefa e o PDF contém o mesmo evento. |
| O interno só responde por uma subtarefa de um projeto e há uma subtarefa de colega | Consulta **Todos** e **Prazos** | Vê o marco do projeto que já pode consultar e somente as subtarefas permitidas pelo seu acesso. Um interno alheio fica fora desse escopo na tela, nos filtros e no PDF. |
| Há duas tarefas com mesmo nome e prazo, uma projeção com registro gravado da mesma série e outra série com mesma data | Consulta o dia | Cada tarefa gravada e cada série distinta aparece em sua linha. A projeção já cadastrada aparece uma vez. |
| Há tarefas, subtarefas e um projeto vencidos em meses anteriores, com um item em conferência | Filtra a Agenda e abre **Ver atrasados** | A lista contém exatamente os itens do total, exclui o item em conferência e preserva os filtros e o mês de referência. |
| Uma visita está marcada para `00:00`, outra para `14:00` e outra tem só data | Abre o dia e exporta | As horas aparecem no dia cadastrado, na ordem esperada e com os mesmos valores no PDF. Uma projeção futura fica sem hora até receber seu próprio agendamento. |
| Uma visita cadastrada é concluída ou cancelada | Consulta o dia e o PDF | A linha mantém o tipo **Visita ou reunião** e mostra o estado encerrado, inclusive quando o agendamento tinha só data. |
| Uma tarefa, seu projeto ou seu cliente foi desativado | Consulta Agenda, faixa e PDF | A cadeia desativada fica fora da seleção. |

Cobrir as viradas de dia e mês em Brasília, filtros combinados, recusa de perfis no servidor, preservação da edição para registros antigos e layout a 375 px e no desktop. Verificar que a consulta do interno continua limitada ao mês, às séries usadas na projeção e aos candidatos da faixa, sem carregar árvores completas de projetos. [Testes da Agenda interna](../../tests/integration/agenda-colaborador.integration.test.ts) · [Testes do PDF](../../tests/integration/exportacao-pdf-colaborador.integration.test.ts)
