# Área Exclusiva do Cliente

- **Última revisão:** 2026-12-04.
- **Requisitos:** RF-011, RF-012, RF-022, RF-048, RF-049, RF-050; RN-009, RN-014, RN-015, RN-016.
- **Módulos relacionados:** Projetos, Tarefas, Subtarefas, Documentos, Notificações, Autenticação.

## Visão geral

O cliente entra com as credenciais já criadas pela equipe e acompanha os projetos do próprio cadastro em `/portal`. A área é somente leitura; documentos do cliente e do projeto abrem no Google Drive.

O portal mostra status, datas, última movimentação, progresso dos projetos, tarefas, prazos, responsáveis e progresso agregado de subtarefas. O cliente não vê comentários internos, valor contratado nem conteúdo de subtarefa. Desde a Fase 5.3, vê a trilha de etapas e as atualizações do projeto, incluindo o texto dos comentários que a administração ou o interno marcaram como "Visível ao cliente". A equipe continua usando `/meus-projetos` para sua própria visão.

**Prazo em conferência (23/11/2026).** O portal não muda: ele mostra só o semáforo do projeto e a data da tarefa, e o projeto não tem pedido de conclusão. O cliente continua sem ler pedidos de conclusão nem arquivos de comprovante (RLS). Quando o anel de "obrigações em dia" do protótipo for feito, deve usar uma função booleana `SECURITY DEFINER`, sem data, autor, motivo ou arquivo ([análise](../analises/comprovantes-etapa2-prazo.md)).

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Acessar `/portal` | Não | Não | Não | Projetos próprios ativos |
| Ver tarefas e responsáveis | Não | Não | Não | Tarefas ativas dos próprios projetos |
| Abrir documentos | Não | Não | Não | Links ativos próprios |
| Abrir a pasta do Drive da empresa (Fase 5.2) e das unidades (Fase 5.2b) | Não pelo portal | Não pelo portal | Não | Links da própria empresa e das próprias unidades ativas, se cadastrados |
| Ver etapas e atualizações do projeto (Fase 5.3) | Não pelo portal | Não pelo portal | Não | Dos próprios projetos ativos, pelas funções do portal |
| Gerar relatório e baixar resumos mensais (Fase 5.4) | Não | Não | Não | Da própria empresa, por unidade; resumos já enviados |
| Ver obrigações, pendências da empresa e consultores (Fase 5.3b-1) | Não pelo portal | Não pelo portal | Não | Da própria empresa e unidade, pelas funções do portal: nome, prazo e com quem está; nome e cargo só de quem é da empresa |
| Ver o portal da empresa como ela vê ("Ver como o cliente", Fase 5.5) | Sim, pela ficha, somente leitura | Não | Não | — |
| Ler conteúdo de subtarefas, comentários não marcados ou valor contratado | Não pelo portal | Não pelo portal | Não pelo portal | Não |
| Criar ou editar registros | Não pelo portal | Não pelo portal | Não pelo portal | Não |
| Bloquear acesso do cliente na ficha | Sim | Não | Não | Não |

## Funcionalidades

Os cartões de acompanhamento do cliente estão em adaptação visual, mantendo os dados já autorizados e os links atuais.


### C0. Pasta do Drive da empresa e das unidades (Fases 5.2 e 5.2b)

**Como funciona.**
- Com a pasta cadastrada na ficha, o cliente a abre em nova aba por três caminhos: o item **Documentos ↗** do menu, o cartão **Documentos** no fim do Painel (botão "Abrir pasta no Google Drive") e **Meu perfil → O que você acessa**. Cada unidade pode ter pasta própria (Fase 5.2b): com uma unidade escolhida, o cartão abre a pasta dela ou, sem ela, a da empresa; com todas as unidades, o cartão e Meu perfil listam a pasta da empresa e a de cada unidade ("Pasta da unidade Tatuí"). Com mais de uma pasta, o menu vira "Documentos" sem a seta e leva ao cartão do Painel (`/portal#documentos`). Pasta de unidade desativada some do portal.
- Sem pasta, o menu não mostra "Documentos", o cartão diz que a pasta ainda não foi cadastrada e Meu perfil mostra "Ainda não cadastrada pela Múltiplus".
- O sistema só guarda o link. Quem abre a pasta é definido no compartilhamento do Google Drive.

