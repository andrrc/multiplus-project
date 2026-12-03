# Fase 4b-2: avisos com contexto e ações diretas

> Estado: **aprovada em 2026-12-03, com as seis recomendações (1 = a, 2 = a, 3 = a, 4 = a, 5 = a, 6 = a), e implementada em 2026-12-03** (seção 10).
> Origem: planejamento (linha "Avisos: contexto de cada aviso e ações diretas") e decisão 6 da [análise do "Cobrar responsável"](fase4-cobrar-responsavel.md),
> que deixou o botão de cobrar dentro dos avisos para esta entrega. Referência visual: `telas-novas/*/10-avisos.html`, `08-avisos.html` e `02-avisos.html`.

## 1. O que o protótipo pede

Cada aviso do protótipo tem, além de ícone, título, descrição e hora:

1. **Contexto**: uma linha com o cliente e o projeto ("Indústria Alfa Ltda · Gestão ambiental 2026"). No colaborador externo, a linha é a origem do aviso ("Devolvido por André Vieira", "Aviso automático", "Mensagem da tarefa").
2. **Trecho do comentário**, nos avisos de comentário e menção.
3. **Ações diretas**: "Ver comprovantes" (pedido de conclusão), "Cobrar responsável" (item atrasado) e, para o externo, "Abrir".
4. **Arquivamento**: "Avisos com mais de 90 dias são arquivados automaticamente e continuam no histórico de cada registro".

## 2. O que existe hoje

- `Notificacao` guarda `usuarioId`, `evento`, `titulo`, `mensagem`, `url`, `entidadeId`, `dedupeKey`, `lida`. A RLS deixa cada pessoa ler só os próprios avisos.
- `entidadeId` **não tem tipo** e muda de significado por evento: é o id da tarefa, da subtarefa, do projeto, do comentário, da mensagem, do pedido de prazo ou da solicitação de conclusão. Não dá para chegar ao cliente e ao projeto só com ele.
- A `url` também não serve de fonte: o pedido de conclusão que vai à administração aponta para `/subtarefas?conclusao=<solicitação>` (sem id de tarefa) e a atribuição de projeto do externo aponta para `/minhas-tarefas`.
- A caixa mostra no máximo os últimos 50 avisos, sem paginação, e nunca arquiva nada.
- Cada aviso já tem "Abrir registro" e "Marcar como lido/não lido". O evento `COBRANCA` e o botão de cobrar nas telas existem desde a 4b-1.

## 3. Achado que muda o escopo: não existe aviso de "item atrasado"

O botão "Cobrar responsável" do protótipo aparece num aviso de **prazo vencido** ("está 4 dias atrasada... escalonado para você após o limite configurado"). Hoje esse aviso não existe:

- o job de prazo (`dispararPrazoProximo`) só olha prazos **futuros** (`prazo >= hoje`) e só de tarefas;
- o aviso de prazo próximo vai **ao responsável** (ou à administração, se não houver responsável). Quem poderia cobrar nunca o recebe, e o responsável não pode cobrar a si mesmo.

Ou seja, "Cobrar responsável" dentro do aviso só ganha sentido junto com o aviso de atraso para a coordenação, que é a **régua de avisos e o escalonamento da Fase 6** (resposta da Talita em 23/11: a administração recebe a escalada depois de 3 dias de atraso). Sem ele, o botão ficaria preso em avisos que não têm relação com atraso. Daí a decisão 1.

## 4. Proposta

### 4.1 Guardar o alvo do aviso (migration)

Acrescentar a `notificacoes` duas colunas opcionais: `alvoTipo` (PROJETO, TAREFA ou SUBTAREFA) e `alvoId`, sem chave estrangeira (como `entidadeId`) e sem preencher os avisos antigos (o sistema ainda não está em produção e eles saem da caixa em 90 dias). Os disparos passam o alvo em `DadosEvento`. Só ids vão para o aviso: nenhum nome ou texto é copiado.

