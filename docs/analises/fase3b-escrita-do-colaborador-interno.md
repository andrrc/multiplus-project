# Análise: escrita do colaborador interno em tarefas e subtarefas (Fase 3b)

- **Data:** 2026-12-01
- **Pedido original:** item D da [análise da Fase 3](fase3-permissoes-colaborador-interno.md): o "Novo" do colaborador interno e a escrita dele em tarefas, como descreve a seção 3.2 da especificação.
- **Status:** **aprovada em 2026-12-02**, com as cinco decisões da seção 8 como estão. Entregas 3b-1 (banco e criar), 3b-2 (editar e trocar status) e 3b-3 (cancelar com motivo) feitas em 2026-12-02; a análise está concluída. A Talita respondeu em 2026-12-01 que segue as recomendações feitas a ela (seção 1).
- **Referências:** `telas-novas/colaborador-interno/00-especificacao-colaborador-interno.md` (seções 3.2, 3.3 e 4), [planejamento](planejamento-diferencas-prototipos.md) (Fase 3b) e [pedidos de prazo e impedimento](comprovantes-etapa3-pedido-prazo-impedimento.md) (decisão delegada ao interno).

## 1. O que a Talita decidiu (2026-12-01)

Ela mandou seguir as recomendações. Valem, portanto:

| # | Decisão |
|---|---|
| 1 | O interno cria tarefa e subtarefa em **qualquer projeto atribuído a ele**, sem a liberação por tarefa (`colaboradorPodeCriarSubtarefas`). O "Novo" dele tem só **Nova tarefa** e **Nova subtarefa**. O responsável escolhido precisa ser alguém do projeto. |
| 2 | Edita **nome, descrição, responsável e prazo** de itens **abertos** dos projetos dele. Concluído e cancelado ficam travados. O histórico registra quem mudou e o valor antigo e o novo. |
| 3 | **Duplica** tarefa, em qualquer tarefa dos projetos dele. |
| 4 | Troca o status **entre os sete intermediários** (A iniciar, Em andamento, Aguardando documento do cliente, Visita/reunião agendada, Protocolado, Sob análise do órgão ambiental, Com exigência a cumprir), inclusive em tarefa de externo. Concluído e Cancelado ficam de fora. |
| 5 | **Cancela** tarefa e subtarefa de qualquer responsável, com **motivo obrigatório**, aviso à administração e motivo no histórico. Cancelar a tarefa **cancela as subtarefas abertas**, com o mesmo motivo. Tarefa com comprovante esperando conferência não é cancelada antes da decisão. |
| 6 | Continuam só com a administração: concluir direto, desativar, editar ou desativar projeto, criar ou editar cliente. |

Os itens de texto (WhatsApp, contato geral, frase da diretoria, privacidade e impedimento) estão na seção 9. Não mudam permissão.

## 2. O que existe hoje

- **A escrita é só da administração.** `tarefas_insert` é só `ADMIN`. `tarefas_update` é `ADMIN` ou a **decisão delegada** (`decisao_delegada_tarefa`), que o interno só ganha dentro da conferência de um pedido, pela variável de sessão `app.decisao_solicitacao`. `subtarefas_insert` deixa o interno criar só na tarefa em que é responsável e com a liberação marcada.
- **As funções de `src/lib/projetos-tarefas.ts` recusam o interno** (`criarTarefa`, `atualizarTarefa`, `atualizarStatusTarefa` e `atualizarSubtarefa` chamam `exigirAdministrador`). `criarSubtarefa` já tem um ramo para colaborador, preso à liberação e ao responsável.
- **O trigger `tarefas_enforce_rn007`** hoje só deixa quem não é `ADMIN` mudar o status para Concluído, com todo o resto igual. `subtarefas_enforce_rn004` faz o mesmo para a subtarefa.
- **A tabela `atribuicoes` só é escrita pela administração** (`atribuicoes_write`). Trocar o responsável de uma tarefa mexe nela (e em notificações de atribuição).
- **Não existe cancelamento com motivo.** `CANCELADO` é só um status. Não há campo de motivo, tabela de histórico de tarefa nem evento de notificação de cancelamento (`EventoNotificacao` não tem `TAREFA_CANCELADA`). Existe só `criadoPorId` e `criadoPorNome`, preenchidos por trigger.
- **O trigger `tarefas_cancelam_pedido_prazo`** já cancela os pedidos de prazo pendentes quando o status ou o `ativo` do item muda. Serve para o cancelamento.
- **"Duplicar" existe só para projeto** (`src/lib/duplicar-projeto.ts`).
- **O "Novo" da barra superior** (`botao-novo.tsx`) é só da administração.