**Detalhes técnicos.** `buscarPastasDriveDoCliente` (`src/lib/pasta-drive.ts`) lê `pastas_drive_cliente` e `pastas_drive_unidade` sob o RLS do cliente, e `pastasDaUnidade`, `pastasVisiveis` e `linkDoMenuDocumentos` (`src/lib/pasta-drive-regras.ts`) decidem o que mostrar. O layout do painel passa o link a `NavegacaoPainel`, que monta o item externo fora de `MENU`, porque ele não é rota do sistema. Meu perfil usa também `listarUnidadesDoClienteLogado`. Cobertura em `pasta-drive.integration.test.ts`, `pasta-drive-unidade.integration.test.ts`, `pasta-drive.smoke.test.ts`, `tests/browser/pasta-drive.spec.ts` e `tests/browser/pasta-drive-unidade.spec.ts` (375 px).

### C0b. Trilha de etapas e atualizações (Fase 5.3)

**Como funciona.**
- **Etapas** são as tarefas ativas e não canceladas do projeto. A ordem é por prazo, com as sem prazo ao final e, no empate, pela criação. A etapa atual é a primeira não concluída.
- **Com quem está**:
  - "Com a sua empresa": a tarefa aguarda documento do cliente, ou o responsável é colaborador externo da empresa.
  - "Com o órgão ambiental": a tarefa está protocolada ou sob análise do órgão (o protocolado desde a Fase 5.3c).
  - "Com a Múltiplus": os demais status, inclusive Com exigência a cumprir.
- **No Painel**, cada projeto mostra a trilha, a etapa atual com o selo, o responsável e a data prevista, e a última atualização da Múltiplus. Com mais de 6 etapas, aparece "X de Y entregas concluídas", com barra e o item em andamento. Sem tarefas, aparece "Etapas ainda não definidas". No celular, a trilha vira lista vertical.
- **No detalhe**, aparecem a trilha, a tabela **Situação das etapas** e as **Atualizações da Múltiplus**.
  - A tabela tem as situações Concluída, Com a sua empresa, No órgão, Em andamento e A seguir. A data é a de conclusão (vazia quando não houver registro) ou "Prevista para".
  - As atualizações vêm da mais recente para a mais antiga.
- **Atualizações** são de quatro tipos:
  - etapa concluída;
  - mudança de status do projeto;
  - documento novo do projeto;
  - comentário marcado "Visível ao cliente", só com autor, data e texto.

  Cobranças, pedidos de prazo, mensagens, comentários não marcados, outros eventos do histórico e subtarefas nunca aparecem.

**Detalhes técnicos.** O cliente lê só pelas funções `etapas_portal` e `atualizacoes_portal` (`SECURITY DEFINER`), chamadas em `src/lib/portal-cliente.ts`. Ele não tem política de leitura em `comentarios` nem em `historico_itens`. As regras puras ficam em `src/lib/etapas-portal-regras.ts` e a apresentação em `src/app/(painel)/portal/trilha-etapas.tsx`. Análise em [fase5-3-etapas-e-atualizacoes.md](../analises/fase5-3-etapas-e-atualizacoes.md). Cobertura em `etapas-portal-regras.unit.test.ts`, `etapas-atualizacoes-portal.integration.test.ts`, `etapas-atualizacoes-portal.smoke.test.ts` e `tests/browser/etapas-atualizacoes-portal.spec.ts` (375 px e desktop).

### C0c. Relatórios (Fase 5.4)