### 4.2 Contexto lido na hora, sob a RLS de quem lê

A página de avisos resolve, para cada aviso com alvo, tarefa → projeto → cliente **na consulta do leitor** (`comContextoDeUsuario`). O que a RLS de cada perfil não deixa ler simplesmente não aparece: quem perdeu o acesso ao item deixa de ver o nome do cliente e do projeto, o que não aconteceria com um nome copiado para o aviso. Formato: "Cliente · Projeto" e, quando o alvo é uma tarefa ou subtarefa, o nome do item já está no título. A linha é omitida se nada puder ser lido.

### 4.3 Trecho do comentário

Nos avisos `NOVO_COMENTARIO`, `entidadeId` já é o id do comentário. A caixa lê o texto na hora (até 140 caracteres, cortado em palavra, com reticências), sob a RLS do leitor, só para administração e interno. Nada é gravado no aviso. O cliente continua sem conteúdo e o externo não recebe comentários.

### 4.4 Ações diretas

- **Ver comprovantes:** nos avisos de pedido de conclusão da administração e do interno, quando o pedido está pendente e tem arquivos, o botão passa a se chamar "Ver comprovantes" (mesmo destino de hoje, a conferência do item). Sem arquivos ou já decidido, continua "Abrir registro".
- **Abrir:** para o externo o rótulo vira "Abrir" (só texto).
- **Cobrar responsável:** conforme a decisão 1.

### 4.5 Arquivamento

A caixa passa a listar só avisos dos **últimos 90 dias**. **Nada é apagado** (RF-039, e a retenção do histórico ainda está sem decisão da Talita). Uma linha de nota na página diz isso, como no protótipo. Não há job nem migration para isso.

## 5. Decisões que preciso de você

**Respondidas em 2026-12-03:** todas as recomendadas (1a, 2a, 3a, 4a, 5a, 6a). As opções abaixo ficam como foram propostas.

1. **"Cobrar responsável" dentro do aviso.**
   - **(a) Adiar para a Fase 6**, junto com o aviso de item atrasado para a administração, onde o botão faz sentido. A 4b-2 entrega o resto. **Recomendo.**
   - (b) Mostrar o botão em **qualquer aviso** cujo item esteja atrasado e que o leitor possa cobrar, calculado na hora. Funciona já, mas aparece em avisos de comentário e mensagem, sem relação com atraso.
   - (c) Criar agora um aviso mínimo "item atrasado" para a administração (puxa parte da Fase 6: job, dedupe, preferências, regra dos 3 dias).
2. **Como guardar o alvo:** (a) colunas `alvoTipo` e `alvoId` preenchidas pelos disparos, sem preencher os antigos. **Recomendo.** (b) derivar da `url`: não funciona nos dois casos da seção 2.
3. **Linha de contexto do externo:** (a) cliente · projeto como nos outros perfis, no que a RLS dele permitir. **Recomendo**, por não exigir dado novo. (b) A origem do protótipo ("Aviso automático", "Devolvido por..."): exige guardar quem gerou o aviso. (c) Sem contexto para o externo.
4. **Trecho do comentário:** (a) mostrar, lido na hora, só para administração e interno. **Recomendo.** (b) Não mostrar.
5. **"Ver comprovantes":** (a) renomear o botão nos pedidos pendentes com arquivos. **Recomendo.** (b) Manter "Abrir registro".
6. **Arquivamento:** (a) a caixa mostra só os últimos 90 dias e nada é apagado. **Recomendo.** (b) Apagar de verdade depois de 90 dias (conflita com RF-039 e com a retenção ainda aberta). (c) Não arquivar.

Não há pergunta bloqueante para a Talita. O que fica para ela é só a retenção do histórico, já registrada.

## 6. O que muda em dado e permissão

