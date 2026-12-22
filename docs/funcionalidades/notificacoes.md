# Notificações

- **Última revisão:** 2026-12-03.
- **Requisitos:** RF-007, RF-022, RF-023, RF-050.
- **Módulos relacionados:** Tarefas, Projetos, Comentários.

## Visão geral

O sistema avisa sobre acontecimentos importantes **dentro do sistema** (central de
notificações) e **por e-mail**. A Administradora escolhe quais eventos cada perfil recebe
e por qual canal, e define com quantos dias de antecedência o prazo de uma tarefa é
avisado.

### Eventos e padrão de cada perfil

| Evento | Quando acontece | ADMIN | ADMIN_INTERNO e ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Prazo próximo | Primeiro aviso ao entrar na antecedência e lembrete na véspera, para tarefa e subtarefa (régua da Fase 6.1) | Quando é a responsável ou não há responsável com conta | O responsável com conta | Não |
| Resumo mensal | Primeiro dia útil de cada mês | Cópia opcional por e-mail, desligada por padrão | Não | E-mail para contas ativas, ligado por padrão |
| Prazo vencido | Atraso: 1º dia e a cada N dias ao responsável; escalada única à administração depois de N dias (Fase 6.1) | Atraso, quando é a responsável ou não há responsável com conta; escalada, com "Cobrar responsável" | O responsável com conta | Nunca |
| Solicitação de conclusão | Colaborador pede conclusão ou recebe a decisão de Talita | Pedido recebido, se habilitado | Resultado do próprio pedido, se habilitado | Não |
| Tarefa concluída | Uma tarefa é confirmada como concluída | Somente Talita, se a preferência ADMIN estiver habilitada | Não | Cliente vinculado, se a preferência CLIENTE estiver habilitada |
| Projeto concluído | O projeto é marcado como concluído | Somente Talita, se a preferência ADMIN estiver habilitada | Não | Cliente vinculado, se a preferência CLIENTE estiver habilitada |
| Novo comentário | Alguém comenta em registro acessível | Conforme acesso e preferência | Conforme acesso e preferência | Cliente vinculado recebe aviso sem conteúdo, se habilitado, só de comentário marcado "Visível ao cliente" (desde a 5.3b-1) |
| Atribuição recebida | Nova atribuição de projeto, tarefa ou subtarefa | Sim | Sim | Não |
| Pedido de prazo recebido | Externo envia pedido de prazo ou impedimento | Administração ativa | Interno ativo atribuído ao projeto | Não |
| Pedido de prazo respondido | Coordenador aprova ou recusa | Não | Externo que enviou o pedido | Não |
| Mensagem no item | O externo escreve ou a equipe responde na conversa do item | Administração ativa, quando o externo escreve | Interno atribuído ao projeto, quando o externo escreve; o externo dono da conversa, quando a equipe responde | Não |

| Cobrança | Alguém cobra o responsável por um item (Fase 4b-1) | O responsável com conta, quando é administração | O responsável com conta, quando é interno ou externo | Não |
| Atraso na equipe | Um item aberto de outro responsável com conta atinge o marco de escalada da régua | Não | Interno ativo atribuído ao projeto inteiro | Não |