**Como funciona.**
- O cliente abre **Relatórios** pelo menu ou pelo botão **Gerar relatório** do Painel (que leva a unidade escolhida).
- **Montagem:** período (mês atual, mês anterior, último trimestre ou ano), unidade e seções. A prévia em folha A4 muda ao alterar qualquer campo.
- **Seções:**
  1. **Projetos e etapas**: projetos em aberto, com a etapa atual, com quem está e a previsão de conclusão.
  2. **Entregas do período**: etapas concluídas dentro do período.
  3. **Próximos vencimentos**: prazos das etapas abertas e previsões de conclusão nos próximos 90 dias, com os vencidos no topo.

  "Situação geral" e "Pendências da empresa" entram com a 5.3b.
- O período só afeta as entregas. Projetos e vencimentos mostram a situação do dia, com "Situação em <data>" no cabeçalho.
- **Folha (desde 09/12/2026, como o protótipo `cliente/03-relatorios`):** papel branco sobre fundo cinza; logo à esquerda e, à direita, o título, "empresa · unidade · período (01/12 a 09/12)" e "Situação em <data>", sobre um traço escuro. Situação geral em quatro quadros ("Obrigações em dia X de Y (P%)", atrasadas com a empresa, atrasadas com a Múltiplus, em análise no órgão); projetos e pendências em tabela com cabeçalho cinza, "Com quem" em texto (Empresa, Múltiplus, Órgão ambiental) e o responsável como "Nome (Cargo)"; entregas e vencimentos em lista curta com a data dd/mm em negrito e, nos vencimentos, "(Múltiplus)" ou "(empresa)". No celular as tabelas viram lista. As linhas das listas levam também o nome do projeto, porque o nome da etapa sozinho nem sempre diz de onde ela é.
- **Baixar PDF** gera o arquivo no servidor com o mesmo desenho e os mesmos textos da prévia (funções de texto em `relatorio-cliente-regras.ts`, usadas pelos dois). **Imprimir** imprime só a folha.
- **Resumos mensais:** lista dos resumos já enviados por e-mail, com **Baixar** em PDF do conteúdo guardado. A lista não muda com a unidade.

**Detalhes técnicos.** Regras em `src/lib/relatorio-cliente-regras.ts`, dados em `src/lib/relatorio-cliente.ts` (reaproveita a trilha da 5.3), PDF em `src/lib/relatorio-cliente-pdf.ts` e rotas `/api/portal/relatorio` e `/api/portal/resumo-mensal/[id]` (401 sem sessão, 403 para outros perfis). Análise em [fase5-4-relatorios.md](../analises/fase5-4-relatorios.md). Cobertura em `relatorio-cliente-regras.unit.test.ts`, `relatorio-cliente.integration.test.ts`, `relatorio-cliente.smoke.test.ts` e `tests/browser/relatorio-cliente.spec.ts` (375 px e desktop).

### C0d. Situação geral, "Precisa de vocês", linha do tempo e consultores (Fase 5.3b-1)

**Como funciona.**
- **Obrigações** são as tarefas e subtarefas abertas dos projetos **em andamento**. Projeto "A iniciar" fica fora, para nunca aparecer atrasado.
- **Em dia:** no prazo, sem prazo, com comprovante em conferência, "Protocolado" ou "Sob análise do órgão ambiental" (Fase 5.3c). O resto com prazo vencido está atrasado.
- **Situação geral:** anel com "X de Y obrigações em dia" e três quadros:
  - atrasadas com a sua empresa;
  - atrasadas com a Múltiplus;
  - itens em análise no órgão.
- **Precisa de vocês:** tudo o que está com a empresa.
  - Ordem: atrasados primeiro, depois por prazo, sem prazo no fim.
  - Cada item mostra o responsável, o cargo (como setor) e, com todas as unidades, a unidade.
  - Sem colaborador da empresa no item, o responsável é "Diretoria".