## 3. Permissões propostas

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Criar tarefa | Sim | **Sim, nos projetos atribuídos, tarefa simples (seção 8, item 2)** | Não | Não |
| Criar subtarefa | Sim | **Sim, em qualquer tarefa dos projetos atribuídos** | Só na tarefa dele, com a liberação (como hoje) | Não |
| Editar nome, descrição, responsável, prazo (item aberto) | Sim | **Sim, nos projetos atribuídos** | Não | Não |
| Editar recorrência, comprovante exigido, liberação de subtarefa, `ativo` | Sim | **Nunca** | Não | Não |
| Trocar para os 7 status intermediários | Sim | **Sim** | Não | Não |
| Concluir direto | Sim | Não (envia para confirmação, como hoje) | Não | Não |
| Cancelar com motivo | Sim | **Sim, só pela função do banco** | Não | Não |
| Duplicar tarefa | Não existe | **Sim** | Não | Não |
| Ver o histórico do item | Sim | **Sim, dos projetos atribuídos** | Não | Não |

Toda checagem fica no servidor e no banco. Esconder o botão nunca é a barreira.

## 4. Dados

Uma migration nova (timestamp posterior à última da `origin/staging`), sem editar nenhuma publicada.

1. **Tabela `historico_itens`**, só de inserção. Campos: `id`, `tarefaId` ou `subtarefaId` (um só), `evento` (`CRIADO`, `EDITADO`, `STATUS`, `PRAZO`, `RESPONSAVEL`, `CANCELADO`, `DUPLICADO`), `autorId`, `autorNome`, `antes` e `depois` (texto), `motivo` e `criadoEm`. RLS: leitura para `ADMIN` e para o interno atribuído ao projeto; sem `UPDATE` nem `DELETE`, como o histórico de pedidos. A escrita é pelas funções abaixo, nunca direta.
2. **RLS de escrita para o interno.** `tarefas_insert`, `tarefas_update`, `subtarefas_insert` e `subtarefas_update` ganham a condição "`ADMIN_INTERNO` com atribuição ao projeto e cliente ativo", usando a mesma função de atribuição que a leitura já usa. A RLS libera a **linha**, não a coluna, então a restrição por coluna é um trigger (item 3).
3. **Trigger de colunas para o interno** (no mesmo padrão do `tarefas_enforce_rn007`): quem é `ADMIN_INTERNO` só pode mudar `nome`, `descricao`, `prazo`, `responsavelId`, `responsavelUsuarioId` e `status` entre os sete intermediários, e só em item aberto. Nunca muda `projetoId`, recorrência (`periodicidade`, `diaSemana`, `serieId`, `prazoOriginal`, `serieEncerradaEm`, `diasAntecedencia`), `colaboradorPodeCriarSubtarefas`, comprovante (`comprovante*`), `ativo`, `desativado*` nem `criado*`. Concluído e Cancelado só pelas vias próprias. O trigger vale também contra SQL direto, não só contra a tela.
4. **Função `cancelar_item_pelo_interno(tipo, id, motivo)`** (`SECURITY DEFINER`, `SET search_path = public`, `REVOKE` de `PUBLIC`, `GRANT` à role da aplicação). Confere o perfil, a atribuição ao projeto, que o item está aberto, que não há pedido de conclusão pendente e o motivo (obrigatório, com tamanho mínimo e máximo). Cancela o item e, na tarefa, as subtarefas abertas, e grava o histórico, tudo na mesma transação. É o único caminho do interno para `CANCELADO`.
5. **Função de atribuição do responsável** (`SECURITY DEFINER`): grava a atribuição `TAREFA` ou `SUBTAREFA` do responsável escolhido, só se ele estiver no conjunto que `validarResponsavel` já aceita para o projeto. **Não se abre `atribuicoes_write` ao interno**, porque a mesma tabela guarda a atribuição `PROJETO` e ele poderia dar acesso a si mesmo.
6. **Novo valor `TAREFA_CANCELADA` em `EventoNotificacao`**, com a configuração padrão do evento. Destinatários: administradores ativos e o responsável do item. O `ALTER TYPE ... ADD VALUE` não pode ser usado na mesma transação em que é criado, então a migration não grava linha com o valor novo.
7. **Sem exclusão definitiva** (RF-039): tudo filtra `ativo`.

