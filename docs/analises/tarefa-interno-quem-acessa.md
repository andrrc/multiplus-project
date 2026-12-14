# Quem acessa esta tarefa na visão do colaborador interno

**Aprovada por André em 14/12/2026 e implementada.**

O [protótipo 05-tarefa](../../telas-novas/colaborador-interno/05-tarefa.html) mostra quem acessa a tarefa e por qual vínculo. Antes desta entrega, [a consulta nominal da tarefa](../../src/lib/acesso-projeto.ts) era exclusiva da administração. A [decisão para o detalhe do projeto](projeto-interno-quem-acessa.md) já permitia ao interno com atribuição explícita ao projeto inteiro ver a lista reduzida do projeto. O bloco da tarefa mostra o alcance de cada pessoa nesta tarefa e nas suas subtarefas.

## Recomendação

Exibir o bloco somente ao **colaborador interno com atribuição explícita ao projeto inteiro**, com conta, cliente, projeto e tarefa ativos. Atribuição, responsabilidade ou vínculo com pessoa envolvida apenas na tarefa ou em uma subtarefa continua dando o acesso previsto para aquele item. Só a atribuição ao projeto habilita a lista nominal. Administração, colaborador externo e portal seguem com suas telas atuais.

Mostrar nome de exibição, papel e o vínculo mais amplo em uma linha por pessoa. Usar **Você** para a conta em sessão e listar somente contas ativas com acesso efetivo. A ordem dos vínculos é administração, projeto inteiro, tarefa e subtarefas. Ao chegar às subtarefas, contar cada subtarefa ativa acessível uma vez. Pessoas cadastradas sem login ficam fora da relação.

| Exemplo | O que aparece |
|---|---|
| Interno com vínculo no projeto e em duas subtarefas desta tarefa | Uma linha, “Colaborador interno · Pelo projeto”. Se for a conta da sessão, o nome aparece como “Você”. |
| Externo com acesso à tarefa também é responsável por uma de suas subtarefas | Uma linha, “Colaborador externo · Só esta tarefa”. |
| Externo tem acesso a duas subtarefas e nenhum vínculo de alcance maior | Uma linha, “Colaborador externo · 2 subtarefas”. |
| Empresa tem três contas ativas de portal e a tarefa é visível como etapa | Uma linha com o nome da empresa, “Portal do cliente · Visão resumida”. |

O resumo do portal indica a leitura da etapa e omite os nomes individuais e a contagem de contas. O bloco também omite contatos, identificadores pessoais, nomes de subtarefas e links de cadastro. Contas de outros projetos e contas sem acesso efetivo à tarefa ou às suas subtarefas ficam fora.

## Implementação

A função `acessos_da_tarefa_para_interno` confere a sessão, o perfil, a atribuição explícita e os estados dos registros ao receber o ID da tarefa. O servidor usa o contexto restrito e o retorno nominal contém apenas os campos do cartão. A montagem dos vínculos leva em conta a responsabilidade direta, os vínculos de pessoa envolvida com conta e as restrições da empresa do externo.

## Aceite

- O interno do projeto vê uma linha por conta, com o alcance mais amplo, e uma linha de portal somente quando a etapa estiver disponível para o cliente. Conferir projeto, tarefa, uma ou várias subtarefas, responsabilidade direta e pessoa envolvida com conta.
- Testar interno com acesso só por tarefa ou subtarefa, interno alheio, colaborador externo, cliente e sessão ausente pela página e pela função de consulta. Nomes e contagens ficam indisponíveis nesses casos.
- Revogar a atribuição ao projeto ou desativar conta, cliente, projeto, tarefa ou subtarefa e verificar o efeito correspondente na consulta. Conferir os campos retornados pelo banco e a lateral no celular.

**Decisão de 14/12/2026.** André aprovou a lista nominal reduzida para o interno atribuído ao projeto inteiro. A consulta valida a conta e a atribuição no banco em cada leitura. A linha da empresa acompanha a trilha de etapas do portal, que exclui tarefas canceladas. Vínculos já válidos de externos de prestadores, inclusive prestadores desativados, continuam contando enquanto as contas estão ativas.