- **Próximos 90 dias** e **Feito nos últimos 30 dias:** etapas e previsões de conclusão, até 8 itens, com link para o relatório.
- **Seus consultores:** internos atribuídos aos projetos da empresa, com e-mail e WhatsApp. Sem nenhum, aparece o contato geral da Múltiplus. Cada projeto mostra "Responsável: <nomes>".
- O seletor de unidade filtra todos os blocos.
- **Visual (desde 11/12/2026, como o protótipo `cliente/01-painel`):** subtítulo "Gestão ambiental da <empresa> · todas as unidades (ou a unidade) · atualizado hoje às 14:20" (a unidade só aparece quando a empresa tem unidades); situação geral numa faixa, com o anel de 96 px (o que falta em vermelho claro) e os quadros coloridos por responsável; duas colunas a partir de 1100 px, com "Precisa de vocês" e os projetos à esquerda e as linhas do tempo, os consultores e os documentos à direita. "Precisa de vocês" tem as iniciais do responsável e a linha "responsável · setor · unidade · projeto"; as linhas do tempo têm o ponto colorido por quem está com o item (âmbar empresa, azul Múltiplus, lilás órgão, verde feito) e, abaixo do item, "com quem · projeto · unidade".

**Detalhes técnicos.** O cliente lê pelas funções `obrigacoes_portal` e `consultores_portal` (`SECURITY DEFINER`), que nunca devolvem descrição, arquivos ou conversa da subtarefa, nem contato das pessoas da empresa. Regras em `src/lib/painel-cliente-regras.ts`, leitura em `src/lib/painel-cliente.ts` e blocos em `src/app/(painel)/portal/blocos-painel.tsx`. O relatório usa as mesmas contas nas seções "Situação geral" e "Pendências da empresa". Análise em [fase5-3b-painel-do-cliente.md](../analises/fase5-3b-painel-do-cliente.md). Cobertura em `painel-cliente-regras.unit.test.ts`, `painel-cliente.integration.test.ts`, `painel-cliente.smoke.test.ts` e `tests/browser/painel-cliente.spec.ts` (375 px e desktop).

### C1. Painel e detalhe do projeto (RF-012, RF-050)

**Como funciona.**
- Após login, CLIENTE chega ao painel `/portal`; o menu contém Acompanhamento e Meu Perfil.
- O painel lista os projetos ativos próprios, ordenados pela atividade mais recente. Sem projetos, informa “Nenhum projeto cadastrado ainda”.
- O detalhe mostra status, datas, atualização, progresso, tarefas, responsável e documentos vinculados ao projeto ou ao cadastro. Os indicadores formam uma faixa; tarefas e documentos ficam lado a lado no desktop e em coluna no celular. O indicador agregado do projeto usa o rótulo “Progresso” no painel e no detalhe.
- O painel e o detalhe mostram “Dias restantes” junto à conclusão prevista, com o semáforo existente: dias até o prazo, “Vence hoje”, atraso, “Sem prazo”, “Concluído” ou “Cancelado”. A contagem usa dias corridos e o dia atual em São Paulo.
- Nos cartões do painel, o nome do projeto aparece como título; o detalhe mantém os rótulos de projeto e tarefa.
- Cada tarefa aparece em seu próprio cartão; o nome e o status ocupam posições estáveis, enquanto prazo, responsável e progresso se alinham em colunas que se empilham no celular. O progresso distingue “Subtarefas concluídas” da conclusão da própria tarefa e inclui uma barra visual.
- Os status de projeto e tarefa usam etiquetas coloridas: lilás para A iniciar, azul para Em andamento, verde para Concluído e vermelho para Cancelado. Outros status de tarefa mantêm a etiqueta neutra.
- Links externos são validados no servidor como HTTP/HTTPS e abrem com proteção `noreferrer`.