## 5. Impacto em telas e funções

- **Funções de `src/lib/projetos-tarefas.ts`:** `criarTarefa`, `atualizarTarefa`, `atualizarStatusTarefa` e `atualizarSubtarefa` deixam de exigir só `ADMIN`. Cada uma ganha um ramo do interno que escolhe os campos permitidos (nunca repassa o formulário inteiro) e grava o histórico. A administração continua com o comportamento de hoje, e os testes dela precisam seguir verdes sem alteração.
- **Rotas do interno** sob `/minhas-tarefas` e `/meus-projetos` (nunca reutilizando `/tarefas/*`, que é da administração), com entrada no `src/lib/navegacao.ts`.
- **"Novo" do interno:** `botao-novo.tsx` passa a servir também o interno, com **Nova tarefa** e **Nova subtarefa**. Nada de "Novo projeto", "Novo cliente" ou "Novo usuário".
- **Detalhe do item** (`/minhas-tarefas/[id]`): editar, trocar status, duplicar, cancelar com motivo e cartão "Histórico". A administração ganha o mesmo cartão em `/tarefas/[id]`.
- **Textos:** `colaboradorPodeCriarSubtarefas` deixa de ser exigido do interno e continua valendo para o externo; o rótulo do formulário da administração precisa dizer isso.

## 6. Riscos

- **A RLS libera linha, não coluna.** Sem o trigger do item 3, o interno poderia desativar tarefa ou mexer em recorrência e comprovante por chamada direta. O trigger é obrigatório e leva teste próprio.
- **Escalada pela atribuição.** Por isso a função do item 5, e não a abertura de `atribuicoes_write`.
- **Prazo.** O interno passa a mudar prazo sem pedido nem decisão da administração. O histórico com valor antigo e novo é a contrapartida, e a mudança já pausa ou cancela pedidos de prazo pendentes pelo trigger existente.
- **Cancelamento em cascata** esconde trabalho em andamento do externo. Por isso o responsável é avisado, e a tarefa com conferência pendente fica bloqueada.
- **Migration de enum.** `ALTER TYPE ... ADD VALUE` fora de transação de uso, e o `ops/deploy.sh` precisa aplicá-la sem erro (conferir no CI).

## 7. Testes

- **Integração (RLS e trigger), perfil permitido e negado:** interno atribuído cria, edita e troca status; interno **sem** atribuição ao projeto, externo e cliente recebem erro em tudo; interno não cria tarefa recorrente nem com comprovante, não muda `ativo`, `projetoId`, recorrência nem comprovante (por SQL direto também); não vai direto a Concluído nem a Cancelado; não escreve em `atribuicoes`; não lê o histórico de outro projeto; o histórico não aceita `UPDATE` nem `DELETE`.
- **Cancelamento:** exige motivo; cancela as subtarefas abertas; bloqueia com pedido de conclusão pendente; avisa administração e responsável; cancela pedido de prazo pendente.
- **Unitário:** validação do motivo, dos campos editáveis e dos sete status.
- **Jornada (375 px e desktop, sem rolagem lateral):** criar, editar, duplicar, trocar status e cancelar.
- **Regressão:** a suíte da administração e dos comprovantes segue verde, sem afrouxar asserção.