- **Dado:** duas colunas nulas em `notificacoes` (ids, sem nomes). Nenhuma tabela nova.
- **Permissão:** nenhuma. Cada pessoa continua lendo só os próprios avisos; os nomes de cliente, projeto e o texto do comentário vêm da RLS de quem lê. O externo e o cliente seguem sem ver o que já não viam.
- **Regra de prazo:** nada muda.

## 7. Arquivos prováveis

`prisma/schema.prisma` e uma migration (colunas e, se necessário, `GRANT`); `src/lib/notificacoes.ts` (`DadosEvento.alvo`, `listarNotificacoes` com contexto e janela de 90 dias); os disparos (`projetos/actions.ts`, `escrita-do-interno.ts`, `mensagens-item-avisos.ts`, `pedido-prazo/actions.ts`, `cobranca.ts`, `tarefas.ts`, `projetos-tarefas.ts`, `usuarios.ts`); `notificacoes/lista-avisos.tsx` e as páginas `notificacoes` e `minhas-notificacoes`; documentação.

## 8. Testes

- **Unitários:** formatação do contexto e do trecho (corte em palavra), regra da janela de 90 dias, escolha do rótulo "Ver comprovantes".
- **Integração (RLS e permissão, perfil permitido e negado):** o disparo grava o alvo; o contexto some quando o leitor não tem acesso ao item; o comentário só aparece para administração e interno; cliente e externo nunca recebem o texto; aviso de 91 dias não é listado e continua na tabela.
- **Navegador:** caixa de avisos a 375 px e no desktop, sem rolagem lateral, com contexto, trecho e o botão "Ver comprovantes".

## 9. Fora de escopo

O aviso de item atrasado e o escalonamento (Fase 6), "Avisos que você recebe" e o telefone editável (Fase 6), o agrupamento do filtro de tipos do protótipo, a paginação além de 50 avisos e qualquer apagamento de avisos.

## 10. Como ficou (2026-12-03)

- **Migration** `20261203120000_avisos_com_contexto`: tipo `AlvoAviso` (PROJETO, TAREFA, SUBTAREFA), colunas `alvoTipo` e `alvoId` em `notificacoes` e a CHECK `notificacoes_alvo_completo` (os dois juntos ou nenhum). Sem `GRANT` novo: a tabela já tem RLS e `GRANT`.
- **Disparos com alvo:** conclusão de projeto e de tarefa, comentário e menção (projeto, tarefa ou subtarefa), pedido e decisão de conclusão, cobrança, mensagem do externo, pedido de prazo, cancelamento pelo interno, atribuição e prazo próximo.
- **Contexto lido na hora:** `listarNotificacoes` resolve subtarefa → tarefa → projeto → cliente em consultas em lote, na transação de quem lê. Uma linha ausente (item que o RLS esconde ou que não existe mais) é ignorada, nunca um erro. O externo vê "Cliente · Projeto" da tarefa dele e nada de projeto alheio.
- **Trecho:** `cortarTrecho` (140 caracteres, em palavra, com reticências, por pontos de código) só para administração e interno, só em aviso `NOVO_COMENTARIO`.
- **Botão:** o rótulo é calculado na hora (`rotuloDoBotaoDoAviso`): "Ver comprovantes" enquanto o pedido está pendente e tem arquivos; depois de decidido volta a "Abrir registro". O externo vê "Abrir".
- **Janela:** a lista e o contador do menu (`contarNotificacoesNaoLidas`) usam os últimos 90 dias, para o contador não incluir aviso que a caixa não mostra. Nada é apagado.
- **Fica para a Fase 6:** o botão "Cobrar responsável" dentro do aviso, com o aviso de item atrasado.
- **Testes:** `tests/unit/avisos-contexto.unit.test.ts`, `tests/integration/avisos-contexto.integration.test.ts` (alvo gravado, RLS por perfil, trecho, "Ver comprovantes", janela) e `tests/browser/avisos-contexto.spec.ts`.