**Detalhes técnicos.**
- **Rotas:** `/portal`, `/portal/projetos` (desde a 5.3b-2) e `/portal/[id]`, protegidas por `exigirAcessoARota`.
- **Etiquetas de status:** `src/ui/etiqueta-status-portal.tsx` mapeia os quatro status principais para os tokens de cor da identidade visual.
- **Indicador de prazo:** `IndicadorSemaforoProjeto` em `src/ui/indicador-dias-restantes.tsx`, calculado com `calcularDiasRestantes`; usa somente `dataPrevistaConclusao` e `status` já selecionados pelo portal.
- **Consultas:** `listarProjetosPortal` e `buscarProjetoPortal` em `src/lib/portal-cliente.ts`; selects explícitos não retornam descrição, subtarefas, comentários ou valor contratado.
- **Acesso:** RLS filtra projetos/tarefas/documentos por `clienteId`, inclui herança de desativação e nega IDs de outras contas.
- **Teste:** `portal-cliente-sprint6.integration.test.ts` cobre vínculo, IDOR, documentos, payload minimizado e presença do prazo/status usados pelo indicador.

### C1b. Filtro da lista de projetos (18/11/2026; página Projetos desde a 5.3b-2)

**Desde a Fase 5.3b-2 (04/12/2026)** a lista com os filtros fica na página **Projetos** (`/portal/projetos`), com item próprio no menu do cliente entre Painel e Relatórios:
- O Painel mostra só os projetos em andamento (inclui os que vão começar), no cartão "Projetos em andamento", com "Ver todos" para a página Projetos.
- A página Projetos tem os filtros com contagem e o seletor de unidade. Cada projeto mostra a trilha, a etapa atual com quem está, o responsável da Múltiplus, o prazo com o semáforo e "Ver etapas e atualizações". **Desde 09/12/2026** esse botão abre o próprio cartão, como no protótipo `cliente/02-projetos`: a tabela de etapas (ou de entregas, com mais de 6) à esquerda e as "Atualizações da Múltiplus" à direita (uma coluna abaixo de 1024 px), e passa a "Ocultar detalhes". O primeiro projeto já vem aberto. Mostra as 10 atualizações mais recentes, inclusive os comentários marcados "Visível ao cliente", com "Ver todas as atualizações" quando há mais. O nome do projeto continua levando ao detalhe. O abrir e fechar é um `<details>`, sem JavaScript. O cartão do Painel não mudou: segue o protótipo `cliente/01-painel`, com a última atualização e o cartão inteiro como link. **Também desde 09/12/2026**, como no protótipo: a página tem o subtítulo com o nome da empresa e a contagem "N projetos" abaixo dos filtros, e a lista não tem título. Cada cartão mostra, abaixo do nome, só "Unidade · Responsável" (sem código, status e última atualização; a unidade padrão já se chama "Unidade principal" e não ganha o prefixo de novo), e a data vem como "Prazo <data>". Como o projeto não guarda a data de conclusão, o concluído também mostra "Prazo", com o selo "Concluído". O cartão não escreve "Todas as etapas foram concluídas". A tabela do cartão aberto é compacta: sem numeração, "Concluída" em texto verde, as etapas que ainda não começaram em cinza e a coluna "Entrega" com mais de 6. A tabela da página de detalhe não mudou. O menu do cliente ficou Painel, Projetos e Relatórios, no mesmo grupo e com o ícone de pasta em Projetos; antes, Projetos ficava fora do grupo, depois de Relatórios, e com o ícone do Painel. **Ainda em 09/12/2026**, para ficar como os protótipos `cliente/01` a `04`: o seletor de unidade e o botão "Gerar relatório" foram para a barra superior do Painel, de Projetos e de Relatórios (no detalhe do projeto e em Meu perfil a barra fica só com o menu). O seletor filtra assim que a unidade é escolhida, sem o "Aplicar", e mantém a situação e os parâmetros do relatório; no celular o botão fica só com o ícone e a logo sai da barra. Em Relatórios o botão leva até a prévia. No "Ver como o cliente" o seletor e o botão continuam no conteúdo, porque a barra é a da administração. O grupo do menu leva a razão social da empresa (antes, "Acompanhamento"), e o rodapé mostra "Cliente · <cargo>" quando o usuário tem cargo (Usuários → editar, "Cargo ou função"; o acesso criado pela ficha nasce sem cargo). O cartão do Painel e de Projetos não tem mais a barra verde de "% de tarefas", que duplicava a trilha; no Painel, o cartão ganhou a mesma linha "Unidade · Responsável" e o "Prazo", e a última atualização aparece sem rótulo e sem o texto "Ver etapas e atualizações →", como no protótipo.
- O endereço antigo do Painel com filtro (`/portal?situacao=…`) redireciona para `/portal/projetos` com a mesma situação e unidade. O caminho do detalhe passou a voltar para "Projetos".
- Lista comum ao Painel e a Projetos em `src/app/(painel)/portal/lista-projetos.tsx`; dados de `carregarProjetosPortal` (`src/lib/portal-cliente.ts`), que lê os responsáveis pela mesma função dos consultores. Cobertura em `portal-filtro-projetos.unit.test.ts`, `painel-cliente.integration.test.ts` e `tests/browser/painel-cliente.spec.ts`.