## 8. Decisões que preciso de você

Estas **não** foram respondidas pela Talita. Cada uma tem uma recomendação, e todas valem como padrão se você aprovar a análise como está.

1. **Aprovar o desenho** das seções 3 e 4 (RLS por linha, trigger por coluna, funções de cancelar e de atribuir, histórico imutável).
2. **Tarefa criada pelo interno é simples:** sem recorrência e sem exigência de comprovante. A administração ajusta depois, se precisar. (Mesma regra que já vale para a subtarefa criada por colaborador.)
3. **Prazo de tarefa recorrente:** o interno **não** edita o prazo de uma ocorrência de série. Só a administração (ou o pedido de prazo, que já existe). Evita mexer na cadeia da recorrência.
4. **Quem é avisado no cancelamento:** administradores **e** o responsável do item (se não for o próprio autor). A Talita pediu aviso à administração; o aviso ao responsável é acréscimo meu.
5. **O que a duplicação copia:** nome, descrição, exigência de comprovante e instruções, e as subtarefas não canceladas, tudo "A iniciar" ou "Em andamento", **sem datas e sem envios de comprovante**, como na duplicação de projeto. A tela pede o novo prazo, porque tarefa não existe sem prazo.

## 9. Itens de texto da Talita (sem mudança de permissão)

| Item | Decisão | O que fazer |
|---|---|---|
| WhatsApp do coordenador | Usar o telefone cadastrado | Já é o comportamento. Acrescentar no "Meu perfil" do interno um aviso de que o número aparece para os externos dos projetos dele. |
| Contato geral | A Talita informa nome, telefone e e-mail do canal da empresa | **Espera os dados dela.** Preenchem-se em Configurações > Instruções do externo, sem código. |
| Frase "diretoria" | Continua retirada do texto | Nada a fazer. Se ela confirmar que é verdade, escrevo de forma neutra. |
| Aviso de privacidade | Revisão jurídica antes da produção | Registrar em `docs/pendencias-antes-producao.md`, incluindo a definição do prazo de retenção das fotos de comprovante (hoje ficam sem limpeza). |
| Impedimento aceito | Continua manual | Nada a fazer. Automatizar exige análise própria. |

## 10. Entregas propostas

1. **3b-1: banco e criar.** Migration (histórico, RLS, trigger de colunas, funções), "Novo" do interno, criar tarefa e subtarefa, duplicar.
2. **3b-2: editar.** Nome, descrição, responsável e prazo, os sete status e o cartão "Histórico".
3. **3b-3: cancelar.** Função, motivo, cascata nas subtarefas, evento `TAREFA_CANCELADA` e avisos.
4. **Textos e docs:** aviso no "Meu perfil", pendências de produção, `docs/funcionalidades/tarefas.md`, planejamento e decisões.

Cada entrega termina com `typecheck`, `lint` e a suíte completa, e só vai a `staging` com o seu pedido.

## 11. Adendo da implementação da 3b-1 (02/12/2026)

Desvios do que a análise descreve, todos no sentido de menor privilégio:

