# Subtarefas e etiquetas

- **Última revisão:** 2026-10-29.
- **Requisitos:** RF-008, RF-009, RF-021, RF-025, RF-037, RF-039; RN-001, RN-004.
- **Módulos relacionados:** Tarefas, Projetos, Comentários.

## Visão geral

Uma **subtarefa** é um passo menor dentro de uma tarefa, como "Coletar assinatura do
responsável legal". Cada subtarefa tem título, prazo opcional, status (A iniciar,
Em andamento, Concluída ou Cancelada; veja S0), um responsável e etiquetas coloridas para organização.

A tela **Subtarefas** é o painel de acompanhamento da Administradora e também a tela
inicial dela ao entrar no sistema.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Criar subtarefa | Sim | Em qualquer tarefa aberta dos projetos atribuídos | Não | Não |
| Editar, trocar o responsável, cancelar ou reabrir | Sim | Não | Não | Não |
| Começar (de "A iniciar" para "Em andamento") | Qualquer uma (pelo seletor de situação) | As próprias e as dos projetos atribuídos a ele | Só as próprias | Não |
| Solicitar conclusão | Qualquer uma (confirma diretamente) | Só as próprias | Só as próprias | Não |
| Confirmar ou rejeitar pedido | Sim | Não | Não | Não |
| Ver o painel `/subtarefas` | Sim | Não | Não | Não |
| Exportar a lista de `/subtarefas` em PDF | Sim | Não | Não | Não |
| Gerenciar o catálogo de etiquetas | Sim | Não | Não | Não |

Ter acesso à tarefa ou ao projeto **não** dá direito a concluir a subtarefa de outra
pessoa (RN-004).

---

## Funcionalidades

### S0. Situação "A iniciar" e o botão Começar (Fase 7, 03/12/2026)

**Como funciona.**
- Toda subtarefa nova nasce **A iniciar**: criada pela administração ou pelo colaborador, copiada na duplicação da tarefa ou
  do projeto e na próxima ocorrência da recorrência. As que já existiam antes desta mudança continuaram "Em andamento".
- Ela passa a **Em andamento** quando o responsável (ou o interno do projeto) toca em **Começar**, em `/minhas-tarefas/<id>`,
  ou sozinha, quando o responsável envia o primeiro comprovante ou pede a conclusão. A administração muda para qualquer
  situação pelo seletor.
- "A iniciar" e "Em andamento" contam como **aberta**: entram nas pendências, no atraso (a subtarefa "A iniciar" vencida
  é atrasada), na cobrança e no cancelamento em cascata.

**Detalhes técnicos.**
- `src/lib/situacao-subtarefa.ts` concentra a regra de aberta e os rótulos; não compare com `EM_ANDAMENTO` direto.
- O botão chama `comecar_subtarefa` (via `src/lib/comecar-subtarefa.ts`). O gatilho RN-004 só aceita essa passagem vinda da
  função do banco e só de "A iniciar" para "Em andamento", sem outro campo. Análise:
  [fase7-subtarefa-a-iniciar.md](../analises/fase7-subtarefa-a-iniciar.md).
- Testes: `tests/unit/situacao-subtarefa.unit.test.ts`, `tests/integration/subtarefa-a-iniciar.integration.test.ts` e
  `tests/browser/subtarefa-a-iniciar.spec.ts`.

### S1. Criar e editar subtarefa

**Como funciona.**
- **Onde:** na tela da tarefa, em "Nova subtarefa". Para editar, cada subtarefa ativa tem um
  botão "Editar" na própria linha da lista, sem precisar abrir os detalhes.
- **Status nos detalhes:** a etiqueta "Status ▾" abre um menu suspenso (antes era uma
  fileira de botões), que fecha ao escolher uma opção, ao clicar fora ou ao apertar Esc.
- **Campos:** título, descrição, prazo de conclusão (opcional), status, responsável e
  etiquetas.
- **Responsável:** alguém da "Equipe Múltiplus" ou uma das "Pessoas envolvidas" do
  cliente.
- **Criação pelo interno:** nos projetos atribuídos, ele escolhe o responsável
  entre as opções do projeto. A subtarefa nasce A iniciar.