Até a 5.3b-2, a lista do painel (`/portal`) tinha os botões **Em andamento**, **Concluídos** e **Todos**, com contagem, como no protótipo `cliente/02-projetos`. "Em andamento" (o padrão) inclui o projeto que ainda vai começar; o cancelado só aparece em "Todos". O resumo acima da lista soma os projetos ativos da unidade escolhida. O filtro de situação vai na URL (`?situacao=concluidos` ou `?situacao=todos`) e só escolhe o que a lista mostra. `src/lib/portal-filtro-projetos.ts`, com teste unitário.

### C1c. Filtro de unidade (Fase 5.1)

O seletor começa em **Todas as unidades**. Escolher uma unidade limita projetos, totais, progresso e última movimentação no servidor. A situação preserva a unidade na URL e afeta a lista. Os filtros continuam selecionados ao voltar do detalhe. Cartões e detalhes exibem o nome da unidade quando o projeto tem vínculo. O cliente PF segue sem seletor.

A leitura usa o cadastro autorizado da sessão. As unidades retornam id e nome, e um identificador indisponível retorna um estado vazio. A visão **Todas as unidades** inclui os projetos antigos ainda sem vínculo. O resumo mensal segue por empresa. [Análise da 5.1](../analises/fase5-1-unidades-do-cliente.md)

### C2. Progresso e última atualização (RF-048/RF-049)

**Como funciona.**
- Projeto: tarefas concluídas sobre tarefas ativas não canceladas. Tarefa: subtarefas concluídas sobre subtarefas ativas não canceladas. Tarefa sem subtarefas ativas usa 0% ou 100% pelo próprio status. Sem itens elegíveis não há percentual. No portal, o indicador agregado do projeto é identificado como “Progresso”.
- A última movimentação agrega projeto, tarefa, subtarefa, comentário e documento ativo. Leitura não altera o horário; atividade em registro desativado fica fora.
- O percentual de conclusão também aparece nas telas internas de projeto e tarefa.

**Detalhes técnicos.**
- **Regra pura:** `calcularPercentualConclusao` e `calcularUltimaAtualizacaoProjeto` em `src/lib/regras-projetos-tarefas.ts`.
- **Agregações restritas:** `contar_subtarefas_portal`, `ultima_atualizacao_portal` e `responsavel_nome_portal`, funções `SECURITY DEFINER` que retornam somente os campos autorizados.
- **Sem SELECT de subtarefas para CLIENTE:** a política mantém bloqueado o conteúdo das linhas; o portal consulta apenas totais e concluídas.
- **Testes:** `tests/unit/projetos-tarefas.unit.test.ts` e `tests/integration/portal-cliente-sprint6.integration.test.ts`.

