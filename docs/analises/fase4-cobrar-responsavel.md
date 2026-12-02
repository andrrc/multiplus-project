# Análise: "Cobrar responsável" (Fase 4)

- **Data:** 2026-12-02
- **Pedido original:** item "Cobrar responsável" do [planejamento](planejamento-diferencas-prototipos.md) (Fase 4, classe C: "cria aviso manual para outra pessoa: limite de uso, quem pode cobrar quem, registro"), mais a resposta da Talita de 2026-11-23 sobre a aba "Da equipe" ("Cobrar" no externo atrasado).
- **Status:** **aprovada em 2026-12-02**, com as seis decisões da seção 7 respondidas (1 = c, 2 = a, 3 = a, 4 = a, 5 = a, 6 = a). Entrega 4b-1 feita em 2026-12-02; falta a 4b-2 (botão dentro dos avisos, junto com o "avisos com contexto").
- **Depende de:** o [histórico automático](fase4-historico-automatico.md) (4a-1 e 4a-2, já publicado), que reservou o evento `COBRANCA` e a migration que amplia a `CHECK`.

## 1. O que os protótipos mostram

| Onde | O que acontece |
|---|---|
| Administração, `05-tarefa` | Na subtarefa aberta ("Em andamento"), o botão **Cobrar responsável**. Ao clicar vira "Aviso enviado" e entra no histórico: "Talita enviou cobrança a Carlos Souza: <subtarefa>". |
| Interno, `05-tarefa` | Mesmo botão, mesmo registro ("André Vieira enviou cobrança a..."). A especificação diz que o interno "pode cobrar responsáveis". |
| Interno, `02-minhas-tarefas` (aba Da equipe) | Botão **Cobrar** só em item de **colaborador externo atrasado**. Vira "Cobrado". Item de prestador sem conta não tem o botão. |
| Interno, `01-painel` | "Aguardando outras pessoas" com **Cobrar** quando o responsável tem acesso. O painel do interno ainda não existe no sistema (Fase 5), então fica fora desta análise. |
| Administração e interno, avisos (`10-avisos`, `08-avisos`) | Em aviso de prazo atrasado, o botão **Cobrar responsável**; ao clicar vira "Cobrança enviada" e o aviso é marcado como lido. |
| Externo, `02-avisos` | Há um tratador de clique copiado da tela de avisos, mas nenhum aviso com o botão. O externo **não** cobra. |

Os protótipos não têm campo de texto na cobrança: é um clique, com texto fixo.

## 2. O que já existe no sistema

| Peça | Situação |
|---|---|
| Avisos | `Notificacao` guarda destinatário, evento, título, mensagem, `url` e `entidadeId`. `dispararEventoNotificacao` entrega no sistema e por e-mail conforme a preferência de cada perfil por evento, com chave de deduplicação. Novo evento precisa de valor no enum, linhas de preferência por perfil, rótulo no e-mail e na caixa de avisos (o `TAREFA_CANCELADA` da 3b é o modelo). |
| Quem responde pelo item | A função `responsaveis_da_equipe` já devolve, só para a administração e o interno **atribuído ao projeto**, quem tem conta e responde pela tarefa ou subtarefa (nome, se é externo, vínculo com pessoa envolvida). A "Da equipe" já a usa. Pessoa envolvida sem conta não aparece com `usuario_id`. |
| Histórico | `historico_itens` só aceita inserção por função do banco (`SECURITY DEFINER`). O `CHECK` de eventos precisa ganhar `COBRANCA`. A linha do tempo (4a-2) já lê qualquer evento da tabela; falta só o rótulo. |
| Conversa do item | O externo e a equipe já trocam mensagens (4c, `MENSAGEM_ITEM`). Cobrança **não** é mensagem: é um pedido fixo, sem texto livre, que não abre conversa. |
| Atraso | A tela já calcula "atrasada" pelo prazo e pelo status aberto (`situacao-prazo`). |

## 3. Proposta

### 3.1 Quem pode cobrar quem

| Quem cobra | Cobra | Não cobra |
|---|---|---|
| **Administração** | Qualquer responsável **com conta ativa**, em qualquer item aberto. | A si mesma. |
| **Interno** | Qualquer responsável com conta ativa (externo, outro interno ou administração) de item **de projeto a que está atribuído**. *(Decisão 1 = c.)* | A si mesmo. |
| **Externo e cliente** | Ninguém. | Tudo. |