- **Auditoria:** fica registrado quem criou e quando.

**Detalhes técnicos.**
- **Rotas:** ADMIN usa `/tarefas/[id]/subtarefas/nova`. O interno autorizado usa
  `/minhas-tarefas/[id]/subtarefas/nova`. Edição fica em
  `/tarefas/[id]/subtarefas/[subtarefaId]/editar`.
- **Funções:** `criarSubtarefa` e `atualizarSubtarefa`, em `src/lib/projetos-tarefas.ts`.
- **Responsável:** `validarResponsavelSubtarefa` exige **exatamente um** responsável. Ele
  pode ser uma pessoa ativa do cliente da tarefa ou um usuário ativo da equipe.
- A função `criarSubtarefa` confere o perfil e o alcance no projeto. A política
  `subtarefas_insert` aplica o mesmo escopo para criação. A autorização antiga do
  colaborador externo deixou de valer em 17/12/2026. [Análise aprovada](../analises/externo-permissao-criar-subtarefas.md)
- **Testes:**
  - `projetos-tarefas-a4.integration.test.ts`: "Administrador cria subtarefa…" e
    "recusa responsável de subtarefa ausente ou que não pertence ao cliente";
  - `colaborador-cria-subtarefas.integration.test.ts`: permissão de criação, auditoria,
    responsável/status forjados e negação a colaborador sem acesso.

### S2. Responsável da subtarefa

**Como funciona.**
- **Troca rápida:** a Administradora troca o responsável direto na lista de subtarefas da
  tarefa.
- **Aviso de pendência:** quando há subtarefas sem responsável, a tela da tarefa mostra
  um aviso com um link para a primeira delas.
- **Acesso do responsável:** quem é responsável por uma subtarefa passa a ver a tarefa, o
  projeto e o cliente relacionados, e só isso.

**Detalhes técnicos.**
- **Funções:** `atualizarResponsavelSubtarefa` e `atualizarResponsavelSubtarefaFormAction`.
- **Testes:** `projetos-tarefas-a4.integration.test.ts`, com os casos "ao trocar o
  responsável…" e "responsável por subtarefa vê o cliente e projeto relacionados…".

### S3. Concluir subtarefa (RF-021, RN-004)

**Como funciona.**
- **Pedido:** o responsável solicita a conclusão da própria subtarefa. O status fica
  “Em andamento” até a confirmação (se estava “A iniciar”, o pedido a faz começar, e a devolução a deixa “Em andamento”). O solicitante pode retirar o pedido enquanto estiver
  pendente.
- **Decisão:** ADMIN confirma ou rejeita; o colaborador interno atribuído ao projeto decide o
  pedido de um colaborador externo. A rejeição preserva o status anterior e pode incluir
  comentário (obrigatório quando o pedido traz comprovantes). A confirmação muda para “Concluída” e bloqueia edições do
  colaborador. ADMIN continua podendo editar ou reabrir.
- **O que o colaborador não pode:** editar, reabrir ou cancelar a subtarefa.

**Detalhes técnicos.**
- **Funções:** `solicitarConclusao`, `cancelarSolicitacaoConclusao` e
  `decidirSolicitacaoConclusao` em `src/lib/projetos-tarefas.ts`.
- **Banco:** função SQL valida vínculo/responsável, status ativo e perfil; RLS e trigger
  impedem conclusão ou edição direta pelo colaborador. Há no máximo um pedido pendente por
  item e o histórico é preservado.
- **Fila:** ADMIN revisa todos os pedidos pendentes no topo do painel `/subtarefas`; a seção fica oculta quando não há pedidos. Os
  links das notificações também abrem a fila.
- **Testes:** `aprovacao-conclusao.integration.test.ts` e
  `subtarefas-rn004.integration.test.ts`, incluindo o colaborador interno dono do projeto
  sendo barrado.

### S3b. Comprovante exigido (etapa 1)

