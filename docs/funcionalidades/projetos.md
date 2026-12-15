# Projetos

- **Última revisão:** 2026-10-29.
- **Requisitos:** RF-004, RF-009, RF-013, RF-016, RF-018, RF-020, RF-024, RF-038, RF-039, RF-048, RF-049, RF-050.
- **Módulos relacionados:** Clientes, Tarefas, Comentários.

## Visão geral

Um **projeto** é um serviço contratado por um cliente, como "Renovação da LO 2026". Um
cliente pode ter vários projetos (RF-004), e cada projeto reúne tarefas, documentos (links
do Drive) e comentários.

Os campos de um projeto são:
- número da proposta comercial;
- valor contratado;
- data de início e conclusão prevista;
- status: A iniciar, Em andamento, Concluído ou Cancelado.

O **semáforo** mostra quantos dias corridos faltam para a conclusão prevista.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Criar, editar, mudar o status, desativar e reativar | Sim | Não | Não | Não |
| Ver todos os projetos (`/projetos`) | Sim | Não | Não | Não |
| Ver os próprios projetos (`/meus-projetos`) | — | Os atribuídos a ele e os que contêm tarefas dele | Os que contêm tarefas ou subtarefas dele | Não |
| Ver conclusão nas telas de projeto/tarefa | Sim | Sim, no escopo atribuído | Sim, no escopo atribuído | Sim, no portal próprio |
| Acessar `/portal` | Não | Não | Não | Projetos próprios ativos |
| Ver o **valor contratado** | Sim | **Não** (bloqueado no banco) | **Não** | Não |
| Vincular documento ao projeto | Sim | Não | Não | Não |

Os documentos de apoio de uma tarefa (10/12/2026) ficam no detalhe da tarefa e não entram no bloco "Documentos" do projeto nem no portal do cliente; veja [Tarefas](tarefas.md).

---

## Funcionalidades

Os cartões de projetos atribuídos abrem o detalhe ao serem selecionados e apresentam prazo, progresso e status em uma grade responsiva. No detalhe, tarefas e documentos ficam lado a lado no desktop e em coluna no celular, sem mudança de consultas ou regras.


A listagem administrativa de projetos está em adaptação visual aos modelos da Múltiplus, mantendo filtros, dados e links existentes.


### P11. Link de detalhe na listagem

**Como funciona.** Na tabela de projetos, o link “Ver detalhe” permanece em uma linha.

**Detalhes técnicos.** A rota `/projetos` aplica `whitespace-nowrap` ao link.

### P10. Percentual de conclusão e acompanhamento do cliente (RF-048 a RF-050)

**Como funciona.** Projeto e telas de equipe mostram a conclusão das tarefas ativas; cada tarefa mostra progresso das subtarefas elegíveis. O portal do cliente lista projetos por última movimentação e mostra status, datas, tarefas, responsável, progresso agregado e links de documento. Cancelados e desativados não entram nos indicadores.

**Detalhes técnicos.**
- **Portal:** `/portal` e `/portal/[id]`; dados filtrados por vínculo do cliente e selects com campos explícitos.
- **Agregações protegidas:** subtarefas retornam só `{total, concluidas}`; comentários, valores de projeto e conteúdo de subtarefa permanecem inacessíveis a CLIENTE via RLS.
- **Testes:** `projetos-tarefas.unit.test.ts`, `portal-cliente-sprint6.integration.test.ts` e `administracao-acesso.unit.test.ts`.

### P1. Criar e editar projeto (RF-038)

**Como funciona.**
- **Campos:** a Administradora informa cliente, nome, proposta comercial (número e ano,
  por exemplo `109/2026`), descrição, datas, status e valor contratado.
- **Atalho pelo cliente:** ao criar um projeto a partir da ficha do cliente, o cliente já
  vem selecionado.

**Detalhes técnicos.**
- **Rotas:** `/projetos/novo` (aceita `?clienteId=`) e `/projetos/[id]/editar`.
- **Funções:** `criarProjeto` e `atualizarProjeto` (`src/lib/projetos-tarefas.ts`).
- **Validações:**
  - a conclusão prevista não pode ser anterior ao início;
  - a proposta é montada por `montarNumeroProposta` (`src/lib/numero-proposta.ts`), que
    exige número e ano de 4 dígitos, ou nenhum dos dois.
