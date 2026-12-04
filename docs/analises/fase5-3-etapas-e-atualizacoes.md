# Análise da etapa 5.3 — Trilha de etapas e atualizações para o cliente

- **Data** — 04/12/2026.
- **Status** — André aprovou as recomendações 1a a 6a em 04/12/2026. Implementada em 04/12/2026 (seção 8).
- **Referências** — Especificação do cliente, seções 3.1 a 3.3, 3.5, 5.1 (itens 4 a 6) e 5.2 (`telas-novas/cliente/00-especificacao-cliente.md`). Protótipos `cliente/01-painel.html` e `cliente/02-projetos.html`. Respostas da Talita de 23/11/2026 (pergunta 8 do planejamento) e de 02/12/2026 (resposta 9).

## 1. Escopo

O cliente passa a acompanhar **em que etapa está cada projeto, com quem ela está e o que a Múltiplus fez**:

- **Trilha de etapas** em cada projeto do Painel e no detalhe: as tarefas do projeto, na ordem, com a etapa atual destacada e o selo de com quem ela está (sua empresa, Múltiplus ou órgão ambiental).
- **Tabela de etapas** no detalhe ("Ver etapas e atualizações"), com a situação e a data de cada uma.
- **Atualizações** do projeto, da mais recente para a mais antiga, e a última delas no cartão do Painel.
- **Projeto com mais de 6 tarefas** (gestão continuada): no lugar da trilha, "X de Y entregas concluídas" com barra e o item em andamento.

**Fora desta etapa (seção 7, decisão 1).** Os demais blocos do Painel do protótipo, que ainda não têm etapa no planejamento: situação geral ("X de Y obrigações em dia" e pendências por responsável), "Precisa de vocês", "Próximos 90 dias", "Feito nos últimos 30 dias" e "Seus consultores". Também a página separada "Projetos" do menu, os modelos de etapas por tipo de projeto e o relatório (5.4).

## 2. As duas respostas da Talita

- **23/11/2026:** "as etapas são as tarefas do projeto, na ordem; projeto com mais de 6 tarefas mostra 'X de Y entregas concluídas'; o cliente só vê comentários marcados 'Visível ao cliente'". A especificação (3.3, regra 2) põe a opção **"Visível ao cliente"** no formulário de comentário do projeto e da tarefa, só para a administração e o interno.
- **02/12/2026:** o cliente verá como "atualizações do projeto" só **conclusão de tarefa, mudança de status do projeto e novo documento**; nunca cobranças, comentários internos, pedidos de prazo nem valores.

As duas não se contradizem se a segunda descrever os **eventos automáticos** e a primeira os **textos escritos pela Múltiplus**: um comentário marcado "Visível ao cliente" deixa de ser interno. O protótipo `02-projetos` mostra "Atualizações da Múltiplus" com autor, data e texto escrito, o que só o comentário marcado produz. A recomendação (decisão 2a) junta as duas fontes. Fica a pergunta à Talita para confirmar.

## 3. O que existe no sistema

- **Ordem das tarefas.** A tarefa não tem campo de ordem. O detalhe do portal ordena por prazo e nome.
- **Status da tarefa.** A iniciar, Em andamento, Aguardando documento do cliente, Visita/reunião agendada, Protocolado, Sob análise do órgão ambiental, Com exigência a cumprir, Concluída e Cancelada.
- **Responsável.** A tarefa tem a pessoa envolvida (`responsavelId`, o externo da empresa) ou o usuário (`responsavelUsuarioId`). O portal já mostra o nome do responsável pela função `responsavel_nome_portal`.
- **Data de conclusão.** Não há coluna. O resumo mensal (6.2) usa o histórico automático (evento `STATUS` para Concluído, desde 02/12/2026) e, antes disso, a data de aprovação da conclusão (`solicitacoes_conclusao`). Tarefa concluída antes de 02/12 sem pedido de conclusão não tem data.
- **Status do projeto.** O histórico automático registra a mudança desde 02/12/2026.
- **Comentários.** Tabela `comentarios` (texto, link, imagem, menções), sem marcação de visibilidade, sem edição e sem leitura pelo cliente. O histórico (`historico_itens`) também não é lido pelo cliente.
- **Documentos.** Links do Drive por projeto ou por cliente; o cliente já os vê no detalhe.

## 4. Regras propostas

### 4.1 Etapas

- **Etapas** = tarefas ativas e não canceladas do projeto, na ordem da decisão 4.
- **Etapa atual** = a primeira não concluída.
- **Com quem**, pela tabela da especificação:

  | Situação | Selo |
  |---|---|
  | Aguardando documento do cliente, ou responsável é colaborador externo da empresa | Sua empresa |
  | Sob análise do órgão ambiental | Órgão ambiental |
  | Demais status abertos | Múltiplus |