A subtarefa pode exigir comprovante, como a tarefa: a administração define a quantidade e o
"o que enviar" na criação e na edição; o responsável envia fotos ou arquivos dentro da própria
subtarefa em `/minhas-tarefas/[id]`, e o envio vira o pedido de conclusão. A conferência
(confirmar ou devolver com motivo) é de ADMIN e do interno do projeto, e aparece na subtarefa,
em `/tarefas/[id]`. O interno atribuído ao projeto passou a enxergar também os pedidos de
subtarefa do projeto (antes só os das subtarefas atribuídas a ele). Detalhes em
[Tarefas](tarefas.md) (T6b) e na [análise](../analises/comprovantes-colaborador-externo.md).

Na etapa 4a, a administração também pode anexar, trocar ou remover uma foto de exemplo JPEG, PNG ou WebP de até 10 MB. A foto aparece ao responsável na tela de envio e é copiada para a subtarefa da próxima ocorrência e para a cópia do projeto. Desmarcar a exigência mantém a foto atual; substituição ou remoção não apaga o objeto anterior. A rota de leitura consulta a subtarefa sob RLS e recusa CLIENTE.

### Pedido de prazo e impedimento

O responsável externo abre a subtarefa no detalhe da tarefa para pedir mais prazo ou informar
um impedimento. Há um pedido pendente por subtarefa. A administração ou o interno atribuído ao
projeto decide no mesmo cartão. Na aprovação da prorrogação, a tela avisa se a data pedida
ultrapassa o prazo da tarefa principal ou a previsão do projeto. A aprovação atualiza apenas
a data da subtarefa. Veja o [fluxo completo em Tarefas](tarefas.md#pedido-de-prazo-e-impedimento-etapa-3-dos-comprovantes).

### S4. Painel de subtarefas (RF-037)

**Como funciona.**
- **Conteúdo:** lista as subtarefas de todos os projetos, ordenadas por prazo.
- **Busca e ordem:** o campo "Buscar por subtarefa, tarefa, cliente ou ID" procura sem diferenciar maiúsculas e acentos, e os cabeçalhos "Subtarefa" e "Prazo" alternam a ordem (16/11/2026). O indicador "Em dia" e as contagens acompanham a busca.
- **Destaques:** linhas brancas, que passam a cinza-papel (`bg-papel`) ao passar o mouse, sem outra cor de fundo,
  nem quando a subtarefa está atrasada. O atraso aparece no
  semáforo ("Atrasado N dias", em vermelho) e na etiqueta de status. O indicador "Em dia"
  mostra o percentual no prazo somente dos registros encontrados pelos filtros. No celular, os cartões são brancos com borda esquerda azul.
- **ID:** a tabela de `/subtarefas` ganha uma coluna **ID** com o caminho completo cliente/projeto/tarefa/subtarefa, mantido em uma linha e com a largura reservada dentro do contêiner rolável; no cartão móvel, o código aparece em uma linha própria, sem competir com o indicador de prazo.
- **Tabela larga:** se todas as colunas não couberem na largura disponível, aparece a orientação “Deslize para ver as demais colunas”, que permanece visível durante a rolagem, em texto cinza com uma seta discreta.
- **Rolagem:** no desktop, a tabela tem altura máxima adaptada à janela, rolagem vertical e cabeçalho fixo; listas curtas ocupam somente a altura necessária.
- **Acessibilidade:** a área da tabela pode receber foco e ser percorrida pelo teclado.
- **Quando atrasa:** o dia do prazo ainda conta como em dia; o atraso começa à meia-noite de
  Brasília, o mesmo horário em que o semáforo muda.
- **Filtros:** por cliente, projeto, tarefa e responsável. O responsável pode ser pessoa envolvida ou integrante da equipe; "Sem responsável" encontra registros sem nenhum dos dois vínculos. A seleção é aplicada automaticamente e permanece na URL. O filtro considera o responsável direto da subtarefa, independentemente do responsável da tarefa pai. Ao trocar outro filtro, o responsável é preservado; uma combinação incompatível mostra lista vazia e pode ser limpa em "Todos os responsáveis". Por padrão, mostra só as pendentes, e
  "Mostrar concluídas e canceladas" inclui o resto. Os títulos dos seletores ficam disponíveis para leitores de tela; visualmente, a opção selecionada identifica cada campo.
- **Link antigo:** a rota antiga `/prazos` redireciona para cá.

**Detalhes técnicos.**
- **Indicador:** componente compartilhado `src/ui/rolagem-horizontal.tsx`, usado pelo painel para medir o excesso de conteúdo e mostrar a orientação sem cobrir a tabela.
- **Filtro por responsável (RF-005/RF-037):** `responsavel=pessoa:<id>`, `usuario:<id>` ou `sem`; validado e aplicado no servidor em `listarPrazos`/`listarSubtarefasPrazos`. Parâmetro inválido mostra aviso e resultado vazio. `listarResponsaveisParaFiltro` exige ADMIN e retorna apenas valor e rótulo, com origem e cliente para distinguir pessoas envolvidas. Opções consideram os demais filtros e o toggle, incluem responsáveis inativos ainda vinculados a registros elegíveis e não expõem dados de contato. A agenda continua sem esse filtro.
- **Testes do filtro:** `filtro-responsavel.integration.test.ts` (origens, homônimos, nulos, composição, inativos, indicador, agenda e perfis negados) e `filtro-responsavel.unit.test.ts` (parâmetros, URL, seleção sem resultado e nome da equipe na tabela/cartão).
- **Rota:** `/subtarefas` (a tela inicial do `ADMIN` passou a ser o Painel em 13/11/2026).
- **Funções:** `listarSubtarefasPrazos` e `indicadorDePrazosSubtarefas`.
- **Regras de prazo:**
  - atraso segue o RN-001, em que o dia do prazo ainda conta como em dia;
  - desativadas saem do percentual (RF-009).
- **Testes:**
  - `projetos-tarefas.unit.test.ts`: RN-001 e RF-009;
  - `identidade-visual-tokens.unit.test.ts`: garante que a cor de atraso exista.
- **Identificador:** `numeroLocal` é atribuído pelo banco em toda criação, inclusive nas subtarefas copiadas para recorrências, e é único dentro da tarefa. O CUID continua como chave técnica. A formatação e alocação estão cobertas por `identificadores-hierarquicos.unit.test.ts` e `identificadores-hierarquicos.integration.test.ts`.

### S4b. Etiquetas na lista e situação do prazo no PDF (18/11/2026)

A lista `/subtarefas` mostra as etiquetas de cada subtarefa abaixo do código, com as cores do catálogo (`EtiquetasSubtarefa`, a mesma peça das telas de subtarefa), como no protótipo `03-listas-projetos-tarefas`. A exportação em PDF passou a aplicar o botão de situação do prazo da tela (veja S10). Sem dado novo: as etiquetas já são guardadas na subtarefa.

### S5. Etiquetas nas subtarefas (RF-025)

**Como funciona.**
- **Uso:** cada subtarefa pode ter várias etiquetas coloridas, escolhidas de um catálogo
  único para todo o sistema.
- **Etiqueta nova:** ao marcar uma subtarefa, dá para criar uma etiqueta ali mesmo,
  escolhendo uma das 12 cores (Azul, Ciano, Verde, Lima, Amarelo, Âmbar, Laranja,
  Vermelho, Rosa, Roxo, Índigo, Cinza).
- **Painel "Adicionar etiqueta":** continua aberto enquanto se escolhem várias etiquetas
  e fecha ao clicar fora dele, ao apertar Esc ou em "Fechar etiquetas".

**Detalhes técnicos.**
- **Função:** `salvarEtiquetasSubtarefa` (`src/lib/etiquetas.ts`).
- **Validação:** nomes de 1 a 40 caracteres, únicos sem diferenciar maiúsculas e
  minúsculas.
- **Armazenamento:** a subtarefa guarda os **nomes** das etiquetas (`String[]`), não uma
  referência ao catálogo.
- **Cores:** as cores válidas estão em `src/lib/etiqueta-colors.ts`. Cores gravadas por
  versões anteriores continuam aceitas.

### S6. Catálogo de etiquetas

**Como funciona.**
- **Tela:** a Administradora cria, renomeia, troca a cor e exclui etiquetas em
  **Etiquetas**. A tela mostra em quantas subtarefas cada uma é usada.
  A confirmação de exclusão aparece abaixo do formulário, mantendo as cores e o botão Salvar acessíveis.
- **Renomear e excluir:** renomear atualiza todas as subtarefas que a usam, e excluir
  remove a etiqueta de todas elas.

**Detalhes técnicos.**
- **Rota:** `/etiquetas`.
- **Funções:** `criarEtiquetaGerenciada`, `atualizarEtiquetaGerenciada` e
  `excluirEtiquetaGerenciada`. Renomear e excluir usam `array_replace` e `array_remove`
  em `subtarefas.etiquetas`, na mesma transação.
- **Testes:**
  - `etiquetas.spec.ts` verifica se o mouse alcança as cores e Salvar durante a confirmação de exclusão.
  - `projetos-tarefas-a4.integration.test.ts`: "Talita renomeia e exclui etiqueta com
    propagação…";
  - `administracao-acesso.unit.test.ts`: "o catálogo de etiquetas é exclusivo do
    Administrador".

### S7. Replicação na recorrência

Descrita em `tarefas.md`, na seção T5. Ao concluir uma tarefa recorrente, as subtarefas
ativas e não canceladas são copiadas para a próxima ocorrência. O prazo da cópia mantém a
distância da subtarefa até a data da série da ocorrência atual, mesmo que a tarefa tenha tido o
prazo prorrogado. As cópias nascem “A iniciar” (Fase 7).

---

### S5. Semáforo de prazo

**Como funciona.** Subtarefas exibem o mesmo indicador global de prazo que projetos e tarefas nas listas e nos detalhes. Nas listas, o indicador de atraso já informa que o prazo passou; não há um segundo rótulo “Atrasada” na mesma coluna. O atraso aparece numa caixa vermelha sólida com texto branco. O vermelho é só para prazo vencido; do dia do prazo até o limite configurado pelo ADMIN em `/notificacoes` (padrão 5 dias), âmbar; a contagem é em dias corridos, incluindo fins de semana. Concluída permanece verde, cancelada fica cinza e sem prazo sem cor.

**Envio em conferência (23/11/2026).** Subtarefa com pedido de conclusão pendente que tem comprovantes não conta atraso: o selo mostra "Enviado em dd/mm" e ela só aparece em "Todos" (fora de Atrasados, Vencem em até N dias e No prazo). A pausa vale só para a subtarefa; a tarefa-mãe continua contando ([análise](../analises/comprovantes-etapa2-prazo.md)).

**Detalhes técnicos.** Reutiliza `IndicadorSemaforoProjeto` e `buscarLimitesSemaforo`. A lista respeita os filtros e o acesso já existentes. Testes unitários e de integração em `indicador-dias-restantes.unit.test.ts` e `semaforo-rf009.integration.test.ts`.

### S9. Horários de criação e comentários em Brasília

**Como funciona.** A identificação de criação e o horário dos comentários usam Brasília nas visões da equipe. O prazo da subtarefa continua na data cadastrada.

**Detalhes técnicos.** As telas de detalhe de tarefa e o componente `Comentarios` usam `formatarDataHoraBrasilia`. Sem alteração de schema, prazo ou acesso. Cobertura da formatação e dos fusos em `datas.unit.test.ts`.

### S10. Exportar o painel em PDF

**Como funciona.** A Administradora pode exportar todas as subtarefas da lista principal, respeitando filtros e a opção de incluir concluídas e canceladas. A fila “Conclusões aguardando confirmação” não é exportada. Desde 18/11/2026 o PDF também leva o botão de situação do prazo da tela (`?situacao=`) e o resumo dos filtros mostra "Situação do prazo". O PDF inclui o identificador sequencial do cliente, o semáforo de prazo com a data exata, os filtros ativos e uma mensagem quando não há resultados.

**Detalhes técnicos.** Link `Exportar PDF` em `/subtarefas`; rota `GET /api/exportacao-pdf/subtarefas`; consulta reaproveita `listarSubtarefasPrazos` e `listarResponsaveisParaFiltro`. PDFKit gera A4 paisagem com cabeçalho repetido, paginação, fontes e cabeçalho institucional iguais ao PDF da Agenda; a rota exige `ADMIN` e responde `private, no-store`. A exportação não contém o ID técnico do cliente nem a fila de pedidos. Análise e prévia aprovada: [exportação PDF de tarefas e subtarefas](../analises/exportacao-pdf-tarefas-subtarefas.md).

### Listagem responsiva: cobertura automatizada

**Como funciona.** Uma jornada automatizada confere a lista em desktop e em 375 px, incluindo a orientação de rolagem e a posição da tabela.

**Detalhes técnicos.** `tests/browser/jornadas.spec.ts` usa dados fictícios no banco `multiplus_test_e2e`, mede a posição antes e depois da rolagem e verifica os cartões e a largura da página no celular.

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L1 | Subtarefas copiadas pela recorrência ficam **sem responsável**, embora a regra de criação exija exatamente um. | Aparecem no aviso "sem responsável" da tarefa. **Confirmar com a Administradora** se é intencional. |
| L2 | A tela de edição oferece "Sem responsável", mas o servidor recusa salvar sem responsável. | A pessoa escolhe a opção e recebe erro. |
| L3 | Existe a ação de desativar subtarefa (`definirAtivoSubtarefaAction`), mas nenhuma tela a usa (RF-039). | Na prática só dá para **cancelar** a subtarefa, não desativá-la. |
| L4 | As etiquetas são gravadas por nome na subtarefa. | Consistência depende da propagação ao renomear e excluir. Uma alteração direta no banco pode deixar nomes órfãos. |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-03 | este commit | Situação “A iniciar”: a subtarefa nova nasce assim e começa pelo botão “Começar”, pelo primeiro comprovante ou pelo pedido de conclusão (Fase 7, [análise](../analises/fase7-subtarefa-a-iniciar.md)) |
| 2026-11-23 | este commit | O prazo da subtarefa para de contar durante a conferência de um envio com comprovante (etapa 2) |
| 2026-11-18 | este commit | Etiquetas na lista de subtarefas e situação do prazo no PDF |
| 2026-11-17 | este commit | Comprovante exigido na subtarefa: envio, conferência e devolução com motivo (etapa 1) |
| 2026-11-24 | este commit | Foto de exemplo no comprovante da subtarefa, copiada na recorrência e na duplicação (etapa 4a) |
| 2026-11-16 | este commit | Busca de texto e ordenação pelos cabeçalhos na lista; o PDF leva a mesma busca e ordem |
| 2026-11-10 | este commit | Iniciar adaptação visual da listagem e da fila de confirmações |
| 2026-11-03 | este commit | Compactar os filtros, mantendo os nomes acessíveis |
| 2026-11-03 | este commit | Exportar a lista filtrada de `/subtarefas` em PDF, sem a fila de pedidos, seguindo a identidade visual aprovada ([análise](../analises/exportacao-pdf-tarefas-subtarefas.md)) |
| 2026-11-02 | este commit | Adicionar rolagem vertical interna e cabeçalho fixo à tabela ([análise](../analises/rolagem-interna-listagens.md)) |
| 2026-10-30 | este commit | Simplificar o aviso de rolagem com texto cinza e seta discreta |
| 2026-10-29 | este commit | Proteger bancos de teste e ampliar verificações de acesso e navegador ([análise](../analises/seguranca-e-cobertura-de-testes.md)) |
| 2026-10-29 | este commit | Manter o aviso durante a rolagem e remover o degradê sobre a tabela |
| 2026-10-29 | este commit | Indicar a rolagem horizontal disponível na tabela de subtarefas |
| 2026-10-29 | este commit | Corrigir quebra dos IDs na tabela e ajustar sua apresentação no cartão móvel |
| 2026-10-29 | este commit | Adicionar coluna ID hierárquica em `/subtarefas`, com sequência local por tarefa e códigos nos detalhes ([análise](../analises/ids-hierarquicos-projeto-tarefa-subtarefa.md)) |
| 2026-10-27 | este commit | Explicar regras, acessos e interface de subtarefas e etiquetas no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-23 | este commit | Separar a rota de criação de subtarefa do colaborador e manter a rota administrativa exclusiva do ADMIN ([análise](../analises/guarda-clientes-subtarefa-colaborador-links-email.md)) |
| 2026-10-22 | este commit | Solicitação de conclusão pelo responsável, fila ADMIN, retirada, rejeição e bloqueio após aprovação ([análise](../analises/aprovacao-conclusao-tarefas-subtarefas.md)) |
| 2026-10-19 | este commit | Filtro por responsável, combinado com os filtros existentes, com opção sem responsável e nome da equipe em tarefas ([análise](../analises/filtro-responsavel-tarefas-subtarefas.md)) |
| 2026-10-16 | este commit | Painel "Adicionar etiqueta" fecha ao clicar fora ou ao apertar Esc |
| 2026-10-16 | `fc53ae2` | Status da subtarefa nos detalhes vira menu suspenso, que fecha ao escolher, ao clicar fora ou ao apertar Esc |
| 2026-10-15 | `7218e25` | Botão "Editar" na linha de cada subtarefa ativa, na lista do detalhe da tarefa |
| 2026-10-15 | `9b5195d` | Linhas da tabela voltam a ter destaque ao passar o mouse, em cinza-papel sobre fundo branco (sem verde e sem cor de estado) |
| 2026-10-15 | `75498a1` | Lista sem cor de fundo nas linhas (inclusive atrasadas) e sem borda vermelha; atraso passa a virar à meia-noite de Brasília, igual ao semáforo ([análise](../analises/atraso-fuso-e-lista-subtarefas-sem-fundo.md)) |
| 2026-10-15 | `9f3a725` | Semáforo: vermelho só para prazo vencido, âmbar até o limite configurável (padrão 5 dias) e cancelado em cinza ([análise](../analises/semaforo-vermelho-so-atrasado.md)) |
| 2026-10-15 | `035aa9a` | Semáforo passa a contar dias corridos ([análise](../analises/semaforo-dias-corridos.md)) |
| 2026-10-14 | `035aa9a` | Destacar prazos vencidos com caixa vermelha sólida e texto branco |
| 2026-09-29 | `86bb070` | Remover o rótulo de atraso duplicado na coluna de prazo, mantendo o semáforo como único indicador |
| 2026-09-29 | `f2ebb80` | Semáforo configurável compartilhado entre projetos, tarefas e subtarefas ([análise](../analises/semaforo-prazos-projetos-tarefas.md)) |
| 2026-09-17 | `a79a2a8` | Painel de prazos (Sprint 4A) |
| 2026-09-18 | `25b1e67`, `60b0fb7` | Atribuição de responsável a subtarefas |
| 2026-09-18 | `ac5ce5f` | Integrante da equipe pode ser o responsável da subtarefa |
| 2026-09-18 | `ab65484` | Responsável só por subtarefa passa a ver a tarefa |
| 2026-09-25 | `c907c9d` | Subtarefas completas: descrição, prazo, status e etiquetas |
| 2026-09-25 | `0956cdf` | Painel de Prazos passa a ser o painel de Subtarefas |
| 2026-09-25 | `3b4a259`, `06bdbfc` | Filtros dependentes por cliente, projeto e tarefa |
| 2026-09-28 | `9066c72`, `5f6a3b4` | Colaborador responsável pode criar subtarefas, com permissão da tarefa |
| 2026-09-28 | `e894321` | Subtarefas copiadas para a próxima ocorrência da tarefa recorrente |
| 2026-09-28 | `321a4e8`, `d5b749b` | Etiquetas coloridas reutilizáveis e edição de etiquetas |
| 2026-09-28 | `0cb869e`, `e5722af` | Catálogo global de etiquetas |
| 2026-09-28 | `c297878`, `0062cb6`, `d65f10e` | Paleta de 12 cores. O ajuste de tons quebrou um teste, e as cores antigas voltaram a ser aceitas |
| 2026-09-30 | `8aa5ba1` | RF-037 formalizado no SRS v2.5 para o Painel de Subtarefas |
| 2026-09-29 | `d731f79` | Subtarefas atrasadas voltam a aparecer em vermelho terra |
| 2026-10-02 | `b81feaf` | CLIENTE não consulta diretamente conteúdo de subtarefas; o portal recebe apenas contagem agregada protegida por RLS ([análise](../analises/area-exclusiva-cliente-sprint-6.md)) |
| 2026-10-20 | este commit | Padronizar horários e referência de dia em Brasília ([análise](../analises/padronizacao-horarios-brasilia.md)) |