- **Duplicar é função do banco**, `duplicar_tarefa_pelo_interno`, e não uma política de inserção: a cópia precisa levar o comprovante exigido que a administração configurou, e a criação direta do interno não pode definir comprovante. A função confere o perfil, a atribuição ao projeto e o responsável, e grava o histórico `DUPLICADO`.
- **A migration da 3b-1 abre só a criação.** A política de atualização, o gatilho de colunas, a função de cancelamento e o evento `TAREFA_CANCELADA` vêm nas migrations da 3b-2 e da 3b-3 (migration publicada é imutável, então cada entrega tem a sua).
- **Quem pode ser responsável** ganhou uma regra única no banco, `responsavel_valido_no_projeto`, usada na RLS e na aplicação: colega interno atribuído ao projeto, externo que já tem atribuição em tarefa ou subtarefa do projeto, ou pessoa envolvida do cliente. Um externo novo no projeto só a administração coloca. O interno recebe a lista por `listar_responsaveis_do_projeto` (só id, nome e se é externo).
- **Atribuição do responsável:** `sincronizar_atribuicoes_da_tarefa` deriva o acesso do que a tarefa já guarda, sem receber id do chamador; `atribuicoes_write` continua fechada ao interno.
- **Histórico:** além de `UPDATE`, a chave do autor (`SET NULL`) também esbarra no gatilho de imutabilidade. A aplicação não apaga usuário (RF-039), então só a limpeza de testes precisa apagar as tarefas antes dos usuários.
- A subtarefa criada pelo interno não define comprovante exigido (igual à criada por colaborador), e sem responsável escolhido o responsável é ele mesmo (formulário antigo).

## 12. Adendo da implementação da 3b-2 (02/12/2026)

- **Nenhuma política de UPDATE foi aberta ao interno**, e por isso não há gatilho de colunas: editar nome, descrição, prazo e responsável, trocar o status e editar subtarefa são funções do banco (`editar_tarefa_pelo_interno`, `alterar_status_da_tarefa_pelo_interno`, `editar_subtarefa_pelo_interno`). Os gatilhos RN-007 e RN-004, que barram qualquer atualização do interno, ganharam uma passagem só para essas funções. É mais restrito que o desenho aprovado, e o risco da seção 6 ("a RLS libera linha, não coluna") deixa de existir para a edição.
- **Responsável mantido:** quem já é o responsável pode continuar sendo, mesmo que a administração o tenha escolhido fora da lista do interno. A validação de "alguém do projeto" só vale quando ele muda.
- **Pedido de conclusão pendente** trava a mudança de prazo e de status do item até a decisão (acréscimo meu, para não mexer no prazo que está parado em conferência).
- **Prazo de série:** vale a decisão 3 da seção 8, estendida aos itens da tarefa recorrente.
- **Histórico:** `inserir_historico_item` passou a gravar a hora do relógio e um id que começa por ela. O cartão aparece na tarefa do interno e na da administração e registra só o que o interno faz; as edições da administração não entram.
- O texto das regras do banco chega limpo à tela (a aplicação extrai a mensagem da exceção).

## 13. Adendo da implementação da 3b-3 (02/12/2026)

- **O cancelamento é a função `cancelar_item_pelo_interno`**, a única via do interno até "Cancelado", sem política de UPDATE e com a mesma passagem dos gatilhos da 3b-2. Faz tudo na mesma transação: cancela a tarefa e as subtarefas em andamento (com o mesmo motivo), grava o histórico de cada item e devolve as contas a avisar.
- **Tarefa recorrente e os itens dela: só a administração cancela.** Acréscimo meu: a especificação não diz o que cancelar uma ocorrência faz com a série, então o interno fica de fora até a Talita decidir (mesma linha da decisão 3 da seção 8).
- **Pedido de conclusão aguardando decisão** trava o cancelamento (do item e, na tarefa, de subtarefa dela), como a análise previa.
- **O motivo vai no aviso** (até 300 caracteres), além do histórico: o externo responsável não lê o histórico e precisa saber por que o item foi cancelado.
- **Evento `TAREFA_CANCELADA`** com e-mail e aviso no sistema ligados para todos os perfis; a aplicação só entrega à administração e a quem respondia pelos itens (nunca ao autor nem ao cliente). O valor do enum entra em transação própria na migration.