- **Situação na tabela:** Concluída, Com a sua empresa, No órgão, Em andamento (etapa atual com a Múltiplus) e A seguir.
- **Data na tabela:** data de conclusão para a concluída (vazia quando não há registro, decisão 6); prazo ("Prevista para …") para as demais.
- **Mais de 6 etapas:** "X de Y entregas concluídas", barra e o nome da etapa atual com o selo.
- **Projeto "A iniciar" ou sem tarefas** continua sem atraso para o cliente (regra 3.3.1, já atendida pelo semáforo atual); sem tarefas, a trilha diz "Etapas ainda não definidas".

### 4.2 Atualizações

| Fonte | Texto mostrado ao cliente | Desde |
|---|---|---|
| Tarefa concluída | "Etapa concluída: <nome da tarefa>" | histórico (02/12/2026) e aprovações de conclusão |
| Status do projeto mudou | "Projeto <em andamento / concluído / cancelado>" | histórico (02/12/2026) |
| Documento novo no projeto | "Novo documento: <nome>" | criação do link |
| Comentário marcado "Visível ao cliente" | Autor (nome), data e texto | a partir desta etapa |

- Nunca entram: cobranças, pedidos de prazo e impedimento, mensagens com o externo, comentários não marcados, histórico de campos (prazo, responsável, edição), subtarefas e valores.
- Do comentário marcado só saem **texto, data e nome do autor**. Imagem, link e menções ficam internos.
- A última atualização aparece no cartão do Painel; a lista completa, no detalhe.

## 5. Acesso e dados

- **Marcação "Visível ao cliente"** (decisão 3): coluna nova `visivelCliente` em `comentarios`, falsa por padrão. Só a administração e o interno marcam, e só em comentário de **projeto ou tarefa**. O externo não tem a opção: o servidor e um gatilho recusam a marcação vinda dele e em subtarefa.
- **Leitura pelo cliente** por **função SQL `SECURITY DEFINER`** (`etapas_portal(projeto)` e `atualizacoes_portal(projeto)`), que confere que o projeto é ativo e do cliente da sessão e devolve só as colunas da seção 4. **Não** se abre política de leitura de `comentarios` nem de `historico_itens` ao cliente: o RLS é por linha e exporia imagem, menções e o histórico inteiro.
- **Ordem** (decisão 4a): sem dado novo.
- Nenhum dado existente muda; os comentários antigos ficam internos.

## 6. Critérios de aceite e verificação

| Cenário | Esperado |
|---|---|
| Projeto com 4 tarefas, a 2ª aguardando documento | Trilha com 4 passos, 1ª concluída, 2ª atual com "Sua empresa". |
| Etapa atual com responsável externo da empresa | Selo "Sua empresa", com o nome do responsável. |
| Tarefa sob análise do órgão | Selo "Órgão ambiental". |
| Projeto com 8 tarefas | "X de 8 entregas concluídas", barra e etapa atual, sem a trilha. |
| Comentário marcado pela administração e pelo interno do projeto | Aparece ao cliente com autor, data e texto, sem imagem e sem link. |
| Comentário não marcado, de subtarefa, ou marcação tentada pelo externo | Não aparece; a marcação do externo é recusada no servidor e no banco. |
| Cobrança, pedido de prazo, mudança de prazo | Nunca aparece. |
| Cliente B consultando projeto de A pelas funções | Nada é devolvido. |
| Cliente com projeto desativado ou cliente desativado | Nada é devolvido. |
| 375 px e desktop | Trilha e tabela sem rolagem horizontal; a trilha vira lista vertical no celular. |

**Cobertura prevista.** Unitário da regra de etapas (etapa atual, selo, mais de 6, sem tarefas). Integração das funções do portal com cliente próprio e alheio, projeto e cliente desativados, filtro das fontes de atualização e a marcação por perfil permitido e negado. Smoke do comentário marcado até o portal. Jornada de navegador do cliente em 375 px e desktop, e da marcação pela administração.