- **Valor contratado:** fica numa tabela separada (`ValorProjeto`), com RLS próprio.
- **Testes:**
  - `numero-proposta.unit.test.ts`;
  - `projetos-tarefas-a4.integration.test.ts`: "Administrador cria projeto…" e "mantém o
    valor contratado inacessível a colaboradores no banco".

**Unidade do cliente (Fase 5.1).** Na criação e na cópia de um projeto de PJ, a administração escolhe uma unidade ativa do próprio cliente. A criação seleciona automaticamente a única opção quando houver uma. A cópia sugere a unidade ativa da origem. A edição permite reatribuir a unidade e registra a alteração no histórico. Projetos legados sem vínculo ficam sinalizados na ficha e no detalhe administrativos. A desativação do projeto preserva sua unidade. Se a unidade estiver desativada, ela precisa ser reativada primeiro. [Análise da 5.1](../analises/fase5-1-unidades-do-cliente.md)

### P2. Listar projetos (Administradora)

**Como funciona.**
- **Colunas:** ID do projeto, projeto, cliente (com link para a ficha), proposta, valor, prazo final,
  **Dias restantes** e status.
- **Tabela larga:** se todas as colunas não couberem na largura disponível, aparece a orientação “Deslize para ver as demais colunas”, que permanece visível durante a rolagem, em texto cinza com uma seta discreta.
- **Busca:** por projeto, cliente ou proposta.
- **Cliente:** o seletor "Todos os clientes" limita a lista a um cliente (13/11/2026).
- **Exportar PDF:** o botão exporta a lista com os filtros e a ordem aplicados (cliente, busca, situação do prazo, concluídos e cancelados, desativados), em A4 paisagem, com o mesmo padrão visual do PDF de tarefas. Não leva o valor contratado.
- **Concluídos e cancelados:** ficam fora por padrão; "Mostrar concluídos e cancelados" (`todos=1`) os inclui, depois dos abertos, como no protótipo `03-listas-projetos-tarefas` (10/12/2026). As contagens da situação do prazo seguem a lista sem eles.
- **Desativados:** "Mostrar desativados" inclui os projetos desativados (caixa ao lado da anterior).
- **Ordenação:** prazo mais próximo primeiro, sem prazo e fechados no fim; os cabeçalhos "Projeto" e "Prazo" alternam a ordem (`ordem=projeto`, `-prazo`). O PDF segue a mesma ordem (10/12/2026).
- **Linhas:** linhas brancas, que passam a cinza-papel (`bg-papel`) ao passar o mouse. Não há cor de fundo por
  situação: o projeto desativado aparece identificado pelo texto "Desativado" no semáforo.

**Detalhes técnicos.**
- **Rota:** `/projetos`.
- **Função:** `listarProjetos(ctx, incluirDesativados, busca, clienteId)`. A situação do prazo, as contagens e a ordem vêm de `prepararListaProjetos` (`src/lib/lista-projetos.ts`), usada pela tela e pelo PDF.
- **PDF:** `GET /api/exportacao-pdf/projetos`, só `ADMIN`, resposta `private, no-store`; filtros validados no servidor (identificador do cliente, busca de até 120 caracteres, parâmetros repetidos recusados). Gerador: `gerarExportacaoTarefasPdf(..., "projetos")`.
- **ID:** código `PROJ-<cliente>-<sequencial>`, com sequência local por cliente. Na tabela, aparece inteiro em uma linha dentro do contêiner rolável; o cartão móvel mostra o mesmo código junto ao projeto.
- **Rolagem:** no desktop, a tabela tem altura máxima adaptada à janela, rolagem vertical e cabeçalho fixo; listas curtas ocupam somente a altura necessária.
- **Acessibilidade:** a área da tabela pode receber foco e ser percorrida pelo teclado.
- **Celular:** a tabela vira lista de cartões. No detalhe e no portal, o projeto também mostra o código.
- **Geração:** `numeroLocal` é preenchido pelo banco e tem unicidade dentro do cliente. O CUID permanece como chave técnica e da URL.

### P3. Dias restantes e semáforo do prazo

**Como funciona.**
- **O que mostra:** o número de **dias corridos** até a conclusão prevista. Sábados, domingos
  e feriados contam como qualquer outro dia.
