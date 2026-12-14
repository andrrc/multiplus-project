# Proposta comercial no detalhe do projeto

**Aprovada por André em 14/12/2026.**

## O que pode chegar ao interno

A seção 3.1 da especificação do interno reserva à administração o número e o documento da proposta. O gatilho de histórico grava uma alteração do número como evento de edição do projeto, com os valores anterior e novo. A política de leitura permite ao interno atribuído ler eventos do projeto. A linha do tempo apresenta esses dois valores. Assim, retirar o número do cabeçalho ou selecionar menos campos na consulta do detalhe resolve apenas parte da exposição. O achado vem do código e das migrations versionadas.

O cadastro de documentos armazena nome e link. Falta uma classificação que distinga a proposta de um documento operacional, inclusive entre os documentos gerais de cliente e de apoio de tarefa. Uma busca por “proposta” no nome deixaria passar arquivos renomeados. O Drive também tem controles de acesso próprios.

## Decisão recomendada em duas etapas

1. **Histórico.** Restringir na RLS os eventos comerciais à administração. Identificar novos eventos por um tipo ou campo estruturado. Para os eventos antigos de edição de projeto, cobrir o formato gravado pelo gatilho nos campos anterior e novo. Preservar o registro imutável para a auditoria da administração. Filtrar antes da contagem, ordenação e paginação do histórico. Conferir o detalhe, o PDF, a busca e os outros leitores de projetos que entregam resultados ao colaborador.
2. **Documentos.** Distinguir no cadastro documento operacional, comercial e pendente de revisão. A administração classifica. Recomenda-se deixar os registros existentes pendentes de revisão em lote por cliente ou projeto. Durante a revisão, somente a administração vê os links pendentes. Isso pode ocultar temporariamente documentos legítimos da equipe e do portal. A alternativa é concluir a revisão antes de ativar a política. Em ambas, a administração preserva o acesso integral e os demais perfis continuam sujeitos ao seu escopo normal para documentos operacionais.

Aplicar a classificação na leitura do banco e nos eventos de documento da linha do tempo, que também podem mostrar o nome. Nos convites, notificações e PDFs que mencionem documentos, usar a mesma visibilidade. A mudança controla o conteúdo distribuído pelo sistema. Revisar à parte as permissões de compartilhamento dos arquivos no Drive.

## Como verificar

Criar em teste um projeto com proposta antiga e nova, um documento operacional, uma proposta com nome genérico e um documento legado sem classificação. A administração deve ver o histórico integral. Para interno do projeto, interno com acesso por item, externo e cliente, conferir o que sai da consulta restrita, das páginas, dos contadores e do PDF. A ausência dos valores e links deve persistir em eventos anteriores à migration. Um projeto alheio deve continuar fora do alcance.

**Decisão de 14/12/2026.** O histórico fica restrito à administração. Os documentos existentes começam pendentes e a administração os classifica em lote. Durante a revisão, só a administração vê esses registros.

Fontes: [especificação do interno](../../telas-novas/colaborador-interno/00-especificacao-colaborador-interno.md), [histórico automático](../../prisma/migrations/20261202180000_historico_automatico/migration.sql), [leitura da linha do tempo](../../src/lib/linha-do-tempo.ts) e [modelo de documentos](../../prisma/schema.prisma).