O aviso de **cobrança** (`COBRANCA`) leva só o item, o prazo e quem cobrou, nunca texto livre, e vai apenas ao responsável cobrado (nunca ao cliente nem a quem cobrou). Sistema e e-mail ligados por padrão para todos os perfis, editáveis nas preferências. A administração abre em `/tarefas/<id>` e os demais em `/minhas-tarefas/<id>` (com `?subtarefa=` quando é uma subtarefa). Ver [Cobrar responsável](tarefas.md#cobrar-responsável-fase-4b-1).

**Atraso na equipe (`ATRASO_NA_EQUIPE`, 15/12/2026).** A régua envia uma vez por item, prazo e
destinatário, no marco de escalada configurado e a partir da ativação. A preferência do interno
começa com Sistema ligado e E-mail desligado. A caixa consulta o título e o contexto com a
atribuição atual ao projeto. Sem essa atribuição, resta o aviso genérico. **Cobrar responsável**
usa a mesma regra de uma cobrança por item a cada 24 horas e marca o aviso como lido quando o
banco registra a cobrança. Se o item é prorrogado, encerrado ou entra em conferência, a ação
sai do aviso daquele prazo. [Análise aprovada](../analises/interno-cobranca-nos-avisos.md)

O aviso de **mensagem no item** (`MENSAGEM_ITEM`) leva só o item e o link, **nunca o texto da mensagem**, e não vai ao autor. A chave de envio é por mensagem e destinatário, então reenviar não duplica, e o cliente nunca recebe. A administração abre em `/tarefas/<id>` e os demais em `/minhas-tarefas/<id>`, na âncora da conversa.

Os dois eventos de pedido de prazo têm e-mail e aviso no sistema habilitados inicialmente
para os quatro perfis. O envio segue os destinatários da tabela. Cada evento usa uma chave
por pedido e destinatário, inclusive quando só o e-mail está habilitado.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Ver a central de notificações | Sim | Sim, em `/minhas-notificacoes` | Sim, em `/minhas-notificacoes` | Não |
| Consultar os avisos do próprio perfil em Meu perfil | Sim | Sim | Sim | Sim, por e-mail |
| Configurar preferências por perfil e limites do semáforo | Sim | Não | Não | Não |

---

## Funcionalidades

As caixas de notificações são apresentadas como **Avisos** no menu e no título, mantendo as rotas, os dados e as ações existentes.


### N1. Central de notificações

**Como funciona.**
- **Lista:** avisos recentes, com um ponto azul nas não lidas, o link "Abrir registro",
  "Marcar como lida" e "Marcar todas como lidas".
- **Sino:** ADMIN, ADMIN_INTERNO e ADMIN_EXTERNO acessam a própria caixa pelo menu. Para
  ADMIN, o sino mostra também o contador de não lidas e abre `/notificacoes`. Não há prévia
  suspensa. Avisos in-app novos aparecem como toast no canto inferior direito; ao entrar no
  painel, um toast resume a quantidade de não lidas. **Abrir a central não marca nada como lido** (desde 16/11/2026): a pessoa
  marca um aviso, ou todos com "Marcar todos como lidos", e pode desfazer com "Marcar como não lido". O contador do sino só baixa quando ela marca.
- **Contexto de cada aviso (Fase 4b-2, desde 03/12/2026):** abaixo do título, "Cliente · Projeto"; nos avisos de comentário e menção, o trecho do comentário (até 140 caracteres, só para administração e interno);
  no pedido de conclusão ainda pendente com arquivos, o botão passa a se chamar "Ver comprovantes" (mesmo destino). O externo vê o botão como "Abrir". Tudo é lido na hora, com o acesso de quem abre a caixa:
  quem perde o acesso ao item deixa de ver os nomes. A caixa mostra só os **últimos 90 dias**, com uma nota na página; nada é apagado e o histórico de cada registro continua inteiro.
- **Caixa alinhada ao protótipo `colaborador-interno/08-avisos` (desde 12/12/2026, nas duas caixas):**
  - no pedido pendente com arquivos, o interno vê "Conferir" (a administração continua com "Ver comprovantes");
  - a resposta ao pedido de conclusão tem ícone próprio: verde quando confirmada, vermelho quando não. Na recusa, o motivo
    aparece em citação, lido do pedido na hora (só quem lê o pedido pelo RLS o vê), e sai do fim da mensagem;
  - a mensagem da resposta diz quem decidiu ("<nome> confirmou a conclusão de …", "<nome> não confirmou …"), pelo
    `decididoPorNome` do pedido, no lugar do "pela Talita" fixo. Os avisos antigos mantêm o texto gravado;
  - o seletor "Tipo de aviso" lista só os tipos que o perfil recebe na caixa, e um `tipo` de fora na URL é ignorado;
  - contexto e hora curta na mesma linha: hora em Hoje e Ontem ("14:20"), dia em Esta semana ("qua, 09/12") e data em
    Anteriores ("29/11", com o ano quando é outro). A data e a hora completas ficam no título da hora;
  - **abrir um aviso o marca como lido**: o botão passa pela rota `GET /api/avisos/<id>/abrir`, que marca só o aviso da
    própria conta e redireciona ao endereço gravado, se for um caminho do sistema (senão, à caixa). Abrir a central continua
    sem marcar nada.
- Em telas estreitas, o texto do aviso e a data ocupam linhas próprias quando necessário.
- O atalho "Preferências" abre Configurações para ADMIN e o quadro "Avisos que você recebe" em Meu perfil para os colaboradores.
- **Caixa do colaborador externo (`02-avisos`, 17/12/2026).** O título e o botão "Abrir" levam ao mesmo destino e marcam o aviso como lido. A caixa tem até 760 px e as ações ficam abaixo do texto em telas estreitas. O filtro separa "Devoluções para correção" de "Conclusões confirmadas", incluindo conclusões sem comprovante. "Resultados de conclusão" reúne os dois e mantém o funcionamento dos links já filtrados.
- A confirmação é verde e a devolução é vermelha, com o motivo em citação quando o pedido permite a leitura. O reconhecimento inclui decisões já gravadas com o destinatário na chave. No aviso de subtarefa, a caixa abre o item em foco, a conversa ou o pedido de prazo. Se o externo perdeu a atribuição à subtarefa, volta à caixa com o aviso marcado como lido.

**Detalhes técnicos.**
- **Rotas:** `/notificacoes` para ADMIN e `/minhas-notificacoes` para ADMIN_INTERNO e
  ADMIN_EXTERNO. Cada rota aparece no menu do perfil correspondente.
- **Menu:** o sino e contador de não lidas (99+ quando ultrapassa 99) são compartilhados
  entre desktop e mobile. O contador é consultado no servidor ao carregar o painel; a caixa
  completa continua exibindo as 50 notificações mais recentes dos últimos 90 dias (o contador também só conta essa janela).
- **Funções:** `listarNotificacoes` (últimas 50 dos últimos 90 dias, já com contexto), `contarNotificacoesNaoLidas`,
  `marcarNotificacaoLida` e `marcarTodasNotificacoesLidas`.
- **Alvo do aviso:** as colunas `alvoTipo` (PROJETO, TAREFA ou SUBTAREFA) e `alvoId` guardam só o id do item (sem chave estrangeira); os disparos passam `alvo` em `DadosEvento`. Os avisos anteriores à 4b-2 ficam sem alvo e sem linha de contexto. A CHECK `notificacoes_alvo_completo` exige os dois ou nenhum.
- **Contexto:** `anexarContexto` (em `src/lib/notificacoes.ts`) resolve subtarefa → tarefa → projeto → cliente em consultas em lote, na transação de quem lê; linha ausente é ignorada. Regras puras (janela, trecho, linha de contexto, rótulo do botão, resultado da conclusão pela `dedupeKey`, motivo fora da mensagem e destino seguro) em `src/lib/avisos-contexto.ts`; hora curta (`quandoDoAviso`) em `src/lib/avisos-agrupamento.ts`; tipos do filtro por perfil em `src/lib/avisos-filtro.ts`.
- `abrirNotificacao` lê e marca o aviso na transação da própria conta. Para o externo, um aviso de subtarefa usa o alvo gravado para verificar a atribuição e encontrar a tarefa atual sob RLS, mesmo se o endereço antigo apontava apenas à tarefa principal. A rota `src/app/api/avisos/[id]/abrir/route.ts` responde 303 com `Location` relativo. Sem sessão, envia ao login.

### N7. Toasts em tempo real

**Como funciona.** Notificações in-app novas aparecem sem recarregar o painel. Cada cartão
mostra título, mensagem, horário, ícone por tipo, botão de fechar e barra de seis segundos.
O relógio pausa quando o cartão recebe o mouse ou foco. No máximo três cartões aparecem ao
mesmo tempo; os seguintes entram na fila. O resumo de entrada abre a central. Clicar num
aviso individual usa a mesma abertura da caixa. Marca somente aquele aviso como lido e
resolve o destino no servidor, inclusive o foco de uma subtarefa para o externo e o alvo
atual de um aviso de atraso na equipe. Se o destino estiver indisponível, abre a central.
Abrir a central não altera a leitura. Em múltiplas abas, cada aba ativa recebe os avisos e
sincroniza leituras.

**Detalhes técnicos.** O evento `NOTIFY` do PostgreSQL é disparado depois do commit por
trigger em `notificacoes`, com apenas id, usuário, estado de leitura e horário. A rota
`/api/notificacoes/stream` mantém SSE autenticado no runtime Node, filtra sinais pela sessão
e busca somente campos da notificação própria sob RLS. Cursor SSE recupera avisos não lidos
da janela recente depois de reconexão. A rota fecha a conexão ao desconectar ou invalidar a
sessão. Estilos derivados: tarefa/projeto concluído (sucesso), prazo e solicitação (aviso),
comentário e atribuição (informação); o estilo erro fica disponível sem evento atual.
`ToastNotifications` é compartilhado pelo layout do painel. O clique em um aviso individual
mantém a conexão em tempo real ao navegar pelo painel. Abrir pela caixa ou em outra aba usa
`/api/avisos/[id]/abrir`. Os caminhos chamam `destinoAoAbrirAviso` no servidor. O resumo é único por sessão e
reinicia quando uma nova autenticação começa. A central não marca avisos como lidos ao ser
aberta. Em desenvolvimento, ADMIN pode usar “Gerar toasts de demonstração” na central para
mostrar os quatro estilos na aba atual. Os exemplos são temporários no navegador, não entram
no banco e não alteram contador, e-mail ou SSE. Cada clique substitui os exemplos anteriores.
O controle não aparece em produção e deve ser removido antes do lançamento na VPS.
Cobertura em `notificacoes-toasts.unit.test.ts`,
`notificacoes-realtime.integration.test.ts` e `tests/browser/notificacoes.spec.ts`.

### N5. Configuração global do semáforo

**Como funciona.** O vermelho é reservado ao prazo vencido. O ADMIN configura um único limite, "Amarelo até (dias)": do dia do prazo até esse limite o indicador fica âmbar, e acima dele, verde. A configuração se aplica a projetos, tarefas e subtarefas. Padrão: 5 dias corridos; sábados, domingos e feriados contam.

A configuração visual é independente do prazo de antecedência dos e-mails. `diasAntecedenciaPadrao` e o job de notificações de prazo permanecem preservados.

**Detalhes técnicos.** Singleton `ConfiguracaoSemaforo` em `configuracoes_semaforo`, com RLS permitindo leitura autenticada e atualização somente por ADMIN. Consulta/validação em `src/lib/semaforo.ts`, editor em `/notificacoes`. Migration `20260929100000_configuracao_semaforo`.



### N2. Preferências por perfil e canal (RF-022)

**Como funciona.** Em Configurações → Notificações por perfil, a administração escolhe os canais de cada aviso em uma tabela com um único botão de salvar. Cada aviso vira um bloco com os quatro perfis em telas estreitas. Onde o aviso é incompatível com o perfil, a tabela mostra "Não se aplica". A escolha vale para todas as pessoas ativas daquele perfil.

Em **Meu perfil → Avisos que você recebe**, cada pessoa consulta os canais configurados para o próprio perfil. O cliente vê o e-mail, pois ainda não tem caixa de avisos (L2). Para editar o telefone de contato, use **Meu perfil → Meus dados**. Ver [Usuários](usuarios.md#u5-meu-perfil-rf-042).

Menções e confirmações em comentários seguem os perfis e canais de “Novo comentário”.
Quando alguém recebe uma atribuição de projeto, tarefa ou subtarefa, o evento “Atribuição
recebida” é enviado pelos canais configurados para o perfil da pessoa. O evento
“Solicitação de conclusão” avisa ADMIN sobre pedidos novos e o solicitante sobre a decisão.
Os pedidos usam a fila em `/subtarefas`; somente a aprovação gera também o aviso de tarefa
concluída.

**Detalhes técnicos.**
- **Tabela:** `PreferenciaNotificacao`, com uma linha por perfil e evento. A RLS permite ler as linhas do próprio perfil. A administração lê e altera todas.
- **Lista de avisos por perfil:** `src/lib/avisos-por-perfil.ts`, usada pela tabela, pelo quadro de leitura, pelo envio e pelas menções.
- **Gravação e leitura:** `atualizarPreferenciasNotificacao` grava os pares aplicáveis em uma transação. `listarAvisosQueVoceRecebe` lê os canais do perfil da sessão.
- **Testes:** `notificacoes-rf022.integration.test.ts` cobre canais, menções e atribuições. A etapa 6.3 tem testes unitários e de integração em `avisos-por-perfil`, uma jornada no navegador e um smoke no módulo de Administração e Acesso.
- **Falhas:** erro de e-mail não bloqueia a ação que gerou o aviso.
- **Audiência:** `dispararEventoNotificacao` exige `usuarioIds`; lista vazia não envia. Comentários usam usuários ativos com acesso ao alvo. Eventos de conclusão direcionam somente à conta ADMIN da Talita e não notificam o executor. Preferências por perfil/canal continuam valendo.
- **Aprovação:** `CONCLUSAO_SOLICITADA` usa preferências independentes para os canais; pedidos são enviados aos ADMIN ativos, e decisões ao solicitante. Quando o pedido é de um colaborador externo (envio de comprovante), o colaborador interno atribuído ao projeto recebe o aviso com link para a tarefa; a mensagem informa o número de comprovantes e, na devolução, o motivo. `TAREFA_CONCLUIDA` só é disparado depois da aprovação.
- **Apresentação do e-mail:** notificações e menções usam o mesmo cartão institucional dos
  convites de acesso, com logo pública, conteúdo alinhado à esquerda, botão verde e rodapé.
  O botão de ação usa o texto “Abrir no sistema”.
  O remetente é identificado como “SGA Múltiplus Ambiental”; o endereço vem de
  `EMAIL_FROM` ou do padrão em `src/lib/email.ts`.
  Links de e-mail são absolutos com base em `AUTH_URL` e ajustados à rota que cada perfil
  pode abrir. Notificações in-app antigas conservam a rota que já tinham gravada.
  O evento de atribuição também cobre atribuições de subtarefas. Concluir uma subtarefa não
  dispara e-mail atualmente; não existe evento `SUBTAREFA_CONCLUIDA`.

### N3. Régua de avisos de prazo (RF-007, Fase 6.1)

**Como funciona.** Uma vez por dia, a partir do horário escolhido (07:00, 08:00 ou 09:00 de Brasília), a rotina olha cada
tarefa e subtarefa aberta com prazo:
- **primeiro aviso** quando o item entra na antecedência (a da tarefa ou a padrão; a subtarefa usa a da tarefa dela);
- **lembrete na véspera**, se ligado (sem ele, a véspera ainda conta como janela do primeiro aviso);
- nada no dia do prazo;
- **aviso de atraso** (`PRAZO_VENCIDO`) ao responsável no 1º dia de atraso e a cada N dias;
- **escalada** à administração, uma vez por prazo, quando o atraso passa de N dias e quem responde é uma conta fora da
  administração. O aviso de escalada traz o botão **"Cobrar responsável"** enquanto o item estiver aberto.

Cada aviso sai uma vez (chave por item, prazo e marco); prorrogar o prazo recomeça a régua. Item em conferência, fechado,
desativado, de projeto ou cliente desativado, e subtarefa de tarefa fechada ficam fora. Sem responsável com conta, os avisos
vão à administração. Na primeira execução, as escaladas viram um aviso só ("N itens atrasados há mais de N dias").

**Configuração.** Configurações → Prazos e avisos → "Avisos de prazo", só a administração. "Escalonar ao cliente" aparece
desligado até o portal do cliente (Fase 5). As Instruções do externo citam os valores configurados.

**Detalhes técnicos.** Regras puras em `src/lib/regua-prazo.ts`; rotina `dispararReguaDePrazo` em `src/lib/notificacoes.ts`;
cron de hora em hora em `GET /api/jobs/notificacoes-prazo`, que responde `AGUARDANDO` fora do horário ou depois do sucesso do
dia. Testes: `regua-prazo.unit.test.ts`, `regua-de-avisos.integration.test.ts`, `notificacoes-rf022.integration.test.ts`,
`prazo-em-conferencia.integration.test.ts` e o navegador `regua-de-avisos.spec.ts`. [Análise](../analises/fase6-avisos-e-preferencias.md), seção 10.

### N8. Resumo mensal por e-mail (Fase 6.2)

O cron envia às contas ativas do cliente no primeiro dia útil do mês, a partir do horário configurado. O e-mail reúne projetos visíveis no portal e seu progresso, entregas concluídas no mês anterior com data registrada e os vencimentos dos próximos 30 dias de projetos e tarefas abertos. A administração controla o envio e a cópia administrativa em **Configurações → Notificações por perfil**.

O sistema guarda o conteúdo em `resumos_mensais`, com uma linha por empresa e mês. A entrega a cada conta tem registro próprio. Falhas são tentadas novamente no mesmo dia útil e o resumo usa o mesmo conteúdo em cada tentativa. A administração pode consultar todos os registros e cada cliente ativo pode consultar no banco os resumos enviados da própria empresa. Relatórios e PDF entram na Fase 5. [Análise da Fase 6](../analises/fase6-avisos-e-preferencias.md#62-resumo-mensal-por-e-mail-03122026)

### N4. Conclusão de tarefa e projeto (RF-023)

**Como funciona.** Concluir uma tarefa ou marcar um projeto como concluído gera um aviso
conforme as preferências.

**Detalhes técnicos.**
- **Disparo:** acontece nas actions de `src/app/(painel)/projetos/actions.ts`.
- **Deduplicação:** usa `dedupeKey`, uma por registro e momento da conclusão.
- **Teste:** `notificacoes-email.unit.test.ts`, que cobre a renderização, o escape do
  conteúdo e o link interno.

**Detalhes técnicos do job de prazo.** A rota exige `CRON_SECRET` em bearer; o deploy valida
e entrega o segredo ao container. `ops/disparar-notificacoes-prazo.sh` pode ser agendado
após o deploy. A observabilidade grava tentativa/estado e, no sucesso, tarefas processadas,
e-mails enviados e notificações in-app criadas. `RegistroEnvioPrazo` impede repetição por
item, prazo, marco da régua e destinatário, e não é acessível pela role `multiplus_app`.

---

### N6. Horários e dia dos avisos em Brasília

**Como funciona.** Avisos recentes e últimas execuções mostram data e hora de Brasília. A janela dos avisos e a contagem de um envio por dia só viram à meia-noite de Brasília.

**Detalhes técnicos.** `formatarDataHoraBrasilia` formata os instantes; `dispararReguaDePrazo` usa `dataDeHojeEmSaoPaulo` para a janela e `calcularDiasRestantes` para os marcos; o horário do envio usa a hora de Brasília (`horaEmSaoPaulo`). Não altera destinatários, preferências, datas dos vencimentos ou agenda de execução. Cobertura em `datas.unit.test.ts` e `notificacoes-rf022.integration.test.ts`.

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L1 | O código do agendador e o script estão prontos, mas a linha de cron ainda precisa ser instalada na VPS pelo usuário. Desde a Fase 6.1 ela é de hora em hora (`0 * * * *`); quem instalou a antiga (`0 8 * * *`) precisa trocá-la. | Avisos não serão disparados automaticamente até a ativação e confirmação da primeira execução. Ver [procedimento](../../ops/README.md#avisos-diários-de-prazo) e L1 em `tarefas.md`. |
| L2 | CLIENTE ainda não tem uma caixa própria para notificações in-app. | Se o canal in-app for ligado para CLIENTE, o aviso é gravado, mas não aparece numa página do cliente; e-mail permanece funcional. |
| L3 | O botão local de demonstração é temporário e continua no código até a revisão pré-produção. | Não aparece quando `NODE_ENV=production`; remover botão, evento e amostras antes do lançamento da VPS. |
| L4 | A caixa de avisos segue o protótipo `10-avisos` só no visual (13/11/2026). | O botão "Cobrar responsável" dentro do aviso de escalada veio na Fase 6.1 (03/12/2026). Desde a Fase 6.3, o atalho "Preferências" leva a Configurações ou a Meu perfil, conforme o perfil. "Marcar como não lido", "Ver comprovantes", o contexto de cada aviso e a janela de 90 dias foram feitos até a 4b-2. |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-22 | este commit | Caixa e aviso em tempo real compartilham a abertura do aviso, com leitura e resolução de destino no servidor. A jornada do externo cobre o foco da subtarefa e o retorno à caixa após perder a atribuição. |
| 2026-12-12 | este commit | Caixa de avisos alinhada ao protótipo `colaborador-interno/08-avisos`: "Conferir" para o interno, ícone e motivo da resposta ao pedido de conclusão, nome de quem decidiu na mensagem, tipos do filtro por perfil, hora curta e abrir o aviso marca como lido. Sem dado nem permissão novos. |
| 2026-12-10 | este commit | Nenhum e-mail sai para endereços `.invalid` (domínio reservado dos usuários dos cenários de teste); o aviso no sino continua. |
| 2026-12-04 | 8d006f9 | Fase 5.3b-1: o aviso de novo comentário só vai ao cliente quando o comentário está marcado "Visível ao cliente". |
| 2026-12-03 | este commit | Fase 6.2. Resumo mensal por e-mail, preferências por perfil, histórico por empresa e entrega por conta. |
| 2026-12-03 | este commit | Fase 6.3. Tabela única em Configurações, "Avisos que você recebe" em Meu perfil, atalho nas caixas de avisos e leitura das preferências do próprio perfil sob RLS. |
| 2026-12-03 | este commit | Régua de avisos de prazo (Fase 6.1): primeiro aviso e véspera também para subtarefas, evento `PRAZO_VENCIDO` (atraso a cada N dias e escalada à administração com "Cobrar responsável"), cartão "Avisos de prazo" em Configurações, horário do envio e cron de hora em hora (migrations `20261203190000_prazo_vencido_enum` e `20261203200000_regua_de_avisos`; [análise](../analises/fase6-avisos-e-preferencias.md)) |
| 2026-12-03 | este commit | Avisos com contexto (Fase 4b-2): alvo do aviso (`alvoTipo`, `alvoId`, migration `20261203120000_avisos_com_contexto`), "Cliente · Projeto" e trecho do comentário lidos na hora sob o acesso de quem abre, "Ver comprovantes" nos pedidos pendentes com arquivos, "Abrir" para o externo e caixa dos últimos 90 dias ([análise](../analises/fase4-avisos-com-contexto.md)) |
| 2026-12-02 | este commit | Novo evento `COBRANCA` (Fase 4b-1): aviso fixo ao responsável cobrado, sistema e e-mail ligados por padrão |
| 2026-11-23 | este commit | O aviso de prazo próximo não vale para tarefa em conferência de um envio com comprovante (etapa 2) |
| 2026-11-16 | este commit | Botão "Marcar como não lido" nos avisos já lidos (`marcarNotificacaoNaoLida`, só da própria conta) |
| 2026-11-16 | este commit | Abrir a central deixa de marcar todos os avisos como lidos; o sinal em tempo real passa a informar a operação (migration `20261116120000_notificacao_operacao_no_sinal`), para um aviso marcado como não lido voltar à caixa e ao contador sem abrir toast |
| 2026-11-16 | este commit | Textos de leitura no masculino, como no protótipo: "Marcar todos como lidos" e "Marcar como lido" |
| 2026-11-12 | este commit | Ajustar o destaque de avisos não lidos |
| 2026-11-10 | este commit | Iniciar adaptação visual das caixas de avisos |
| 2026-11-03 | este commit | Acrescentar botão local de demonstração dos quatro estilos de toast, sem gravar notificações ([análise](../analises/gerador-toasts-teste.md)) |
| 2026-11-03 | este commit | Exibir toasts de notificações em tempo real por SSE, resumo de entrada e leitura sincronizada ao abrir a central ([análise](../analises/toast-notifications-realtime.md)) |
| 2026-11-03 | este commit | Exibir sino e contador para ADMIN com acesso à caixa existente; prévia e aviso automático cancelados após revisão ([análise](../analises/caixa-notificacoes-popup.md)) |
| 2026-10-28 | este commit | Padronizar as preferências: controles em uma linha e disposição orientada pela largura do cartão |
| 2026-10-28 | este commit | Adaptar a central de notificações a telas estreitas e permitir que mensagens e controles longos quebrem sem estourar o conteúdo |
| 2026-10-27 | este commit | Adicionar sino e contador de não lidas da própria conta ao menu de colaboradores, mantendo a caixa e a audiência existentes ([análise](../analises/central-notificacoes-colaboradores.md)) |
| 2026-10-27 | este commit | Explicar os fluxos de notificações, mensagens e jobs no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-23 | este commit | Ajustar o texto do botão para “Abrir no sistema” e direcionar links de e-mail para a rota autorizada de cada perfil; notificações in-app antigas permanecem como estavam ([análise](../analises/guarda-clientes-subtarefa-colaborador-links-email.md)) |
| 2026-10-22 | este commit | Atualizar o nome do remetente compartilhado para “SGA Múltiplus Ambiental”, preservando o endereço ([análise](../analises/nome-remetente-email.md)) |
| 2026-10-22 | este commit | Evento configurável de solicitação/decisão de conclusão, caixa de notificações para colaboradores e aviso de tarefa concluída somente após aprovação ([análise](../analises/aprovacao-conclusao-tarefas-subtarefas.md)) |
| 2026-10-15 | `75498a1` | Registrar a limitação L4: o aviso de prazo próximo ainda usa "hoje" em UTC, enquanto semáforo e atraso passaram ao horário de Brasília ([análise](../analises/atraso-fuso-e-lista-subtarefas-sem-fundo.md)) |
| 2026-10-15 | `9f3a725` | Semáforo: vermelho só para prazo vencido, âmbar até o limite configurável (padrão 5 dias) e cancelado em cinza ([análise](../analises/semaforo-vermelho-so-atrasado.md)) |
| 2026-10-15 | `035aa9a` | Limites do semáforo passam a valer em dias corridos ([análise](../analises/semaforo-dias-corridos.md)) |
| 2026-10-08 | `fd8d21f` | Alinhar notificações e menções ao layout institucional dos convites de acesso |
| 2026-10-08 | `20dd992` | Fixture temporal do RF-022 garante que o job processe tarefa e exercite o retorno HTTP 500 ([análise](../analises/fixture-temporal-notificacoes-rf022.md)) |
| 2026-10-02 | `b81feaf` | Preferências CLIENTE começam desligadas; conclusões e comentários podem avisar somente clientes vinculados, com link do próprio portal ([análise](../analises/area-exclusiva-cliente-sprint-6.md)) |
| 2026-10-01 | `2154bb3` | Aplicar antecedência por tarefa, deduplicar canais, medir execuções e preparar cron diário ([análise](../analises/agendador-avisos-prazo.md)) |
| 2026-10-01 | 83f7524 | Lista obrigatória de destinatários, conclusão somente para Talita e audiência por acesso ([análise](../analises/notificacao-comentario-com-acesso.md)) |
| 2026-09-30 | 011bc10 | Corrigir a documentação do disparo de atribuição recebida |
| 2026-09-30 | ce3b73f | Preferências controlam menções, confirmações do autor e avisos de novas atribuições ([análise](../analises/controle-total-notificacoes.md)) |
| 2026-09-29 | `f2ebb80` | Semáforo configurável compartilhado entre projetos, tarefas e subtarefas ([análise](../analises/semaforo-prazos-projetos-tarefas.md)) |
| 2026-09-17 | `5827166` | Healthcheck e CI (base para o job) |
| 2026-09-17 | `022fec0`, `d6ed6d1`, `dc16183` | Disparo de notificações, templates de e-mail e central de notificações (Sprint 4B) |
| 2026-09-18 | `a567583` | Correção do modelo de preferências |
| 2026-10-20 | este commit | Padronizar horários e referência de dia em Brasília ([análise](../analises/padronizacao-horarios-brasilia.md)) |
| 2026-11-13 | este commit | Caixa de avisos no padrão do protótipo: avisos agrupados por período (Hoje, Ontem, Esta semana, Anteriores), ícone por tipo, filtros Todos/Não lidos e por tipo |