- **Cores:** vermelho só para prazo vencido. Do dia do prazo até o limite configurado pelo ADMIN
  (padrão 5 dias), âmbar; acima dele, verde.
- **Situações especiais:** prazo vencido mostra o atraso em dias numa caixa vermelha
  sólida com texto branco. Prazo hoje mostra "Vence hoje".
- **Projetos sem contagem:** sem prazo, concluídos, cancelados ou desativados aparecem
  identificados por texto. Concluído fica verde; cancelado e desativado, cinza.
- **Nomes na interface:** na listagem, a coluna se chama "Dias restantes". No detalhe e em
  Meus Projetos, o nome é "Semáforo do prazo".

**Detalhes técnicos.**
- **Componente e cálculo:** `IndicadorSemaforoProjeto` e `calcularDiasRestantes`
  (`src/ui/indicador-dias-restantes.tsx`), com "hoje" no fuso `America/Sao_Paulo`.
- **Configuração:** limites editáveis pelo ADMIN em `/notificacoes`; os mesmos valores são usados em projetos, tarefas e subtarefas.
- **Testes:** `indicador-dias-restantes.unit.test.ts` cobre faixas em dias corridos, hoje, prazo no fim de semana, fuso, atraso e estados especiais; `semaforo-rf009.integration.test.ts` cobre leitura, edição e RLS.

### P4. Detalhe do projeto

**Como funciona.**
- **Painel:** reúne os indicadores em uma faixa responsiva e mostra valor contratado, janela do projeto (início e conclusão), semáforo,
  tarefas concluídas e status. O status pode ser trocado ali mesmo. Na lista de tarefas,
  o menu de status abre por cima do cartão sem ser cortado pelas bordas. Os menus de
  status (do projeto e das tarefas) fecham ao escolher uma opção, ao clicar fora ou ao
  apertar Esc.
- **Seções:** lista de tarefas e comentários ocupam a área principal; documentos e janela
  do projeto ficam ao lado no desktop e abaixo no celular. A troca de status permanece
  na lista. Desde 09/12/2026 a linha inteira da tarefa abre o detalhe (onde fica "Editar"); o
  botão "Editar" por linha saiu, como no protótipo `04-projeto`.

**Detalhes técnicos.**
- **Rota:** `/projetos/[id]`.
- **Funções:** `buscarProjeto`, `alterarStatusProjetoAction` e
  `criarDocumentoProjetoAction`.
- **Quem acessa este projeto (18/11/2026):** bloco na coluna lateral, só para a administração, com a administração, a equipe atribuída ao projeto inteiro, os colaboradores atribuídos a tarefas ou subtarefas dele (com a contagem) e o portal do cliente (com o número de pessoas com acesso). Pessoa desativada não entra e ninguém se repete. Não traz e-mail, telefone nem documento. `listarQuemAcessaProjeto` e `montarQuemAcessa` (`src/lib/acesso-projeto.ts`); testes `acesso-projeto.unit.test.ts` e `acesso-projeto.integration.test.ts`, com o perfil negado.
- **Alinhamento com o protótipo `04-projeto` (09/12/2026):** resumo com "75% · 9 de 12 tarefas
  concluídas" e pendências por extenso ("1 tarefa e 2 subtarefas atrasadas"); abas Abertas,
  Concluídas e Todas (`?tarefas=`), com contagem; linha da tarefa com subtarefas concluídas/total,
  periodicidade, alerta de subtarefa atrasada e de subtarefas sem responsável, responsável com o papel
  (Equipe, Colaborador externo, cargo da pessoa) e status e prazo em colunas; Documentos com
  "Adicionar" no título e o ícone de pasta ou arquivo; "Quem acessa" com avatar colorido pelo perfil;
  Registro só com "Criado em" e "Última alteração" (início e conclusão já estão no resumo). Regras em
  `src/lib/projeto-detalhe-regras.ts` (teste `projeto-detalhe-regras.unit.test.ts`).
- **Parcelas e "Criado por" (10/12/2026, [análise](../analises/projeto-parcelas-e-criado-por.md)):** campo opcional
  "Parcelas" (1 a 120, parcelas iguais) junto do valor, só da administração como o valor; o resumo mostra "12 parcelas de
  R$ 6.800,00" ou "Pagamento único". Um gatilho grava a criação do projeto no histórico (`CRIADO`, ou `DUPLICADO` com o nome
  do original), e o Registro mostra "Criado por". Projetos anteriores não têm o evento e ficam sem a linha.