Responsável sem conta (pessoa envolvida do cliente) não recebe cobrança: a tela não mostra o botão e explica "sem acesso ao sistema". Só item **aberto** pode ser cobrado: ativo, projeto e cliente ativos, não concluído, não cancelado e **fora de conferência** (se está "aguardando confirmação", quem tem de agir é a equipe, não o responsável).

### 3.2 O que a cobrança faz

Uma ação só, no banco, dentro de uma função `SECURITY DEFINER` (o mesmo padrão do interno da 3b), para que a regra não dependa da tela:

1. confere o perfil e, para o interno, a atribuição ao projeto;
2. confere que o item está aberto e que o destinatário é responsável com conta ativa (reaproveitando `responsaveis_da_equipe`);
3. aplica o **limite** (3.3);
4. grava o evento **`COBRANCA`** em `historico_itens` (autor, item e o nome do destinatário em "depois");
5. devolve os destinatários para a aplicação enviar o aviso.

O aviso é enviado pela aplicação logo depois, pelo caminho que já existe (`dispararEventoNotificacao`), com o evento novo `COBRANCA`:

- **Título:** "Cobrança: <nome do item>".
- **Mensagem:** "<nome de quem cobra> pede uma atualização. Prazo: <dd/mm/aaaa>." (com "atrasado há N dias" quando for o caso).
- **Link:** o item, na rota certa para o perfil do destinatário (externo e interno vão para `/minhas-tarefas/<id>`).
- Sem texto livre e sem nome de cliente ou de projeto: o externo só recebe o que já vê no próprio item.

Se o envio do aviso falhar, a cobrança continua registrada no histórico e a tela mostra "Cobrança registrada; o aviso não pôde ser enviado". Nada é desfeito.

### 3.3 Limite de uso

**Uma cobrança por item a cada 24 horas**, contada pelo histórico (a própria `COBRANCA`), não por memória da tela. A segunda tentativa recebe "Este item já foi cobrado hoje às HH:mm por <nome>". Vale para todos, administração inclusive, porque o objetivo é impedir que a mesma pessoa receba várias cobranças seguidas, mesmo vindas de pessoas diferentes.

### 3.4 Telas

- **Tarefa e subtarefa** (administração em `/tarefas/[id]`, interno em `/minhas-tarefas/[id]`): botão **Cobrar responsável** na subtarefa aberta e na própria tarefa, como no protótipo. Sem diálogo, com o estado "Cobrança enviada" depois do clique. Se houver mais de um responsável com conta, a cobrança vai a todos e o histórico registra um evento por destinatário.
- **Aba "Da equipe"** do interno: botão **Cobrar** no item **atrasado** cujo responsável tem conta, como no protótipo.
- **Linha do tempo** (projeto e tarefa): evento "Cobrança" com "Talita cobrou Carlos Souza".
- **Avisos**: o botão **Cobrar responsável** dentro do aviso de prazo atrasado **não entra aqui**. Ele precisa do contexto do aviso (qual item, qual responsável), que é outro item da Fase 4 ("avisos com contexto e ações diretas"). Entra junto com ele.

## 4. Quem vê o quê

| Dado | Quem vê |
|---|---|
| Evento `COBRANCA` no histórico | Administração e interno atribuído ao projeto, como o resto do histórico. O externo não lê o histórico. |
| Aviso de cobrança | Só o destinatário (administração, interno ou externo). O cliente nunca recebe. |
| Botão "Cobrar" | Administração e interno atribuído. A função do banco recusa os demais mesmo que alguém chame a ação à mão. |

Valor contratado e dados de outros clientes não entram em nenhum ponto.

## 5. Riscos e decisões de implementação

- **Spam e assédio:** o limite de 24 horas por item e a falta de texto livre reduzem o risco. A cobrança fica no histórico com o autor, então é auditável.
- **Perfil do destinatário:** o externo pode ter só o e-mail habilitado ou só o aviso no sistema; a preferência por perfil e evento decide, como nos outros avisos. O padrão da migration deixa os dois canais ligados para os perfis que podem receber (administração, interno e externo) e desligados para o cliente.
- **Migration e enum:** `ALTER TYPE "EventoNotificacao" ADD VALUE` mais as linhas de preferência, seguindo o padrão da migration `20261202160000`; a `CHECK` de `historico_itens` é recriada a partir da `20261202180000` (que é a mais recente que a define), acrescentando `COBRANCA`. A migration nova precisa de timestamp posterior a `20261202180000`.
- **Interno cobrando a administração:** decidido que pode (decisão 1 = c). O limite de 24 horas por item, o texto fixo e o registro com o autor no histórico são o contrapeso.
- **Sem retroativo e sem exclusão:** cobrança nunca é apagada; o evento segue a regra de imutabilidade do histórico.