### C3. Bloqueio de acesso e alertas

**Como funciona.** O controle existente na ficha do cliente continua bloqueando o próximo request autenticado. Quando a preferência de evento CLIENTE é ligada, conclusão de projeto/tarefa e novo comentário do próprio projeto podem gerar e-mail ou aviso in-app; avisos de comentário não incluem o texto e apontam para o detalhe do portal. Desde a 5.3b-1, o aviso de comentário só vai ao cliente quando o comentário está marcado "Visível ao cliente". Todas as preferências CLIENTE começam desligadas.

**Detalhes técnicos.**
- Destinatários resolvidos pelo vínculo ativo entre usuário CLIENTE e cliente do projeto em `listarClientesAtivosDoProjeto` (`src/lib/notificacoes.ts`).
- O envio seleciona `/portal/[id]` para CLIENTE e mantém as rotas internas dos demais perfis.
- **Teste:** integração valida preferência desligada por padrão e que o envio habilitado inclui somente o cliente dono do projeto.

### C4. Horário da última movimentação

**Como funciona.** A última atualização dos projetos, no painel e no detalhe do portal, aparece na data e hora de Brasília. Sem movimentação, a mensagem existente é preservada.

**Detalhes técnicos.** As duas rotas `/portal` usam `formatarDataHoraBrasilia`; a função SQL e a agregação de atividade permanecem iguais. Datas de início e vencimento continuam como datas civis. Cobertura do formato e das viradas em `datas.unit.test.ts`; acesso continua coberto em `portal-cliente-sprint6.integration.test.ts`.

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L1 | CLIENTE ainda não tem página própria para a central de notificações in-app. | Preferência in-app pode gravar avisos que não ficam visíveis em uma caixa do cliente; e-mail funciona conforme a preferência. |
| L2 | Projetos existentes aguardam o mapa de CNPJs da Talita. | Esses projetos aparecem em **Todas as unidades** até a administração confirmar seus vínculos. |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-11 | este commit | Painel como o protótipo `cliente/01-painel`: subtítulo com a empresa, a unidade e "atualizado hoje às…", situação geral numa faixa com quadros coloridos, duas colunas a partir de 1100 px, "Precisa de vocês" com iniciais e o projeto na linha do responsável, linhas do tempo com ponto colorido e "com quem · projeto · unidade", consultores em lista. |
| 2026-12-09 | 2ffaa4c | Prévia do relatório: respiro entre o título de cada seção e o conteúdo, como no protótipo (a margem do título era zerada pelo `globals.css`; corrigido na raiz em de522f9, com o `mb-2` de volta). |
| 2026-12-09 | 09f8910 | Relatórios como o protótipo `cliente/03-relatorios`, na prévia e no PDF: cabeçalho sem a faixa escura, situação geral em 4 quadros, tabelas com cabeçalho cinza e "Com quem" em texto, responsável "Nome (Cargo)", entregas e vencimentos em lista curta, período com os dias, cartões da montagem com cabeçalho, ícone no "Baixar PDF". |
| 2026-12-09 | a31452b | Barra superior do cliente com o seletor de unidade e "Gerar relatório"; nome da empresa no grupo do menu; cargo no rodapé; cartão do Painel e de Projetos sem a barra de tarefas duplicada. |
| 2026-12-09 | b7ffe83 | Página Projetos mais perto do protótipo: subtítulo com a empresa, contagem, lista sem título, "Unidade · Responsável", "Prazo", tabela compacta; correção do menu do cliente (Projetos fora do grupo e com o ícone errado). |
| 2026-12-09 | e274029 | Página Projetos: "Ver etapas e atualizações" abre o cartão no lugar, com a tabela de etapas e as atualizações, como no protótipo; antes levava ao detalhe e o cartão mostrava só a última atualização. |
| 2026-12-05 | este commit | Fase 5.2b: pasta do Drive por unidade no Painel, em Meu perfil e no menu "Documentos" ([análise](../analises/fase5-2b-pasta-drive-por-unidade.md)). |
| 2026-12-04 | 34c4c44 | Fase 5.3c: "Protocolado" aparece ao cliente como "No órgão" na trilha, no Painel e no relatório, e o prazo vencido dele não conta como atraso para o cliente ([análise](../analises/fase5-3c-protocolado-no-orgao.md)). A equipe continua vendo o atraso. |
| 2026-12-04 | 4accd09 | Fase 5.5: o conteúdo das páginas do portal passou para `conteudo-*.tsx`, comum ao portal e ao "Ver como o cliente" da ficha (ver `clientes.md`, C11). Nada muda para o cliente. |
| 2026-12-04 | 7439422 | Fase 5.3b-2: página Projetos com os filtros; o Painel mostra só os projetos em andamento, com "Ver todos"; `/portal?situacao=` redireciona para a página nova. |
| 2026-12-04 | 8d006f9 | Fase 5.3b-1: situação geral, "Precisa de vocês", linha do tempo, consultores e responsável no Painel; seções 1 e 3 do relatório; aviso de comentário só do marcado. |
| 2026-12-04 | e83d18d | Fase 5.4: página Relatórios com prévia, PDF, impressão e resumos mensais; botão "Gerar relatório" no Painel. |
| 2026-12-04 | e13362d | Fase 5.3: trilha de etapas, tabela de etapas e atualizações da Múltiplus no Painel e no detalhe. |
| 2026-12-04 | 63a62d2 | Fase 5.2: pasta do Drive da empresa no menu, no Painel e em Meu perfil. |
| 2026-12-03 | c505c3f | Fase 5.1: filtrar lista e resumo do portal por unidade do cliente. |
| 2026-11-12 | este commit | Organizar o detalhe do projeto no portal |
| 2026-11-10 | este commit | Simplificar a apresentação dos cartões do portal, preservando dados e acesso |
| 2026-11-10 | este commit | Iniciar adaptação visual do acompanhamento do cliente |
| 2026-10-27 | este commit | Explicar autorização e consultas do portal do cliente no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-26 | este commit | Mostrar dias restantes para conclusão prevista nos cartões e no detalhe do portal ([análise](../analises/dias-restantes-portal-cliente.md)). |
| 2026-10-26 | este commit | Trocar o rótulo do indicador do projeto de “Conclusão” para “Progresso” no painel e no detalhe do portal, sem alterar os cálculos. |
| 2026-10-23 | este commit | Separar os cartões de tarefa, alinhar os dados em grade responsiva e mostrar progresso visual |
| 2026-10-23 | este commit | Identificar explicitamente os nomes de projeto e tarefa no portal |
| 2026-10-22 | este commit | Colorir etiquetas de status de projetos e tarefas no portal conforme a identidade visual |
| 2026-10-02 | `b81feaf` | Portal somente leitura, agregações de conclusão/atividade, políticas RLS e destinatários de notificação limitados ([análise](../analises/area-exclusiva-cliente-sprint-6.md)). |
| 2026-10-20 | este commit | Padronizar horários e referência de dia em Brasília ([análise](../analises/padronizacao-horarios-brasilia.md)) |
| 2026-11-18 | este commit | Filtro Em andamento, Concluídos e Todos na lista de projetos do portal |
| 2026-11-13 | este commit | Lista do portal vira Painel do cliente, com resumo de tarefas concluídas e projetos em linhas, sem ampliar os dados que o portal entrega |
| 2026-11-13 | este commit | Detalhe do projeto no portal refeito (resumo, tarefas e documentos), sem ampliar os dados entregues |