- **Comentários (09/12/2026, vale também para tarefa e subtarefa):** caixa compacta com "Link",
  "Imagem" e "Visível ao cliente" numa barra, o aviso de e-mail e "Publicar"; a menção aparece como
  etiqueta azul; os eventos do histórico ficam numa linha só, com autor e data no fim.
- **Menu "Mais ações" (09/12/2026):** no projeto ativo, Exportar PDF, Duplicar e Desativar ficam no menu de três pontos ao lado de "Editar", como no protótipo `04-projeto`.
- **Exportar PDF do projeto (18/11/2026):** item do menu "Mais ações" do projeto ativo; gera o resumo (cliente, proposta, ID, status, previsão de conclusão e tarefas concluídas) e as tarefas ativas, abertas primeiro. **Sem valor contratado** e sem comentários. Rota `GET /api/exportacao-pdf/projeto?id=`, só para `ADMIN`.
- **Duplicar projeto (23/11/2026):** no cabeçalho de um projeto ativo, a administração pode abrir a confirmação e criar uma cópia no mesmo cliente. Ao confirmar, abre o novo projeto, com o nome “Cópia de <nome do original>”. A operação copia as descrições, as tarefas e subtarefas ativas, as etiquetas, a configuração de comprovantes, a antecedência e a opção de colaboradores criarem subtarefas. Projetos, tarefas e subtarefas começam em “A iniciar” (a subtarefa, desde a Fase 7, em 03/12/2026). A cópia nasce sem datas, responsáveis, recorrência, comprovantes enviados, pedidos de conclusão, comentários, documentos, valor contratado ou número da proposta. O banco gera a numeração na mesma transação. A duplicação não dispara avisos.

### P5. Documentos do projeto (RF-013)

**Como funciona.**
- **O que é:** a Administradora vincula links (Google Drive) com um nome ao projeto. Links
  novos devem ser URLs HTTP ou HTTPS válidas, validadas no servidor. Não há upload de arquivo.
- **Onde aparecem:** na tela do projeto e, para os colaboradores, junto com os documentos
  gerais do cliente.

**Detalhes técnicos.**
- **Função:** `criarDocumentoProjeto`, que confere se o projeto pertence ao cliente
  informado.
- **Teste:** `projetos-tarefas-a4.integration.test.ts`, "Administrador cria subtarefa e
  documento vinculado ao projeto".

### P6. Meus projetos (colaboradores)

