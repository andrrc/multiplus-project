# Planejamento: diferenças restantes entre os protótipos e o sistema

- **Data:** 2026-11-17
- **Status:** em andamento (atualizado em 2026-12-25). Os itens marcados "Feito" já foram implementados; o resto segue como proposta.
- **Origem:** lista de diferenças que sobraram depois da migração visual de `telas-novas/` e da etapa 1 dos comprovantes ([interface](../funcionalidades/interface.md), [mapeamento](../mapeamento-telas-talita.md)).
- **Aviso:** a classificação de cada item é leitura da documentação e do schema, não de cada tela. Antes de começar um item, a análise dele confirma o que existe no código.

## Estado e próximos passos (atualizado em 2026-12-25)

**Interface (25/12/2026).** A confirmação de exclusão em [Etiquetas](../funcionalidades/subtarefas.md#s6-catálogo-de-etiquetas) fica abaixo da edição, sem cobrir as cores nem o botão Salvar. Em [Instruções do externo](../funcionalidades/instrucoes.md#modelos), o cursor de mão abrange o campo de arquivo habilitado e seu rótulo.

**Interface (24/12/2026).** A pedido da Talita, os botões habilitados e os fundos clicáveis que fecham janelas ou o menu lateral passaram a mostrar o cursor de mão. Veja o [padrão da interface](../funcionalidades/interface.md#cursor-dos-botões).

**Resumo em 05/12/2026.** As Fases 1 a 7 estão concluídas e publicadas, com as respostas da Talita de 04/12 aplicadas (5.2b, 5.3c
e o prestador de serviço, na Fase 4). O que falta depende de dados ou respostas dela: o levantamento das unidades e o vínculo dos
projetos existentes (5.1 e 5.2b), as pastas do Drive de cada cliente (5.2) e as três perguntas sobre prestadores
([análise](externo-prestador-de-servico.md), seção 7). O histórico de cada fase segue abaixo.

**Jornada de ponta a ponta (06/12/2026).** Com o planejamento concluído, a conferência de que tudo funciona para os quatro perfis virou um teste de navegador encadeado, `tests/browser/jornada-perfis.spec.ts` (administração monta cliente, prestador, projeto, equipe e tarefa com comprovante; interno comenta e confere; externo envia pelo celular; cliente vê no portal; rotas negadas e desativação), e um roteiro manual para o staging, [`roteiro-jornadas-por-perfil.md`](../roteiro-jornadas-por-perfil.md). Só teste e documentação: nenhuma regra mudou.

**Concluído.** Fase 1 inteira; da Fase 2, as etapas 2 e 3 (a etapa 3 saiu com a correção da conta da recorrência e com os três achados da revisão tratados). As respostas da Talita de 23/11 estão na seção 4.

**Concluída em 30/11/2026: etapa 4 da Fase 2** ([análise aprovada](comprovantes-etapa4-instrucoes-foto-mensagens.md)). As três entregas saíram em fila, porque cada uma reserva o schema e as migrations e só uma reserva por vez:

| Ordem | Tarefa | Agente | Situação |
|---|---|---|---|
| 1 | [4a, foto de exemplo](../tarefas/etapa4a-foto-exemplo.md) | Codex | **Integrada em 30/11/2026.** [Revisão cruzada](../tarefas/revisao-etapa4a-foto-exemplo.md): aprovada depois de dois testes acrescentados pelo Codex e da conferência em banco descartável (migration do zero). As jornadas de navegador oscilam por tempo no servidor de desenvolvimento, também em `staging` (veja `pendencias-antes-producao.md`). |
| 2 | [4b, página de Instruções](../tarefas/etapa4b-instrucoes.md) | Codex | **Integrada em 30/11/2026**, depois de [revisão cruzada](../tarefas/revisao-etapa4b-instrucoes.md) (quatro correções feitas pelo Codex) e do conserto do CI ([ci-minio](../tarefas/ci-minio.md)). Pendentes de validação com a Talita: o telefone do coordenador no WhatsApp, as duas afirmações sobre a diretoria (retiradas do texto) e a revisão jurídica do aviso de privacidade. |
| 3 | [4c, mensagens com a Múltiplus](../tarefas/etapa4c-mensagens.md) | Claude | **Integrada em 30/11/2026**, depois de [revisão cruzada](../tarefas/revisao-etapa4c-mensagens.md) em três rodadas (seis achados: cinco corrigidos e um decidido pelo usuário). Conversa imutável do externo com a Múltiplus por item, com RLS e função de envio; fechou a leitura de comentários (projeto, tarefa e subtarefa) pelo externo. Os dois trechos das Instruções ("Esta tarefa não é minha" e "Enviei a foto errada") foram revistos no mesmo dia e agora apontam para as mensagens; o trecho da régua de avisos fica na Fase 6. |

**Ainda não iniciadas, na ordem recomendada.** Cada uma começa por análise aprovada, antes do código:
1. **Fase 3**, permissões do colaborador interno: **entregas A, B e C feitas em 01/12/2026** (comentários da tarefa e do projeto, aba "Da equipe" e PDF do colaborador), com a [análise aprovada](fase3-permissoes-colaborador-interno.md). A **Fase 3b** (escrita do interno em tarefas) tem [análise aprovada em 01/12/2026](fase3b-escrita-do-colaborador-interno.md), com as respostas da Talita: **3b-1 (criar tarefa e subtarefa pelo "Novo" e duplicar tarefa) feita em 02/12/2026**; **3b-2 (editar, trocar status e cartão de histórico) e 3b-3 (cancelar com motivo, cascata e aviso) feitas em 02/12/2026**, o que fecha a Fase 3b. O "Cobrar" fica na Fase 4.
2. **Fase 4**, administração: **concluída em 03/12/2026** (histórico automático: 4a-1 e 4a-2 em 02/12; cobrar responsável: 4b-1 em 02/12; avisos com contexto: 4b-2 em 03/12; [empresa antes do perfil](fase4-empresa-antes-do-perfil.md) em 03/12). O botão "Cobrar responsável" dentro do aviso foi para a Fase 6.
3. **Fase 7**, status "A iniciar" de subtarefa: **concluída em 03/12/2026** ([análise aprovada](fase7-subtarefa-a-iniciar.md) com as cinco recomendações). A subtarefa nasce "A iniciar" e começa pelo botão "Começar", pelo primeiro comprovante ou pelo pedido de conclusão.
4. **Fase 6**, avisos e preferências: [análise aprovada em 03/12/2026](fase6-avisos-e-preferencias.md) com as sete recomendações. **6.1 (régua, atraso e escalada com "Cobrar responsável" no aviso) feita em 03/12/2026**; **6.3 ("Avisos que você recebe" e tabela única) implementada em 03/12/2026**. **6.4 (telefone editável) implementada em 03/12/2026**. **6.2 (resumo mensal por e-mail) publicada em 03/12/2026** (`292803b`). As quatro etapas da Fase 6 estão publicadas em `staging`.
5. **Fase 5**, portal do cliente. A [5.1 — Unidades do cliente](fase5-1-unidades-do-cliente.md) foi publicada em 03/12/2026 (`c505c3f`), e a exigência de unidade no banco saiu em 04/12/2026. A [5.2 — Pasta do Drive](fase5-2-pasta-do-drive.md) foi publicada em 04/12/2026 (`63a62d2`). A [5.3 — Etapas e atualizações](fase5-3-etapas-e-atualizacoes.md) foi publicada em 04/12/2026 (`e13362d`). A [5.4 — Relatórios](fase5-4-relatorios.md) foi publicada em 04/12/2026 (`e83d18d`). A [5.3b — Painel completo e Projetos](fase5-3b-painel-do-cliente.md) foi aprovada em 04/12/2026; a 5.3b-1 (blocos do Painel) foi publicada no mesmo dia (`8d006f9`) e a 5.3b-2 (página Projetos) também (`7439422`). A [5.5 — "Ver como o cliente"](fase5-5-ver-como-cliente.md), com análise de segurança própria, foi aprovada e implementada em 04/12/2026.

**Pendências que não são fase**
- **Banco de desenvolvimento:** `npm run db:migrate` no `multiplus_dev` para as migrations `20261124140000` e `20261124150000` (e a da 4a, depois de integrada). O Prisma não reaplica migration alterada, então quem aplicou a versão antiga da `20261124130000` precisa recriar as funções `item_do_pedido_prazo` e `cancelar_pedido_prazo_item_fechado` ou refazer o banco.
- **Docker Desktop** precisa estar ligado para qualquer teste de integração, de navegador e para as conferências em banco descartável.
- **Perguntas à Talita:** respondidas em 02/12/2026 (veja [decisões](../decisoes-desenvolvimento.md)): a cobrança mostra o nome de quem cobrou; só a administração cancela tarefa recorrente; o WhatsApp do coordenador usa o telefone cadastrado, com número de trabalho; a frase da diretoria vira "coordenação"; o impedimento aceito continua manual; o cliente verá na Fase 5 só conclusão de tarefa, status do projeto e novo documento. **Seguem abertas:** o contato geral da Múltiplus (ela preenche em Configurações), a política de privacidade (precisa ser elaborada) e a retenção do histórico de alterações.
- **Limpeza de ambiente:** worktrees e branches locais de tarefas já integradas (`codex/duplicar-projeto`, `codex/etapa3-pedido-prazo`, `codex/revisao-etapa2-prazo`, `claude/revisao-duplicar-projeto`, entre outras) e, se ainda existirem, as pastas deixadas no WSL (`wsl -d Ubuntu -- rm -rf /root/multiplus-worktrees`). Use `bash scripts/agentes/remover-worktree.sh` no Git Bash.
- **Arquivos soltos fora dos commits, por decisão do usuário** (ignorar): `.claude/`, `docs/analises/id-laudo-tecnico.md` e `public/logo-multiplus-bimi.svg`.
- **Antes de ir para produção:** [pendencias-antes-producao.md](../pendencias-antes-producao.md) (inclui a proteção de branch no GitHub, o backup das fotos, o aviso de privacidade e a atualização de segurança do Next).

## 1. Como organizar

Cada item entra em uma de quatro classes, que decidem o caminho dele:

| Classe | O que é | Caminho |
|---|---|---|
| **A** | Só muda a tela ou usa consultas e dados que já existem. Sem permissão nova. | Implementar direto, com teste, e registrar em `docs/funcionalidades/`. |
| **B** | Precisa de coluna, tabela ou migration nova, mas sem mudar quem vê o quê. | Análise curta em `docs/analises/`, aprovação, depois o fluxo de 8 passos. |
| **C** | Muda permissão, RLS, regra de prazo ou de aprovação. | Análise completa, aprovação do usuário antes de qualquer código, testes de RLS por perfil. |
| **D** | Depende de resposta ou decisão de produto da Talita. | Perguntar primeiro; depois cai em B ou C. |

Regras que valem para todas as fases (AGENTS.md): trabalhar na `staging`, um commit por tema, `typecheck`, `lint` e testes do módulo antes do push, atualizar a documentação do módulo no mesmo commit, e nada de campo criado só porque aparece no protótipo (os números do protótipo são ilustrativos).

## 2. Classificação dos itens

### Administradora

| Item | Classe | Observação |
|---|---|---|
| "Próxima ocorrência" da tarefa | **Feito em 18/11/2026** | Derivável da recorrência; a agenda já calcula a próxima ocorrência. |
| Concluir tarefa recorrente em **Editar tarefa** | **Feito em 22/12/2026** | Usa a mesma conclusão do detalhe. Salva a edição, a decisão de pedido pendente e a próxima ocorrência em uma transação. A configuração salva define a próxima data e, se a frequência ou o dia semanal mudar, as subtarefas mantêm sua distância em relação ao ciclo anterior. [Análise aprovada](conclusao-tarefa-recorrente-pela-edicao.md) |
| Texto de "Atribuição pendente" no cabeçalho | **Já existia** | O aviso aparece na tarefa; o protótipo não traz mais nada com esse nome. |
| Coluna de etiquetas nas subtarefas | **Feito em 18/11/2026** | Consulta com junção; conferir custo da consulta. |
| Texto do responsável com o papel dele | **Feito em 18/11/2026** | Consulta. |
| PDF de tarefas e subtarefas ignora o filtro de situação | **Feito em 18/11/2026** | Correção: a lista já tem `lista-tarefas.ts` compartilhado com o PDF. |
| Agenda: filtro por responsável | **Feito em 18/11/2026** | Mesmo padrão dos filtros de tarefas. |
| Agenda: Exportar PDF | **Feito em 18/11/2026** | Já existe infraestrutura de PDF (`pdfkit`). |
| Exportar PDF do projeto | **Feito em 18/11/2026** | Sem valor contratado no PDF, como na lista. |
| "Quem acessa este projeto" | **Feito em 18/11/2026** (só administração) | Lê atribuições e pessoas envolvidas. Se for aberto a outro perfil, vira C. |
| Avisos: contexto de cada aviso e ações diretas | B (**4b-2 feita em 03/12/2026**) | [Análise aprovada](fase4-avisos-com-contexto.md), com as seis recomendações: o aviso guarda só o alvo (`alvoTipo`, `alvoId`); "Cliente · Projeto" e o trecho do comentário (140 caracteres, só administração e interno) são lidos na hora sob a RLS de quem abre; "Ver comprovantes" no pedido pendente com arquivos (o externo vê "Abrir"); a caixa e o contador mostram os últimos 90 dias, sem apagar nada. O botão "Cobrar responsável" dentro do aviso ficou para a Fase 6, junto do aviso de item atrasado. |
| Faixa de atrasados de meses anteriores (é da agenda, não dos avisos) | **Feito em 23/11/2026** | Na agenda da administração e na do interno; "Ver atrasados" abre a lista. |
| Cobrar responsável | C (**4b-1 feita em 02/12/2026**; o botão dentro dos avisos fica para a Fase 6) | [Análise aprovada](fase4-cobrar-responsavel.md): aviso fixo ao responsável com conta, evento `COBRANCA` no histórico, limite de uma cobrança por item a cada 24 horas, administração cobra qualquer um e o interno só nos projetos dele. O botão dentro dos avisos vai com o aviso de item atrasado, na Fase 6 (decisão de 03/12/2026, na [4b-2](fase4-avisos-com-contexto.md)). |
| Histórico automático junto dos comentários | B (**4a-1 e 4a-2 feitas em 02/12/2026**) | [Análise aprovada](fase4-historico-automatico.md). A 4a-1 grava por gatilho no banco o que muda em projeto, tarefa e subtarefa (status, prazo, responsável, nome, descrição, desativar), com o autor da sessão ou "Sistema", e mostra o cartão no projeto e na tarefa. A 4a-2 junta histórico e comentários numa linha do tempo ("Comentários e histórico", filtro Tudo / Comentários / Histórico), com os eventos de conclusão, pedido de prazo e documento. |
| Duplicar projeto | **Feito em 23/11/2026** | Só a administração. Cria "Cópia de <nome>" no mesmo cliente, com as tarefas e subtarefas ativas em estado inicial, sem datas, responsáveis, recorrência, comprovantes enviados, pedidos, comentários, documentos, valor nem proposta. A numeração vem dos gatilhos existentes e não há migration nem aviso. A subtarefa nasce "Em andamento" até a Fase 7. |
| Usuários: "Último acesso" | **Feito em 18/11/2026** | Gravado no login, visível só à administração ([análise](ultimo-acesso-e-cadastro-incompleto.md)). A data é a do login, não a do último uso. |
| Usuários: lista única de clientes e externos e filtro por empresa | **Já existia** (16/11/2026); **empresa antes do perfil feita em 03/12/2026** | A lista mostra clientes e externos, com coluna Empresa e filtro por empresa. [Análise aprovada](fase4-empresa-antes-do-perfil.md) com as seis recomendações: a empresa do externo é o cliente da pessoa envolvida dele (sem coluna nova); o cadastro pede a empresa primeiro e ela limita perfis e tarefas; o externo só recebe tarefas da própria empresa, conferido no servidor e por gatilhos no banco; externo antigo aparece como "Sem empresa" e não recebe item novo até a empresa ser escolhida; o perfil Cliente continua nascendo na ficha; o "Criar acesso" da ficha abre o mesmo formulário. |
| Clientes: filtro "Cadastro incompleto" | **Feito em 18/11/2026** | Sem segmento ou sem cidade, como no protótipo. |
| Clientes: lista conferida com `06-clientes` (coluna "Pendências", "Com pendências", documento, cidade/UF, desativado esmaecido, celular) | **Feito em 10/12/2026** | A coluna "Pendências" conta tarefas e subtarefas atrasadas com a regra do antigo "Com atraso", sem migration. O portal "Bloqueado" com o bloqueio ao desativar o cliente foi **feito em 10/12/2026** ([análise aprovada](desativar-cliente-bloquear-acessos.md)). |
| Painel: conferido com `02-painel` (indicador "até dd/mm", linhas com tipo no título e responsável com ícone, "Enviado por X hoje, 14:20", dia "Quinta, 05/11", indicadores 2×2 no celular, duas colunas a partir de 1100 px, 10 vencimentos e "Ver todos na agenda", motivo obrigatório ao rejeitar) | **Feito em 11/12/2026** | Sem regra nova: o Rejeitar do Painel abre a mesma janela da página da tarefa. Ficaram como estão os selos do sistema ("Atrasado 12 dias", "Em 6 dias") e a barra de progresso verde. O "Exportar PDF" do Painel ficou de fora (função nova sem conteúdo definido). Os "X dias" passaram a ser o amarelo do semáforo nos dois painéis em 11/12/2026, como pede a especificação ([análise aprovada](painel-janela-vencimentos.md)). |
| Configurações: régua de avisos, escalonamento, resumo mensal | B/C | Mexe no agendador e nas notificações. Fase própria. |

### Colaborador interno

| Item | Classe | Observação |
|---|---|---|
| Revisão final do menu, do detalhe da tarefa e da Agenda | **Feito em 15/12/2026** | Menu nos grupos do protótipo, nome longo no rodapé, cobrança com destinatário elegível no detalhe da tarefa e bandeira e larguras do calendário do interno. |
| Anexo opcional ao concluir (Painel e Minhas tarefas) | **Feito em 15/12/2026** | [Anexos de apoio](interno-anexo-opcional-conclusao.md) nos pedidos de itens próprios que dispensam comprovante, com leitura restrita e prazo correndo normalmente. |
| Cobrar responsável em Avisos | **Feito em 15/12/2026** | [Cobrança nos Avisos](interno-cobranca-nos-avisos.md) com escalada para internos elegíveis do projeto inteiro, preferência própria e limite de uma cobrança por item a cada 24 horas, compartilhado com os demais atalhos. |
| Clientes do interno (`06-clientes`) | **Feito em 15/12/2026** | Prefixo do documento, Cidade/UF, retorno à lista com os filtros e quebras da lista e da ficha. [Pendências](clientes-interno-pendencias.md) pessoais na lista e resumo na ficha. [Pessoas da empresa](clientes-interno-pessoas-da-empresa.md) e [Ponto de contato](clientes-interno-ponto-de-contato.md) para quem tem atribuição ao projeto inteiro. |
| Aguardando outras pessoas (`01-painel`, `02-minhas-tarefas` e `03-meus-projetos`) | **Feito em 15/12/2026** | Inclui esperas por cliente e órgão, filtro nas duas abas, selo por projeto e o mesmo total de itens próprios abertos de Meus projetos no Painel. [Análise aprovada](interno-aguardando-outras-pessoas.md). |
| Subtarefas dentro da lista de tarefas | **Feito em 23/11/2026** | Consulta; RLS já limita ao escopo. |
| Filtro "Só subtarefas" | **Feito em 23/11/2026** | Depende do item anterior. |
| Contagem de "minhas pendências" por pessoa em Meus projetos | **Feito em 23/11/2026** | Conferir que não expõe dado de quem o interno não vê. |
| Detalhe do projeto do interno (`04-projeto`) | **Implementado em 14/12/2026** | Cabeçalho, resumo pessoal, abas e linhas de tarefas, descrição e registro. Inclui as regras aprovadas de [proposta comercial](projeto-interno-proposta.md), [divisão das pendências](projeto-interno-pendencias.md), [inclusão de documento](projeto-interno-adicionar-documento.md) e [consulta de quem acessa](projeto-interno-quem-acessa.md). |
| Detalhe da tarefa do interno (`05-tarefa`) | **Implementado em 14/12/2026** | Faixas dos pedidos que o interno pode decidir, status e Mais ações no topo, resumo com responsável e recorrência, subtarefas com sinais de prazo e de conversa, histórico de ocorrências e configuração lateral. A lista reduzida de [quem acessa a tarefa](tarefa-interno-quem-acessa.md) é exclusiva do interno atribuído ao projeto inteiro. |
| Cartões de Meus projetos do interno (`03-meus-projetos`) | **Feito em 14 e 15/12/2026** | Grade responsiva, anel pelo prazo, rótulos completos, mensagens de atribuição e de próxima entrega e contagem por projeto dos pedidos que o interno pode conferir. A [análise da aba Com atraso e da ordenação por minhas pendências](meus-projetos-atraso-e-ordenacao.md) vale para lista e PDF. O selo **Aguardando terceiros** conta as esperas do Painel naquele projeto. |
| Comentários no nível da tarefa | **Feito em 01/12/2026** | Fase 3: o banco já permitia o interno atribuído; entrou na tela da tarefa e do projeto. Achou e corrigiu o nome do autor de comentário de outra pessoa, que quebrava a tela do interno (função `nomes_dos_autores_de_comentarios`). |
| Abas "Minhas / Da equipe" | **Feito em 01/12/2026** | Fase 3: só leitura, com "Conferir"; a leitura já era permitida pela RLS, e a função `responsaveis_da_equipe` entrega só o nome do responsável. O "Cobrar" fica na Fase 4. |
| "Concluir" na linha | **Feito em 23/11/2026** | O protótipo não pede conclusão direta: o botão da linha é "Concluir e enviar para confirmação", e a administração continua confirmando (regra de 22/10/2026). É o atalho para o pedido que já existe; com comprovante exigido, leva ao envio. |
| "Exportar PDF" para o colaborador | **Feito em 01/12/2026** | Fase 3: Minhas tarefas (as duas abas), Meus projetos e o projeto, só com o que a tela mostra, sem valor nem proposta. |
| Painel alinhado ao protótipo `01-painel` | **Feito em 11/12/2026** (duas entregas) | Faixa da semana com barrinhas e filtro por dia, cartões com ícone, "Fazer agora" com tarefas e subtarefas, abas de prazo, Comentar e Concluir, e "Meus projetos" com anel e itens abertos. Na segunda: "Comprovantes para conferir" com Ver, Rejeitar e Confirmar (cartão "Para conferir" no lugar de Meus projetos), "Aguardando outras pessoas" com quem está e Cobrar, e "Menções e comentários". A ampliação das esperas saiu em 15/12/2026. |
| Minhas tarefas alinhada ao protótipo `02-minhas-tarefas` | **Feito em 11/12/2026** | Contagem nas abas, tipo em lista de seleção, rótulo TAREFA/SUBTAREFA, "em <tarefa>", progresso e recorrência. "Minhas" esconde concluídas e canceladas por padrão. Concluir abre uma janela com comentário opcional, também no Painel. "Da equipe" mostra responsável, papel, Conferir, Cobrar e Concluir nos itens próprios. Em 15/12/2026, o filtro de espera passou a valer nas duas abas. |
| Agenda alinhada ao protótipo `07-agenda` | **Implementado em 15/12/2026** | Calendário, lista, painel do dia e PDF incluem prazos de subtarefas e de projetos. Ocorrências usam a identidade do registro ou da série. A faixa abre os mesmos atrasos que conta. Visitas admitem horário em Brasília e preservam a categoria ao encerrar. [Análise aprovada](agenda-interno-prazos-e-visitas.md) |
| Avisos alinhados ao protótipo `08-avisos` | **Feito em 12/12/2026** | "Conferir" no pedido com comprovante; resposta ao pedido de conclusão com ícone verde ou vermelho, motivo em citação e o nome de quem decidiu (no lugar do "pela Talita" fixo); filtro de tipo só com os avisos do perfil; hora curta na linha do contexto; abrir o aviso marca como lido (nas duas caixas). Sem dado nem permissão novos. Mantidos a linha do tipo e o "Abrir registro" (Fase 4b-2). |
| Meu perfil alinhado ao protótipo `09-meu-perfil` | **Feito em 14/12/2026** | Empresa ao lado do selo e iniciais de 18 px. Até 900 px, campos em uma coluna, ajuda abaixo dos títulos e cliente abaixo da atribuição. |
| "Novo" com mais opções | C (**Fase 3b**) | **3b-1, 3b-2 e 3b-3 feitas (02/12/2026):** o interno cria tarefa e subtarefa pelo Novo, duplica, edita, troca o status e cancela com motivo (fecha a Fase 3b), conforme a [análise aprovada](fase3b-escrita-do-colaborador-interno.md). |

### Colaborador externo (etapas dos comprovantes)

| Item | Classe | Observação |
|---|---|---|
| Parar o prazo durante a conferência e pausa de prazo | **Feito em 23/11/2026** | Etapa 2 ([análise](comprovantes-etapa2-prazo.md)): o item com pedido pendente com comprovantes sai de atraso, de "vence em breve" e dos avisos e mostra "Enviado em dd/mm". A pausa do interno é a mesma regra (só vale com comprovante). Derivada do pedido, sem migration nem RLS nova; o portal não muda. |
| Pedido de prazo e impedimento | C | Etapa 3: quem decide, o que acontece com o prazo. |
| Mensagens, página de Instruções, foto de exemplo | B/C | Etapa 4: mensagens restritas exigem análise de permissão. |
| Barra inferior e prazo no topo do detalhe | **Feito em 17/12/2026** | Tarefas, Avisos, Instruções e Perfil ficam na barra inferior no celular. No detalhe do externo, o prazo, o selo, a exigência de comprovante e a recorrência ficam antes do formulário. |
| Avisos alinhados ao protótipo `02-avisos` | **Feito em 17/12/2026** | Confirmações em verde e devoluções em vermelho, com o motivo em citação. O aviso de subtarefa abre o item em foco após conferir a atribuição atual, inclusive para avisos antigos. A caixa do externo tem largura de 760 px, título clicável, ações sob o texto no celular e filtros para devoluções e confirmações. |
| Instruções alinhadas ao protótipo `03-instrucoes` | **Feito em 17/12/2026** | O texto explica a pausa durante a conferência e aponta para os canais do perfil. A página tem até 760 px, ícone nos modelos e sinais de abrir e fechar no FAQ. O horário de atendimento depende da definição do contato geral. |
| Meu perfil alinhado ao protótipo `04-meu-perfil` | **Feito em 17/12/2026** | Cartões de até 760 px, campos em uma coluna até 900 px, textos de avisos próprios do externo e confirmação de senha alterada no login. [Itens atribuídos a você](externo-perfil-itens-atribuidos.md) mostra tarefas e subtarefas próprias em aberto, com uma linha por série e atalho para os contatos das Instruções. |
| Subtarefas na lista do externo | **Feito em 17/12/2026** | [Cartão por item](externo-subtarefas-minhas-tarefas.md) com prazo, estado, contagem e abertura direta da subtarefa própria. |
| Permissão do externo para criar subtarefas | **Feito em 17/12/2026** | [Criação de subtarefas](externo-permissao-criar-subtarefas.md) reservada à administração e ao interno atribuído ao projeto. A regra vale no servidor e no banco e preserva os registros existentes. |
| Links de subtarefa após o login | **Feito em 21/12/2026** | O login preserva os parâmetros e a âncora de um destino do sistema, como o foco da subtarefa de um aviso de e-mail. |
| Escopo do detalhe do item | **Aguardando aprovação** | [Análise](externo-escopo-detalhe-item.md) propõe restringir o detalhe aos itens próprios e decidir o destino dos links antigos conforme os vínculos da conta. |

### Cliente (portal)

| Item | Classe | Observação |
|---|---|---|
| Filtro "Em andamento / Concluídos" na lista de projetos | **Feito em 18/11/2026** | Filtro por status que o portal já entrega. |
| Trilha de etapas e atualizações da Múltiplus | B/D | **Feito em 04/12/2026** ([5.3](fase5-3-etapas-e-atualizacoes.md), seção 8): etapas = tarefas na ordem; atualizações = eventos automáticos e comentários marcados. |
| Unidades do cliente e seletor de unidade | B/D | [Implementação da 5.1](fase5-1-unidades-do-cliente.md#8-implementação-de-03122026). Unidade é um CNPJ do cliente, vinculado ao projeto. O preenchimento do legado depende do mapa da Talita. |
| Drive do cliente | **Feito em 04/12/2026** | [5.2](fase5-2-pasta-do-drive.md): link da pasta por empresa, sem integração com a API do Google. |
| Relatórios e "Gerar relatório" (PDF, histórico) | B/C | Dependem de unidades e do que o cliente pode ver. Nunca expor comentário interno nem valor. |
| Painel do cliente conferido com `cliente/01-painel` (subtítulo, situação geral em faixa, duas colunas, "Precisa de vocês", linhas do tempo, consultores) | **Feito em 11/12/2026** | Só visual e textos com dados que o portal já entrega. Escolhas aprovadas: subtítulo do protótipo; o projeto continua em "Precisa de vocês", no fim da linha do responsável; em "Próximos 90 dias", "com quem · projeto · unidade" no lugar do selo. As correções de regra do cartão do projeto (etapa atual, "A iniciar" com etapas concluídas) seguem em aberto. |
| "Ver como cliente" | C | Representação de usuário: risco de segurança alto; precisa de análise própria e registro. |

### Todos os perfis

| Item | Classe | Observação |
|---|---|---|
| Telefone editável pelo próprio usuário (**feito em 03/12/2026**) | C | Os quatro perfis podem editar ou remover o próprio telefone com a máscara e a validação do cadastro. |
| Tabela "Avisos que você recebe" (**feita em 03/12/2026**) | B/C | Meu perfil mostra em modo de leitura os canais configurados pela administração para o perfil. |
| Abertura de avisos entre as interfaces (**feita em 22/12/2026**) | A | A caixa e o aviso em tempo real usam a mesma abertura de aviso no servidor, com leitura e resolução do destino. A jornada confere o foco da subtarefa e o retorno à caixa após perder a atribuição. [Análise](consistencia-entre-perfis.md#como-a-diferença-aparece-nos-avisos) |
| Confirmação da troca de senha (**feita em 22/12/2026**) | A | Os quatro perfis recebem a mesma confirmação no login quando alteram a própria senha em Meu perfil. [Análise](consistencia-entre-perfis.md#o-que-a-primeira-revisão-encontrou) |
| Status "A iniciar" de subtarefa (**feito em 03/12/2026**) | C | Muda o enum, o progresso, o semáforo e os testes. `StatusSubtarefa` hoje tem só Em andamento, Concluído e Cancelado. Ao entrar, revisar a cópia de projeto (a subtarefa copiada passa a nascer "A iniciar"), `solicitar_conclusao` (só aceita subtarefa `EM_ANDAMENTO`), `idsDeClientesComAtraso` e `contarMinhasPendencias`. |

## 3. Fases propostas

Ordem pensada para entregar valor sem decisão primeiro, deixar as regras de prazo juntas e adiar o que depende da Talita.

### Fase 0: decisões (em paralelo, sem código)
- Cobrar as respostas pendentes da Talita sobre os comprovantes (perguntas 1, 2, 4, 5 e 6 da [análise](comprovantes-colaborador-externo.md)).
- Levar à Talita as perguntas novas da seção 4.
- Entregável: análise dos comprovantes atualizada e uma lista de decisões por item da classe D.

### Fase 1: acabamentos de classe A (sem decisão nova)
**Andamento (23/11/2026): Fase 1 concluída.** Em 18/11 saíram os itens da administração e do portal; em 23/11, a faixa de atrasados de meses anteriores (que é da agenda), as subtarefas na lista do interno com "Só subtarefas", o "Concluir" na linha e as minhas pendências em Meus projetos. A próxima fase é a 2, que começa pela análise da etapa 2 dos comprovantes.

Itens: "Próxima ocorrência", "Atribuição pendente", etiquetas e papel do responsável, correção do filtro no PDF, filtro por responsável e PDF na agenda, PDF do projeto, "Quem acessa" (só administração), faixa de atrasados de meses anteriores, subtarefas na lista de tarefas do interno com "Só subtarefas", contagem de pendências por pessoa, filtro Em andamento/Concluídos do portal.
- Separar em 3 ou 4 commits por tela (tarefa, listas, agenda e PDFs, interno, portal).
- Cada commit leva teste e a atualização de `docs/funcionalidades/`.
- Estimativa: a fase mais rápida; cada tela é pequena.

### Fase 2: regras de prazo e comprovantes (etapas 2, 3 e 4)
**Andamento (23/11/2026): etapa 2 concluída.** A análise foi aprovada no mesmo dia, com a devolução mantendo o prazo original (confirmada pela Talita), e a implementação saiu sem migration, com a função única `src/lib/prazo-em-conferencia.ts` ([tarefa](../tarefas/etapa2-prazo.md)). Faltam as etapas 3 (pedido de prazo e impedimento) e 4 (Instruções, foto de exemplo e mensagens). **Pendência da etapa 2:** quem lê o pedido mas não lê os arquivos (novo responsável depois de reatribuição, segundo externo atribuído, interno responsável sem atribuição ao projeto) ainda vê o item em conferência como atrasado. Decidido em 23/11/2026 que deve ver a pausa; a correção é a tarefa [pausa-prazo-visibilidade](../tarefas/pausa-prazo-visibilidade.md), com [análise aprovada](pausa-prazo-visibilidade-pedido.md) (coluna no pedido, migration).

**Etapa 3 (24/11/2026): concluída.** Pedido de prazo e impedimento, com a tabela `pedidos_prazo` escrita só por funções, o interno atribuído ao projeto decidindo por caminho delegado limitado ao campo `prazo` e nenhuma regra de prazo reescrita ([análise](comprovantes-etapa3-pedido-prazo-impedimento.md), [tarefa](../tarefas/etapa3-pedido-prazo.md), [revisão cruzada](../tarefas/revisao-etapa3-pedido-prazo.md)). O efeito automático do impedimento aceito ficou fora, a pedido futuro da Talita. Para a etapa 3 funcionar em recorrência mensal, foi corrigida antes a conta de `calcularProximaOcorrencia` (um prazo prorrogado para outro mês pulava um ciclo). **Achados da revisão, decididos em 24/11/2026 (recomendações aceitas):** (1) as subtarefas copiadas para a próxima ocorrência de uma tarefa prorrogada saem com a data deslocada, porque `concluir_tarefa` mede a distância pelo prazo vigente e não pela data da série; vai ser corrigido medindo pela data da série, a [análise](subtarefas-da-recorrencia-prorrogada.md) foi aprovada e implementada (migration `20261124150000_concluir_tarefa_data_da_serie`); (2) só o autor retira o pedido (corrigido, com migration); (3) a aprovação com o item em conferência fica como está. **Etapa 4 (24/11/2026): análise aprovada** ([análise](comprovantes-etapa4-instrucoes-foto-mensagens.md)): foto de exemplo, página de Instruções de uso e mensagens com a Múltiplus, em três entregas em sequência (tarefas [4a](../tarefas/etapa4a-foto-exemplo.md), [4b](../tarefas/etapa4b-instrucoes.md) e [4c](../tarefas/etapa4c-mensagens.md)). Achado: o externo hoje lê os comentários da equipe nas tarefas dele, contra a especificação; a 4c fecha essa leitura. **4a e 4b integradas em 30/11/2026**; falta a 4c.

Itens: parar o prazo durante a conferência, pausa de prazo, pedido de prazo e impedimento, Instruções, foto de exemplo e mensagens.
- Segue a ordem já definida na análise dos comprovantes: etapa 2 (com análise própria da regra de prazo), depois 3 e 4.
- Depende das respostas da Fase 0.
- Risco principal: a etapa 2 atravessa semáforo, atrasos, agenda, portal e avisos; os testes existentes de semáforo e de atraso precisam continuar valendo.

### Fase 3: permissões do colaborador interno
Itens: abas "Minhas / Da equipe", Exportar PDF do colaborador, "Novo" com mais opções, "Concluir" na linha (atalho para o pedido de conclusão, sem mudar a regra de aprovação), comentários no nível da tarefa.
- Uma análise de permissão para o conjunto, com a tabela de quem vê e faz o quê, como em `restricao-externo-e-agenda-interno.md`.
- Testes de RLS para o perfil permitido e o negado.

### Fase 4: administração (dado novo)
Itens: histórico automático, cobrar responsável, avisos com contexto e ações diretas, duplicar projeto e escolha da empresa antes do perfil no cadastro de usuário. ("Cadastro incompleto" e "Último acesso" foram feitos em 18/11/2026, e "Duplicar projeto" em 23/11/2026.)
- Começar pelo histórico automático, porque avisos com contexto e outros itens podem reaproveitá-lo.
- Usuários com empresa exige modelo definido antes (classe D). **Feito em 03/12/2026** ([análise](fase4-empresa-antes-do-perfil.md)); com ele, a Fase 4 está concluída.
- **Prestador de serviço implementado em 05/12/2026** ([análise](externo-prestador-de-servico.md), seção 8): resposta da Talita de 04/12 (existe externo que não é funcionário do cliente). O externo é de um cliente ou de um prestador; o de prestador recebe tarefas de qualquer cliente. Cadastro de prestadores em Configurações e "+ Novo prestador" no cadastro do usuário. Tem migration. Perguntas à Talita na seção 7 da análise, sem bloquear.

### Fase 5: portal do cliente
Itens: unidades e seletor, Drive, trilha de etapas e atualizações, Relatórios e "Gerar relatório", "Ver como cliente".
- **5.1 publicada em 03/12/2026** ([Unidades do cliente](fase5-1-unidades-do-cliente.md), `c505c3f`). Cadastro de unidades por CNPJ e filtro de projetos no portal. A exigência de unidade no banco (migration separada) saiu em 04/12/2026. O vínculo dos projetos existentes espera o mapa da Talita.
- **5.2 implementada em 04/12/2026** ([Pasta do Drive](fase5-2-pasta-do-drive.md), seção 8): um link de pasta por empresa, cadastrado na ficha e mostrado no menu "Documentos ↗", no Painel e em Meu perfil do cliente. Publicada em 04/12/2026 (`63a62d2`); falta a Talita cadastrar a pasta de cada cliente.
- **5.3 implementada em 04/12/2026** ([Etapas e atualizações](fase5-3-etapas-e-atualizacoes.md), seção 8). Trilha de etapas com o selo de com quem está cada uma, tabela de etapas e atualizações (eventos automáticos e comentários marcados "Visível ao cliente"), no Painel e no detalhe do portal. A marcação aparece no formulário de comentário do projeto e da tarefa, e a administração pode retirar do portal. Publicada em 04/12/2026 (`e13362d`). Os demais blocos do Painel ficam para uma 5.3b, com análise própria.
- **5.4 publicada em 04/12/2026** ([Relatórios](fase5-4-relatorios.md), seção 8, `e83d18d`): página Relatórios do cliente com montagem, prévia A4, PDF no servidor, impressão e histórico dos resumos mensais. Sai com as seções Projetos e etapas, Entregas do período e Próximos vencimentos; Situação geral e Pendências da empresa entram com a 5.3b. Sem migration.
- Maior fase e a que mais depende da Talita. Fazer uma análise única do portal, com a regra de o cliente nunca ver comentário interno, valor nem comprovante.
- **5.3b publicada** ([Painel completo e Projetos](fase5-3b-painel-do-cliente.md), 04/12/2026): situação geral, "Precisa de vocês", próximos 90 dias, feito em 30 dias, consultores, página Projetos e as seções 1 e 3 do relatório. Tem migration (funções do portal). Aprovada em 04/12/2026 (1a a 8a), em duas entregas. **5.3b-1 publicada em 04/12/2026** (`8d006f9`, seção 7 da análise): blocos do Painel, seções 1 e 3 do relatório e o aviso de comentário só do marcado. **5.3b-2 publicada em 04/12/2026** (`7439422`, seção 8): página Projetos com os filtros, Painel só com os em andamento e redirecionamento do endereço antigo, sem migration. **Ajuste em 09/12/2026:** na página Projetos, "Ver etapas e atualizações" passou a abrir o cartão no lugar (tabela de etapas e atualizações da Múltiplus), como no protótipo `cliente/02-projetos`, em vez de levar ao detalhe; o André achou a diferença ao conferir o comentário marcado "Visível ao cliente". No mesmo dia, depois de comparar a página inteira com o protótipo, entraram o subtítulo com a empresa, a contagem, a lista sem título, a linha "Unidade · Responsável", o "Prazo" na data e a tabela compacta, e foi corrigido o menu do cliente (Projetos fora do grupo). Por fim, a pedido do André, o seletor de unidade e o "Gerar relatório" foram para a barra superior do cliente, o grupo do menu passou a ter o nome da empresa, o rodapé mostra o cargo e o cartão do Painel e de Projetos perdeu a barra de tarefas duplicada. Em seguida a página Relatórios seguiu o protótipo `cliente/03-relatorios`, na prévia e no PDF (aprovado pelo André, itens 1 a 8): cabeçalho da folha sem a faixa escura, situação geral em quatro quadros, tabelas de projetos e pendências como no protótipo, listas curtas de entregas e vencimentos, período com os dias e cartões da montagem com cabeçalho.
- **Ajuste em 10/12/2026 (administração, listas de Projetos e Tarefas):** tela `03-listas-projetos-tarefas` alinhada. Tarefas: "2/6 subtarefas" e "Recorrente: mensal" em toda linha, sem o seletor de tarefa, projeto com o cliente no seletor. Projetos: concluídos e cancelados ocultos por padrão ("Mostrar concluídos e cancelados", com "Mostrar desativados" ao lado), ordem por prazo e cabeçalhos ordenáveis, larguras das colunas. Nas duas: ícone no "Exportar PDF", altura das linhas e área útil de 1216 px (vale para todo o painel). Sem migration.
- **Ajuste em 10/12/2026 (administração, detalhe da tarefa):** tela `05-tarefa` alinhada (menu "Mais ações", faixa do pedido de conclusão, ícone e selos das subtarefas, ocorrências anteriores, "Quem acessa esta tarefa"). "Documentos de apoio" e "Duplicar tarefa" pela administração implementados no mesmo dia, após a aprovação da análise [tarefa-documentos-e-duplicar](tarefa-documentos-e-duplicar.md) (tem migration). Próxima tela: `03-listas-projetos-tarefas`. Depois, a faixa de resumo ficou mais compacta: colunas nas proporções do protótipo (também na faixa do projeto, `04-projeto`), "Cobrar responsável" como link ao lado do rótulo e "Não recorrente" sem destaque.
- **Ajuste em 09/12/2026 (administração, detalhe do projeto):** resto da tela `04-projeto` alinhado (abas Abertas/Concluídas/Todas, linha da tarefa com colunas, documentos, comentários, histórico em linha, "Quem acessa"). Parcelas do valor e "Criado por" implementados em 10/12/2026, após a aprovação da análise [projeto-parcelas-e-criado-por](projeto-parcelas-e-criado-por.md).
- **Ajuste em 09/12/2026 (administração):** no detalhe do projeto, Exportar PDF, Duplicar e Desativar foram para o menu "Mais ações" (três pontos), como no protótipo `sistema-gestao-multiplus/04-projeto`, apontado pelo André. Só apresentação.
- **5.2b implementada em 05/12/2026** ([Pasta do Drive por unidade](fase5-2b-pasta-drive-por-unidade.md)): resposta da Talita ("uma por unidade"); cada unidade pode ter pasta própria, e a da empresa vale para as demais. Tem migration. Falta o levantamento das unidades para a administração cadastrar as pastas.
- **5.3c publicada** (`34c4c44`, ["Protocolado" no órgão](fase5-3c-protocolado-no-orgao.md), 04/12/2026): resposta da Talita; o cliente vê o protocolado como "No órgão", e o prazo vencido dele não conta como atraso no portal. Sem migration.
- **5.5 publicada** (`4accd09`, ["Ver como o cliente"](fase5-5-ver-como-cliente.md), 04/12/2026): prévia somente leitura do portal da empresa pela ficha, sem trocar a sessão, com registro de cada visualização. Tem migration (tabela de registro). Aprovada (1a a 6a) e implementada em 04/12/2026 (seção 8 da análise).

### Fase 6: avisos e preferências
Itens: régua de avisos, escalonamento, resumo mensal, "Avisos que você recebe", telefone editável e o aviso de item atrasado para a administração, com o botão "Cobrar responsável" dentro do aviso (adiado da 4b-2 em 03/12/2026). **6.1 feita em 03/12/2026** ([análise](fase6-avisos-e-preferencias.md), seção 10): primeiro aviso e véspera também para subtarefas, atraso a cada N dias, escalada única à administração com o botão de cobrar, cartão em Configurações e cron de hora em hora (a linha da VPS precisa ser trocada).
- **6.3 feita em 03/12/2026** ([análise](fase6-avisos-e-preferencias.md), seção 10). A administração configura os canais em uma tabela com um único botão de salvar. Cada pessoa consulta os avisos do próprio perfil em Meu perfil. As caixas de avisos oferecem um atalho para as preferências.
- **6.4 feita em 03/12/2026** ([análise](fase6-avisos-e-preferencias.md), seção 10). Todos os perfis podem editar ou remover o próprio telefone em Meu perfil. A administração e os internos veem a dica de número de trabalho.
- **6.2 feita em 03/12/2026** ([análise](fase6-avisos-e-preferencias.md), seção 10). O resumo por e-mail roda no primeiro dia útil, usa dados visíveis no portal e guarda o conteúdo por empresa e mês. A tela de histórico e o PDF entram em Relatórios na Fase 5.
- Mexe no agendador de avisos e nas notificações em tempo real. Reaproveitar as análises `agendador-avisos-prazo` e `controle-total-notificacoes`.

### Fase 7: status "A iniciar" de subtarefa
Item isolado porque muda o enum e vários cálculos (progresso, semáforo, painéis). A Talita confirmou que precisa (23/11/2026). **Concluída em 03/12/2026** ([análise](fase7-subtarefa-a-iniciar.md), seção 10): a subtarefa nasce "A iniciar" em todos os caminhos, inclusive na cópia de projeto e na recorrência; as existentes ficaram "Em andamento". Falta só a Talita confirmar quem começa (pergunta do PDF de previsão); a recomendação implementada é o responsável, com o botão "Começar".

## 4. Perguntas para a Talita

1. ~~**Último acesso**~~ — decidido e feito em 18/11/2026 (você).
2. ~~**Cadastro incompleto**~~ — decidido e feito em 18/11/2026: sem segmento ou sem cidade.
3. ~~**Duplicar projeto**~~ — respondido em 2026-11-23: copia as tarefas e as subtarefas com status "A iniciar", sem datas e sem comprovantes enviados.
4. ~~**Colaborador "Da equipe"**~~ — respondido em 2026-11-23: sim, como no protótipo `colaborador-interno/02-minhas-tarefas` (aba com tudo o que está aberto nos projetos dele, só leitura, com "Conferir" nos comprovantes de externos e "Cobrar" no externo atrasado). **Muda permissão de leitura: precisa de análise aprovada antes do código (Fase 3).**
5. ~~**Concluir direto**~~ — o protótipo já responde: o interno continua enviando para confirmação.
6. ~~**Unidades do cliente**~~ — respondido em 2026-11-23: **unidade é o CNPJ** e **cada projeto pertence a um CNPJ** do cliente. Hoje o cliente tem um único CNPJ ou CPF, então isto pede dado novo (CNPJs do cliente e o vínculo do projeto) e análise antes do código (Fase 5).
7. ~~**Drive**~~ — respondido em 2026-11-23: o link da pasta fica na ficha do cliente, preenchido pela administração, e aparece no portal.
8. ~~**Trilha de etapas**~~ — respondido em 2026-11-23: as etapas são as tarefas do projeto, na ordem; projeto com mais de 6 tarefas mostra "X de Y entregas concluídas"; o cliente só vê comentários marcados "Visível ao cliente".
9. ~~**Relatórios**~~ — respondido em 2026-11-23: período (mês atual, mês anterior, trimestre ou ano), unidade e as 5 seções do protótipo; **o resumo mensal por e-mail entra agora** (1º dia útil, com histórico), e não depois.
10. ~~**Régua de avisos e escalonamento**~~ — respondido em 2026-11-23: **a administração recebe a escalada**; o escalonamento ao cliente fica desligado por padrão. A escalada acontece **depois de 3 dias de atraso** (recomendação aceita em 2026-11-23; o protótipo repete o aviso de atraso a cada 3 dias).
11. ~~**Subtarefa "A iniciar"**~~ — respondido em 2026-11-23: incluir o status.

### Respostas de 2026-11-23 aos comprovantes

- **O prazo para de contar durante a conferência:** sim, só quando o pedido tem comprovante (etapa 2).
- **Guarda das fotos:** sempre; não há limpeza automática. Falta definir backup e espaço em disco (ver [pendências antes da produção](../pendencias-antes-producao.md)).
- **Pedido de prazo e impedimento:** decide o coordenador do item, a administração ou o interno do projeto (etapa 3).
- **Regras já implementadas da etapa 1:** confirmadas em 2026-11-23 (tipos de arquivo, até 20 arquivos de 10 MB por envio e devolução com motivo obrigatório).
- **Devolução na etapa 2:** o prazo volta com a data original, sem somar os dias da conferência (confirmado pela Talita em 2026-11-23, [análise](comprovantes-etapa2-prazo.md)).

## 5. Riscos e dependências

- **Prazo:** a etapa 2 (inclusive a pausa do interno) foi feita em 23/11/2026, com a função única `src/lib/prazo-em-conferencia.ts`. O "A iniciar" da subtarefa (Fase 7) e a régua de avisos (Fase 6.1) a reaproveitaram; a régua cobre tarefas e subtarefas e tem o aviso de prazo vencido.
- **RLS:** todo item que amplia leitura (Da equipe, Quem acessa, Relatórios) exige testar o perfil negado. Itens de portal têm risco de vazar dado interno.
- **Migrations:** o timestamp de cada migration nova precisa ser posterior à última da `origin/staging`; migration publicada é imutável.
- **Dependência de respostas:** as Fases 2, 4, 5 e 6 só andam depois da Fase 0.
- **Ordem sugerida:** 0 e 1 em paralelo; depois 2; depois 3 e 4; por último 5, 6 e 7.
