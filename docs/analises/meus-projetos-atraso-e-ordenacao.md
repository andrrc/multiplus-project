# Meus projetos — atraso e ordem das pendências

**14/12/2026 · André aprovou as duas propostas.** Ambas foram implementadas em `prepararMeusProjetos`, usada pela lista do interno e pelo PDF. A comparação abaixo registra a situação no momento da análise.

## 1. Quais projetos aparecem em “Com atraso”?

Hoje a aba reúne projetos a iniciar ou em andamento com alguma tarefa aberta vencida, de qualquer responsável. Já o indicador “Minhas atrasadas” conta as tarefas e subtarefas abertas do interno, incluindo atribuições pela pessoa envolvida vinculada à conta. Por isso, um projeto cujo cartão mostra “Minhas atrasadas 1” pode ficar fora da aba.

**Proposta.** Entre os projetos a iniciar ou em andamento que o interno já vê, incluir aqueles com **ao menos um item próprio atrasado ou com a data prevista de conclusão do projeto vencida**. O dia do vencimento ainda conta como em prazo. Reutilizar o dia de referência dos cartões e o contador “Minhas atrasadas”. Um item em conferência continua pendente e tem seu prazo suspenso. O prazo do projeto é avaliado independentemente.

| Cenário de um projeto em andamento | Hoje | Proposta |
|---|---|---|
| Só uma tarefa do colega venceu, projeto em dia | Fica na aba | Sai |
| Só uma subtarefa do interno venceu, projeto sem previsão | Fica fora | Entra |
| Só o projeto venceu ontem | Fica fora | Entra |
| Tarefa aberta do interno vencida, fora de conferência | Entra | Entra |
| Única tarefa vencida está em conferência, projeto vence hoje | Fica fora | Fica fora |

Concluídos e cancelados continuam fora da aba, inclusive com pendências residuais. O HTML ilustrativo considera a contagem de atrasadas antes de verificar o encerramento. A recomendação preserva o tratamento de encerrados do sistema. Caso o objetivo seja acompanhar todas as tarefas vencidas da equipe, a alternativa é manter a seleção atual e explicitar esse alcance no rótulo.

## 2. Como ordenar por minhas pendências?

Hoje vale só o total de pendências próprias. **Proposta.** Ordenar por quantidade de atrasadas próprias e, em seguida, por total de pendências próprias, ambos do maior para o menor. Em empate nos dois números, usar nome do projeto em ordem alfabética e ID como último desempate para dar uma sequência reproduzível à tela e ao PDF.

| Projeto | Minhas atrasadas | Minhas pendências | Posição hoje | Posição proposta |
|---|---:|---:|---:|---:|
| Licença | 0 | 5 | 1 | 3 |
| Sondagem | 2 | 3 | 2 | 1 |
| Inventário | 2 | 2 | 3 | 2 |

A ordem vale dentro da seleção atual. Um projeto com prazo próprio vencido e zero pendências do interno pode entrar em “Com atraso” e aparecer depois dos que têm pendências dele.

## Alcance e verificação após aprovação

- Implementar em `prepararMeusProjetos`, compartilhada pela lista e pelo PDF. A consulta já entrega a previsão do projeto, as pendências e as atrasadas próprias. A proposta dispensa migration e alteração de acesso.
- Calcular a contagem da aba após a busca e o filtro de cliente, pelo mesmo critério da lista. Um projeto com dois motivos para entrar conta uma vez.
- Testar os cenários da tabela, o vencimento hoje, os encerrados, os empates e a combinação de filtros. Conferir os mesmos projetos, na mesma ordem, na tela e na exportação.
- A ordenação por prazo e o selo de espera por terceiros têm decisões próprias.

Fontes do projeto: [protótipo 03](../../telas-novas/colaborador-interno/03-meus-projetos.html), [seleção da lista](../../src/lib/lista-meus-projetos.ts) e [exportação do colaborador](../../src/lib/exportacao-pdf-colaborador.ts).