**Como funciona.**
- **Lista:** o colaborador vê os projetos em que atua, com cliente, tarefas e semáforo.
- **Cartões do interno (14/12/2026).** Até 900 px a grade tem uma coluna. Em telas maiores, acomoda cartões de pelo menos 340 px quando há espaço. Os rótulos dos indicadores quebram linha. O anel acompanha o semáforo configurado e os projetos encerrados aparecem esmaecidos. “X para conferir” conta por projeto os pedidos que o interno pode decidir no Painel, um por envio. A próxima entrega distingue tarefas sem prazo, tarefas em conferência e ausência de tarefas abertas.
- **Busca e filtros (16/11/2026):** busca por projeto, cliente ou ID; filtro de cliente; ordenação por prazo, tarefas abertas ou nome; e abas **Ativos** (padrão), **Com atraso** (projeto a iniciar ou em andamento com item próprio atrasado ou prazo do projeto já vencido), **Concluídos** e **Todos**, com contagem. As regras estão em `src/lib/lista-meus-projetos.ts`. O cartão "Próxima entrega" ignora a tarefa que aguarda conferência de comprovante (o prazo dela está parado); sem outra com prazo correndo, mostra "Aguardando conferência" (`proximaEntrega`).
- **Minhas pendências (23/11/2026):** cada cartão mostra **Minhas pendências**, **Minhas atrasadas** e **Abertas na equipe**, como no protótipo. "Pendência minha" é o item aberto em que o colaborador é o responsável, seja tarefa ou subtarefa. O atraso começa no dia seguinte ao vencimento. Concluído, cancelado e desativado não contam. Há também a aba **Com pendências minhas** e a ordenação "por minhas pendências". Desde 14/12/2026, essa ordem prioriza atrasadas próprias, depois o total de pendências próprias e desempata por nome e ID. A tela e o PDF usam a mesma seleção e ordem. `contarMinhasPendencias` (`src/lib/lista-meus-projetos.ts`) e `listarProjetosAtribuidos` usam os itens que a RLS permite consultar.
- **Aguardando terceiros (15/12/2026).** O selo conta as linhas do projeto no bloco **Aguardando outras pessoas** do Painel. Os envios que o interno pode decidir entram no selo **Para conferir**. O cartão do projeto no Painel usa o mesmo valor de **Minhas pendências** para mostrar **Itens seus abertos**. [Análise aprovada](../analises/interno-aguardando-outras-pessoas.md).
- **No projeto:** as tarefas visíveis para ele e os documentos do projeto e do cliente.
- **Detalhe do interno (14/12/2026).** O cliente na trilha abre a ficha. O resumo mostra início, previsão, progresso, pendências vencidas e as contagens pessoais de Meus projetos, incluindo os envios que o interno pode conferir. As tarefas têm abas Abertas, Concluídas (inclui canceladas) e Todas. “Nova tarefa” fica junto das abas. A linha identifica responsável e papel disponíveis, “Você”, ID, recorrência, subtarefas e atraso. A lateral traz descrição, documentos e registro, com autor quando houver evento acessível.
- **Pendências do detalhe.** Cada tarefa aberta vencida e cada subtarefa aberta vencida de tarefa aberta conta uma vez. O dia do vencimento segue Brasília. Itens em conferência ficam fora. A divisão prioriza os itens próprios, depois os de colaborador externo visível e por fim os demais. O contador pessoal também considera subtarefas próprias abertas sob tarefas encerradas. Os envios para conferir têm contagem independente.
- **Proposta e documentos.** A busca por número da proposta e seu histórico de alteração são exclusivos da administração. A administração classifica os documentos em operacional, comercial ou pendente de revisão. Os existentes começam pendentes. Para equipe e portal, a listagem, a linha do tempo e as atualizações só incluem documentos operacionais dentro do alcance de cada perfil.
- **Atribuição ao projeto inteiro.** O interno pode vincular um documento operacional por link HTTPS do Google Drive ou Documentos Google. O documento passa a seguir a visibilidade do projeto, inclusive para o portal. O quadro “Quem acessa este projeto” mostra nome, papel e alcance das contas ativas, com o portal agregado por empresa. Os acessos por tarefa ou subtarefa permitem consultar o detalhe dentro do escopo do item.
  O valor contratado **não** aparece.

**Detalhes técnicos.**
- **Rotas:** `/meus-projetos` e `/meus-projetos/[id]`.
- **Funções:** `listarProjetosAtribuidos` e `buscarProjetoAtribuido`. A visibilidade das
  tarefas é limitada pelo RLS.

### P7. Desativar e reativar (RF-039)

**Como funciona.**
- **Desativar:** o projeto desativado some das listas e dos cálculos, e as tarefas e
  subtarefas dele deixam de aparecer para os colaboradores.
- **Reativar:** traz tudo de volta.
- **Cliente desativado:** desativar o cliente tem o mesmo efeito sobre todos os projetos
  dele.

**Detalhes técnicos.**
- **Função:** `definirAtivoProjetoAction` → `definirAtivo`.
- **Herança sem marcar os filhos:** os filhos não são marcados. A herança é feita pelo RLS
  (`cliente_do_projeto_esta_ativo`).
- **Testes:**
  - `projetos-tarefas-a4.integration.test.ts`: "desativa e reativa projeto sem marcar
    seus filhos";
  - `soft-delete-rf039.integration.test.ts`: cascata a partir do cliente.

### P8. Comentários no projeto (RF-016)

Descritos em `comentarios-mencoes.md`.

### P9. Histórico de alterações do projeto (Fase 4a-1)

O detalhe do projeto (`/projetos/[id]` e `/meus-projetos/[id]`) tem o cartão **Comentários e histórico** (linha do tempo, 4a-2), que junta os comentários e as alterações do projeto (nome, descrição, proposta, datas, status, desativar / reativar), com quem mudou, quando e o antes e o depois, além das decisões de conclusão das tarefas e dos documentos adicionados. Filtro Tudo / Comentários / Histórico e "Mostrar mais". O registro é automático (gatilho no banco) e o valor contratado nunca entra. As alterações da proposta são lidas exclusivamente pela administração. Os outros eventos ficam disponíveis à administração e ao interno atribuído ao projeto; externo e cliente não. Não é retroativo (começa em 02/12/2026). Detalhes e testes em `tarefas.md` (seção "Histórico automático") e na [análise](../analises/fase4-historico-automatico.md).