## 6. Testes

- **Unitário:** elegibilidade do item (aberto, ativo, fora de conferência), texto do aviso (com e sem atraso), cálculo do limite de 24 horas.
- **Integração (perfil permitido e negado):** administração cobra; interno atribuído cobra; interno de outro projeto, externo e cliente são recusados na função do banco; cobrança a pessoa sem conta, a si mesmo, a item concluído, cancelado, desativado ou em conferência é recusada; a segunda cobrança em 24 horas é recusada e a de outro item passa; o evento `COBRANCA` aparece no histórico com o autor; o aviso chega só ao destinatário e nunca ao cliente; a aplicação não consegue inserir `COBRANCA` direto na tabela.
- **Navegador:** a administração cobra pela tela da tarefa no celular (375 px) e vê o evento na linha do tempo; o externo vê o aviso e abre o item; o interno vê o botão só no item atrasado da aba "Da equipe".

## 7. Decisões

**Respondidas em 2026-12-02:** 1 = c (qualquer responsável com conta), 2 = a (uma cobrança por item a cada 24 horas), 3 = a (texto fixo), 4 = a (sistema e e-mail ligados), 5 = a (botão da aba "Da equipe" só no item atrasado), 6 = a (botão nos avisos fica para a 4b-2). As opções abaixo ficam como foram propostas.

1. **Quem o interno pode cobrar.** Recomendo **externo e outro interno**, nunca a administração. Alternativa: só externo (o protótipo da aba "Da equipe" só mostra o botão em externo) ou qualquer responsável com conta (a especificação diz apenas "cobrar responsáveis").
2. **Limite.** Recomendo **uma cobrança por item a cada 24 horas**, para todos. Alternativas: por destinatário em vez de por item, ou sem limite, só com o registro.
3. **Texto fixo, sem campo livre.** Recomendo manter como no protótipo. Alternativa: um campo opcional de até 300 caracteres, que exigiria cuidado com o que chega ao externo (o aviso do `MENSAGEM_ITEM` nunca leva texto).
4. **Canais do aviso.** Recomendo **sistema e e-mail ligados** para quem pode receber, editáveis depois na tela de preferências. Alternativa: só no sistema, porque o externo pode não abrir o sistema com frequência (o e-mail é o canal que mais chega a ele).
5. **O botão na aba "Da equipe".** Recomendo **só no item atrasado**, como no protótipo. Alternativa: em qualquer item aberto, como na tela da tarefa.
6. **O botão dentro dos avisos fica para o "avisos com contexto".** Recomendo essa ordem. Alternativa: fazer o aviso com contexto primeiro e a cobrança depois, num só pacote.

## 8. Entregas propostas

- **4b-1 (esta análise):** migration (enum, preferências, `CHECK`, função de cobrança), ação no servidor, botão na tarefa e na subtarefa (administração e interno), botão na aba "Da equipe", evento na linha do tempo, aviso e e-mail, testes e documentação.
- **4b-2:** botão "Cobrar responsável" dentro do aviso, junto com o contexto de cada aviso (outra análise).

## 9. Arquivos prováveis

`prisma/schema.prisma` (enum), uma migration nova, `src/lib/cobranca.ts` (regras puras e leitura), `src/lib/notificacoes.ts`, `src/lib/email-templates.ts`, `src/lib/notificacoes-toasts.ts`, `src/app/(painel)/notificacoes/lista-avisos.tsx`, `src/lib/linha-do-tempo.ts`, a ação em `src/app/(painel)/tarefas/actions.ts` (ou equivalente), as páginas `tarefas/[id]`, `minhas-tarefas/[id]` e a aba "Da equipe", mais os testes em `tests/unit/`, `tests/integration/` e `tests/browser/`.

## 10. Perguntas para a Talita

Nenhuma bloqueia a 4b-1. Uma ajuda a fechar o texto do aviso: **o externo deve ver o nome de quem cobrou** ("Talita pede uma atualização") ou uma mensagem neutra ("A Múltiplus pede uma atualização")? A proposta usa o nome, como o histórico do protótipo. **Resposta da Talita em 2026-12-02: com o nome** (opção A), como já implementado.