## 7. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Escopo** | **1a.** 5.3 = trilha, tabela de etapas e atualizações, no Painel e no detalhe atuais. Os outros blocos do Painel (situação geral, "Precisa de vocês", próximos 90 dias, feito em 30 dias, consultores) e a página "Projetos" viram uma **etapa 5.3b**, com análise própria, porque mostram nome e setor de pessoas da empresa e contato dos consultores. | **1b.** Fazer tudo do Painel do protótipo nesta etapa, numa entrega maior. |
| **2. O que é atualização** | **2a.** Os três eventos automáticos da resposta de 02/12 **e** os comentários marcados "Visível ao cliente" da resposta de 23/11. Confirmar com a Talita. | **2b.** Só os eventos automáticos, sem marcação. **2c.** Só os comentários marcados. |
| **3. Marcação** | **3a.** Marcada na criação do comentário, por administração e interno do projeto, em projeto e tarefa. A administração pode **retirar do portal** depois (desmarcar), sem apagar o comentário. | **3b.** Marcação definitiva, sem retirar. |
| **4. Ordem das etapas** | **4a.** Por prazo (sem prazo ao final) e, no empate, pela criação. Sem dado novo. | **4b.** Campo de ordem que a administração arrasta. Fica natural junto dos modelos de etapas (fase futura). |
| **5. "Com exigência a cumprir" e "Protocolado"** | **5a.** Seguem a especificação: selo "Múltiplus". | **5b.** "Protocolado" também como "Órgão ambiental", porque o processo já está no órgão. Pergunta à Talita. |
| **6. Etapa concluída sem data** | **6a.** Mostra "Concluída" sem data (tarefas concluídas antes de 02/12/2026 sem pedido de conclusão). | **6b.** Usa a última atualização da tarefa como data aproximada. Pode mostrar data errada ao cliente. |

**Perguntas à Talita (não bloqueiam a implementação da recomendação):**
1. As "Atualizações da Múltiplus" incluem comentários escritos e marcados "Visível ao cliente", além dos eventos automáticos? (decisão 2)
2. "Protocolado" deve aparecer ao cliente como "No órgão"? (decisão 5)

## 8. Implementação (04/12/2026)

**Banco** (`20261204170000_etapas_atualizacoes_portal`):
- Coluna `comentarios.visivelCliente`, falsa por padrão. Nenhum comentário antigo muda.
- Gatilho `validar_visibilidade_comentario`. Recusa a marcação em subtarefa e por quem não é ADMIN nem ADMIN_INTERNO. Também recusa remarcar depois de publicado (decisão 3a). Roda antes do RLS, por isso a mensagem é a do gatilho.
- `retirar_comentario_do_portal(id)`, `SECURITY DEFINER`, só para a administração. A role da aplicação continua sem `UPDATE` em `comentarios`.
- `etapas_portal(projeto)` e `atualizacoes_portal(projeto, limite)`, `SECURITY DEFINER`. As duas passam por `projeto_do_cliente_da_sessao`: perfil CLIENTE, projeto ativo, cliente ativo e o projeto do cliente do usuário. Para qualquer outro perfil ou projeto, devolvem vazio.
- `data_conclusao_tarefa` é a data mais recente entre o evento `STATUS` → "Concluído" do histórico e a aprovação do pedido de conclusão. As funções auxiliares não são concedidas à role da aplicação.
- O responsável conta como "da empresa" em dois casos: a pessoa envolvida do cliente do projeto, ou o usuário externo ligado a uma pessoa envolvida desse cliente.

**Aplicação:**
- `src/lib/etapas-portal-regras.ts` (regras puras): selo, etapa atual, situação, mais de 6 etapas e o texto de cada atualização.
- `src/lib/portal-cliente.ts`: o Painel recebe `trilha` e `ultimaNoticia`; o detalhe recebe `trilha` e `atualizacoes` (até 50).
- `criarComentario` recebe `visivelCliente` e recusa no servidor a marcação fora da regra (`podeMarcarVisivelAoCliente`). A retirada passa por `retirarComentarioDoPortal`.

**Telas:**
- O formulário de comentário de projeto e de tarefa mostra a caixa **Visível ao cliente** para a administração e o interno.
- A lista mostra o selo "Visível ao cliente". A administração vê o botão **Retirar do portal**.
- O Painel mostra a trilha e a última atualização da Múltiplus em cada projeto. A trilha não captura o clique, para o cartão inteiro continuar levando ao detalhe.
- O detalhe ganhou três blocos: **Etapas** (trilha), **Situação das etapas** (tabela, que vira lista no celular) e **Atualizações da Múltiplus**. O cartão "Tarefas" anterior continua.

**Testes:**
- `etapas-portal-regras.unit.test.ts` (22 casos).
- `etapas-atualizacoes-portal.integration.test.ts` (10 casos): ordem, selo, cliente alheio, administração e interno sem leitura pela função, projeto e cliente desativados, fontes filtradas, marcação recusada para o externo e em subtarefa, retirada só pela administração.
- `etapas-atualizacoes-portal.smoke.test.ts`.
- `tests/browser/etapas-atualizacoes-portal.spec.ts`: marcação pela administração, portal em 375 px e 1280 px sem rolagem lateral, e a retirada.

**Fica como estava (registrado em `docs/pendencias-em-aberto.md`).** O aviso "Novo comentário" continua indo também ao cliente do projeto, mesmo quando o comentário não está marcado. Mudar isso altera a régua de avisos e não fazia parte desta etapa.