---

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L2 | O mesmo indicador tem dois nomes: "Dias restantes" na listagem e "Semáforo do prazo" nas demais telas. | É intencional, pela decisão de 29/09. |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-10 | este commit | Lista de projetos como no protótipo `03-listas-projetos-tarefas`: concluídos e cancelados ocultos por padrão, ordem por prazo e cabeçalhos ordenáveis, larguras das colunas e ícones nos botões. |
| 2026-12-10 | este commit | Parcelas do valor contratado e "Criado por" (evento de criação no histórico, por gatilho). |
| 2026-12-09 | este commit | Detalhe do projeto como no protótipo `04-projeto`: abas de tarefas, colunas de responsável/status/prazo, documentos com "Adicionar", caixa de comentário compacta, histórico em linha e avatares por perfil. |
| 2026-12-09 | este commit | Cabeçalho do projeto como no protótipo `04-projeto`: "Exportar PDF do projeto", "Duplicar projeto" e "Desativar projeto" (com a mesma confirmação) passam para o menu "Mais ações" (três pontos), e "Editar" ganha o ícone de lápis. Projeto desativado continua com "Editar" e "Reativar" à vista. |
| 2026-12-04 | este commit | Fase 5.1: o banco recusa projeto sem unidade quando o cliente tem unidade ativa, também em inserção SQL direta e na troca de cliente. |
| 2026-12-03 | c505c3f | Fase 5.1: vincular o projeto de PJ à unidade na criação, na edição e na duplicação. |
| 2026-12-03 | este commit | Fase 7: a cópia do projeto cria as subtarefas "A iniciar", e a subtarefa "A iniciar" vencida conta nas minhas pendências e atrasadas |
| 2026-12-02 | este commit | Fase 4a-2: cartão "Comentários e histórico" (linha do tempo) no detalhe do projeto |
| 2026-12-02 | este commit | Fase 4a-1: cartão "Histórico de alterações" no detalhe do projeto, alimentado por gatilho no banco |
| 2026-11-23 | este commit | Duplicar projeto ativo e suas tarefas e subtarefas ativas no mesmo cliente |
| 2026-11-23 | este commit | Minhas pendências, minhas atrasadas e abertas na equipe em Meus projetos, com aba e ordenação |
| 2026-11-18 | este commit | "Quem acessa este projeto" na coluna lateral e Exportar PDF do projeto |
| 2026-11-16 | este commit | Meus projetos com busca, filtro de cliente, ordenação e abas com contagem |
| 2026-11-13 | este commit | Lista de projetos com filtro por cliente e exportação em PDF, conforme o protótipo |
| 2026-11-12 | este commit | Organizar o detalhe de projetos atribuídos |
| 2026-11-12 | este commit | Adaptar os cartões de projetos atribuídos |
| 2026-11-11 | este commit | Adaptar a faixa de indicadores no detalhe do projeto |
| 2026-11-10 | este commit | Iniciar adaptação visual da listagem de projetos |
| 2026-11-02 | este commit | Adicionar rolagem vertical interna e cabeçalho fixo à tabela ([análise](../analises/rolagem-interna-listagens.md)) |
| 2026-10-30 | `este commit` | Manter “Ver detalhe” em uma linha na listagem |
| 2026-10-30 | este commit | Simplificar o aviso de rolagem com texto cinza e seta discreta |
| 2026-10-29 | este commit | Manter o aviso durante a rolagem e remover o degradê sobre a tabela |
| 2026-10-29 | este commit | Indicar a rolagem horizontal disponível na tabela de projetos |
| 2026-10-29 | este commit | Corrigir quebra dos IDs na tabela e preservar o código completo nos cartões móveis |
| 2026-10-29 | este commit | Identificadores hierárquicos; coluna ID em `/projetos`, sequência por cliente e exibição nos detalhes e no portal ([análise](../analises/ids-hierarquicos-projeto-tarefa-subtarefa.md)) |
| 2026-10-27 | este commit | Explicar consultas, regras e fluxos compartilhados de projetos e tarefas no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-16 | este commit | Menus de status do projeto e das tarefas fecham ao escolher uma opção, ao clicar fora ou ao apertar Esc |
| 2026-10-15 | `9b5195d` | Linhas da tabela voltam a ter destaque ao passar o mouse, em cinza-papel sobre fundo branco (sem verde e sem cor de estado) |
| 2026-10-15 | `8e1304b` | Botão "Editar" da lista de tarefas com a mesma altura visual da etiqueta de status, mantendo 44 px de área de toque |
| 2026-10-15 | `dff749e` | Botão "Editar" em cada tarefa ativa da lista do detalhe do projeto |
| 2026-10-15 | `75498a1` | Linhas da listagem sem cor de fundo, inclusive ao passar o mouse e para desativados ([análise](../analises/atraso-fuso-e-lista-subtarefas-sem-fundo.md)) |
| 2026-10-15 | `9f3a725` | Semáforo: vermelho só para prazo vencido, âmbar até o limite configurável (padrão 5 dias) e cancelado em cinza ([análise](../analises/semaforo-vermelho-so-atrasado.md)) |
| 2026-10-15 | `035aa9a` | Semáforo passa a contar dias corridos, com os mesmos limites 5/10 ([análise](../analises/semaforo-dias-corridos.md)) |
| 2026-10-14 | `035aa9a` | Destacar prazos vencidos com caixa vermelha sólida e texto branco |
| 2026-10-14 | `1f63d75` | Corrigir recorte do menu de status das tarefas no detalhe do projeto |
| 2026-10-01 | `9e20f9c` | Links de documentos limitados a URLs HTTP/HTTPS no servidor ([análise](../analises/validacao-esquema-links.md)) |
| 2026-10-02 | `b81feaf` | Indicadores de conclusão e portal próprio de acompanhamento do cliente; RLS sem leitura de comentários/subtarefas/valores ([análise](../analises/area-exclusiva-cliente-sprint-6.md)) |
| 2026-09-29 | `f2ebb80` | Semáforo configurável compartilhado entre projetos, tarefas e subtarefas ([análise](../analises/semaforo-prazos-projetos-tarefas.md)) |
| 2026-09-16 | `26160cf` | Desativar o cliente passa a esconder os projetos dele dos colaboradores |
| 2026-09-17 | `6342b73`, `4ec8adf`, `5522d07` | Sprint 4A: cadastro, telas da Administradora e Meus Projetos |
| 2026-09-18 | `305c823`, `f6c2bc4` | Valor contratado, com campo formatado em moeda |
| 2026-09-25 | `d0e3951` | Status em destaque no detalhe do projeto |
| 2026-09-25 | `0956cdf` | Prazo do projeto exibido no painel |
| 2026-09-25 | `a5ac35c` | Link para o cliente na listagem de projetos |
| 2026-09-25 | `28537e0` | Criar projeto a partir da ficha do cliente |
| 2026-09-28 | `a976715` | Número da proposta comercial (número/ano) |
| 2026-09-29 | `8b66162` | Semáforo de prazo em dias úteis |
| 2026-09-29 | `82cfccf`, `c229dfc` | Listagem mostra "Dias restantes" mantendo as cores do semáforo (ver abaixo) |
| 2026-09-29 | `d731f79` | Correção das cores inexistentes na identidade visual |
| 2026-11-13 | este commit | Detalhe do projeto no padrão do protótipo `04-projeto`: trilha, resumo com pendências, tarefas com abas Abertas/Todas, comentários em cartão e coluna lateral; Desativar pede confirmação |
| 2026-11-13 | este commit | Meus projetos em cartões com anel de progresso e próxima entrega, e detalhe do projeto do colaborador no padrão do protótipo `04-projeto` |

### Decisão de 2026-09-29: dias restantes na listagem

- **Objetivo:** tornar o prazo restante mais explícito na listagem, sem perder a leitura
  visual do semáforo.
- **O que foi decidido:**
  - só o rótulo da coluna e do campo mudou para "Dias restantes", e o indicador colorido
    continua;
  - a contagem era em dias úteis, sem sábados e domingos (substituída por dias corridos em
    15/10/2026);
  - o semáforo permanece com esse nome nas demais telas.
