# Análise da etapa 5.4 — Relatórios do cliente e "Gerar relatório"

- **Data** — 04/12/2026.
- **Status** — André aprovou as recomendações 1a a 6a em 04/12/2026. Implementada em 04/12/2026 (seção 8).
- **Referências:**
  - Especificação do cliente, seções 4 e 5.3, e item 6 da seção 7 (`telas-novas/cliente/00-especificacao-cliente.md`).
  - Protótipo `cliente/03-relatorios.html`.
  - Resposta da Talita de 23/11/2026 (pergunta 9 do planejamento).
  - Resumo mensal da Fase 6.2 ([análise](fase6-avisos-e-preferencias.md), seção 10).
  - Trilha de etapas da 5.3 ([análise](fase5-3-etapas-e-atualizacoes.md)).

## 1. Escopo

Uma página **Relatórios** no portal do cliente com quatro partes:

- **Montagem:** período (mês atual, mês anterior, último trimestre ou ano), unidade e seções a incluir.
- **Prévia em folha A4**, que muda conforme a montagem. Tem a logo da Múltiplus, o cabeçalho com empresa, unidade e período, e o rodapé com quem gerou, a data e a hora, e o aviso de que os documentos oficiais ficam na pasta do Drive.
- **Baixar PDF**, gerado pelo servidor com o mesmo conteúdo da prévia, e **Imprimir**, que sai só com a folha.
- **Resumos mensais por e-mail:** lista dos resumos já enviados (Fase 6.2), cada um com "Baixar".

Entram também o item **Relatórios** no menu do cliente e o botão **Gerar relatório** no topo do Painel.

**As cinco seções do protótipo:**

| # | Seção | De onde vem | Nesta etapa? |
|---|---|---|---|
| 1 | Situação geral ("X de Y obrigações em dia", atrasadas por responsável, em análise no órgão) | Cálculo de obrigações em dia, que ainda não existe | Não (decisão 1) |
| 2 | Projetos e etapas (projeto, unidade, etapa atual, com quem, prazo) | Trilha da 5.3 | Sim |
| 3 | Pendências da empresa (item, responsável com setor, prazo, situação) | Tarefas **e subtarefas** com o externo da empresa | Não (decisão 1) |
| 4 | Entregas do período | Data de conclusão da 5.3 | Sim |
| 5 | Próximos vencimentos (data, item, com quem) | Prazo das etapas abertas e previsão do projeto | Sim |

**Fora desta etapa:**
- seções 1 e 3, que dependem da 5.3b (decisão 1);
- relatório gerado pela administração em nome do cliente, que fica com o "Ver como cliente";
- agendamento ou envio do relatório por e-mail.

## 2. O que existe no sistema

- **PDF no servidor.** `pdfkit` já gera as exportações de listas (`src/lib/exportacao-pdf-tarefas.ts`), com fontes com acentuação, e a rota `src/app/api/exportacao-pdf/[listagem]`. Responde a pergunta 3 da seção 8 da especificação: sim, dá para reaproveitar.
- **Dados do cliente.**
  - A função `etapas_portal` (5.3) devolve, para cada projeto do cliente da sessão, as etapas com status, prazo, data de conclusão e se o responsável é da empresa.
  - O Painel já filtra os projetos por unidade (5.1).
  - Com isso, as seções 2, 4 e 5 saem **sem dado novo e sem migration**.
- **Resumos mensais.**
  - A tabela `resumos_mensais` guarda, por empresa e mês, o conteúdo enviado: projetos, entregas e vencimentos.
  - O RLS já deixa o cliente ler os resumos da própria empresa que já foram enviados.
  - O resumo é da empresa inteira, sem unidade.
- **O que o cliente não lê hoje:**
  - conteúdo e responsável das subtarefas (só a contagem, por `contar_subtarefas_portal`);
  - pedidos de conclusão;
  - o "setor" das pessoas: a pessoa envolvida não tem esse campo, só o `cargo` legado.

  As seções 1 e 3 precisam disso, e por isso a decisão 1.

## 3. Regras propostas

### 3.1 Período

| Opção | Intervalo das entregas |
|---|---|
| Mês atual | Do dia 1º até o dia da geração |
| Mês anterior | O mês civil anterior inteiro |
| Último trimestre | Os três meses civis anteriores ao atual (em novembro: agosto a outubro, como no protótipo) |
| Ano | De 1º de janeiro até o dia da geração |

O período é calculado pelo dia de Brasília, como no resumo mensal.

Só a seção **Entregas do período** usa o período (decisão 2). "Projetos e etapas" e "Próximos vencimentos" mostram a situação no momento da geração, e o cabeçalho diz isso: "Situação em 04/12/2026". O sistema não guarda uma foto de como estavam as etapas em cada data.

### 3.2 Seções

- **Projetos e etapas:**
  - lista os projetos ativos da unidade escolhida, nas situações A iniciar e Em andamento;
  - colunas: nome, unidade, etapa atual, com quem e prazo, que é a previsão de conclusão do projeto;
  - projeto com mais de 6 etapas mostra "X de Y entregas (Z%)" no lugar da etapa atual;
  - projeto sem etapas mostra "Etapas ainda não definidas".
- **Entregas do período:**
  - etapas concluídas com data dentro do período, da mais recente para a mais antiga;
  - cada linha traz data, nome da etapa e projeto, e a unidade quando a seleção for "Todas as unidades";
  - etapa concluída sem registro de data não entra (é a regra 6a da 5.3).
- **Próximos vencimentos:**
  - etapas abertas com prazo nos próximos 90 dias (decisão 3), mais a previsão de conclusão dos projetos abertos no mesmo intervalo;
  - cada item traz a data, o nome, o projeto e com quem está (Sua empresa, Múltiplus ou Órgão ambiental).
  - Item já vencido e ainda aberto aparece no topo com "Vencido em <data>". Isso não revela nada novo, porque o Painel já mostra o atraso do projeto.
- **Seção vazia** mostra uma frase ("Nenhuma entrega concluída no período.") em vez de sumir, para o leitor saber que ela foi incluída.
- **Nunca entram:**
  - comentários, inclusive os marcados como visíveis ao cliente;
  - valor contratado, cobranças, pedidos de prazo e comprovantes;
  - subtarefas e nome de quem trabalha na Múltiplus além do responsável que o portal já mostra.

### 3.3 Prévia, PDF e impressão (decisão 4)

- Uma função única, `montarRelatorioCliente(ctx, { periodo, unidade, secoes })`, devolve os dados do relatório.
  - A prévia em HTML usa essa função.
  - O PDF (`pdfkit`, na rota `GET /api/portal/relatorio`) usa a mesma função, com os mesmos parâmetros na URL.
  - Um teste compara os itens das duas saídas.
- **Montagem:** a prévia se atualiza ao mudar o período, a unidade ou as seções. A montagem vira parâmetros da URL (como o filtro do Painel), o que funciona sem JavaScript e deixa o link do PDF igual ao da prévia.
- **Imprimir** chama a impressão do navegador. O CSS de impressão esconde menu, montagem e histórico e deixa só a folha.
- **Celular (375 px):** montagem em cima, prévia embaixo, com a folha reduzida à largura da tela e sem rolagem lateral.
- **Nome do arquivo:** `relatorio-<empresa>-<periodo>.pdf`, sem acento nem espaço.

### 3.4 Resumos mensais (decisão 5)

- Lista os resumos enviados da empresa, do mais recente para o mais antigo, com o mês e a data de envio.
- "Baixar" gera o PDF do conteúdo **guardado**, o mesmo do e-mail, pela rota `GET /api/portal/resumo-mensal/<id>`. O seletor de unidade não muda essa lista.
- Sem resumo enviado ainda: "O primeiro resumo chega no 1º dia útil do próximo mês."

## 4. Acesso e dados

- **Quem acessa:**
  - página e rotas só para o perfil CLIENTE, conferido no servidor (`exigirAcessoARota` e checagem na rota de PDF);
  - os dados vêm sob o RLS do cliente e pelas funções do portal, pelos mesmos caminhos do Painel e do detalhe;
  - o PDF não amplia nada que a tela já não mostre.
- **Unidade:** aceita só uma unidade ativa da própria empresa. Unidade alheia ou desativada é tratada como no Painel (resposta vazia, sem dizer se ela existe).
- **Resumo mensal:**
  - a rota lê pela role restrita, e o RLS existente já limita à empresa da sessão e aos resumos já enviados;
  - id de resumo de outra empresa devolve 404.
- **Banco:** sem tabela, coluna nem função nova. Sem migration.
- **Rotas:**
  - página em `/portal/relatorios`, com o item no menu do cliente (`src/lib/navegacao.ts`);
  - o botão "Gerar relatório" leva à página com a unidade escolhida no Painel.

## 5. Critérios de aceite e verificação

| Cenário | Esperado |
|---|---|
| Cliente escolhe "Mês anterior" e as três seções | Prévia e PDF com as mesmas entregas do mês anterior, os projetos e os vencimentos de 90 dias. |
| Etapa concluída no mês atual, relatório do mês anterior | Não aparece em Entregas. |
| Unidade Tatuí escolhida | Só projetos, entregas e vencimentos de projetos da unidade Tatuí. |
| Unidade de outra empresa na URL | Nada da outra empresa aparece, nem na prévia nem no PDF. |
| Seção desmarcada | Some da prévia e do PDF. |
| Projeto com 8 etapas | "X de 8 entregas (Z%)" em Projetos e etapas. |
| Cliente B pede o resumo mensal de A pela rota | 404. |
| Administração, interno ou externo abre a página ou as rotas | Recusado (403 nas rotas, redirecionamento na página). |
| Projeto ou cliente desativado | Não aparece no relatório. |
| Nome do arquivo e acentuação | PDF abre com acentos certos e nome sem espaço. |
| 375 px e desktop | Sem rolagem lateral; Imprimir sai só com a folha. |

**Cobertura prevista:**
- **Unitário:** cálculo dos períodos (viradas de mês, trimestre e ano, no fuso de Brasília) e montagem das seções a partir das etapas.
- **Integração:** perfil permitido e negados, unidade alheia, cliente B no resumo de A, projeto e cliente desativados, e o mesmo conteúdo na prévia e no PDF (texto extraído).
- **Smoke:** do relatório gerado à rota.
- **Navegador:** montagem e prévia em 375 px e desktop, e download do PDF.

## 6. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Seções 1 e 3** | **1a.** A 5.4 entrega a página completa com as seções 2, 4 e 5. "Situação geral" e "Pendências da empresa" entram junto com a 5.3b, porque fazem o mesmo cálculo dos blocos "Situação geral" e "Precisa de vocês" do Painel. Esse cálculo conta subtarefas e mostra pessoas da empresa com setor, e o cliente hoje não lê nenhum dos dois: é uma regra de acesso nova, com análise própria. As caixas dessas seções só aparecem depois. | **1b.** Fazer a 5.3b antes e a 5.4 completa depois. **1c.** Tudo agora, com o cálculo e a permissão nova dentro desta análise (entrega maior). |
| **2. O que o período afeta** | **2a.** Só "Entregas do período". Projetos e vencimentos mostram a situação no dia da geração, com "Situação em <data>" no cabeçalho. | **2b.** Guardar uma foto diária das etapas para reconstruir o passado. É dado novo, sem pedido da cliente. |
| **3. Janela dos próximos vencimentos** | **3a.** 90 dias a partir da geração, igual ao "Próximos 90 dias" do Painel do protótipo; os vencidos e abertos aparecem no topo. | **3b.** 30 dias, como no resumo mensal. |
| **4. Como gerar o PDF** | **4a.** `pdfkit` no servidor, já usado nas exportações. A prévia em HTML e o PDF saem da mesma função de dados, com teste que compara os dois. Imprimir usa o CSS de impressão da prévia. | **4b.** Navegador sem tela (Chromium) gerando o PDF a partir da própria prévia. Dá fidelidade visual total, mas aumenta muito a imagem do sistema e o consumo de memória na VPS. |
| **5. Resumos mensais** | **5a.** Lista dos resumos enviados, com "Baixar" em PDF do conteúdo guardado. A lista não muda com a unidade. | **5b.** Só reenviar o e-mail do resumo, sem PDF. |
| **6. Quem acessa** | **6a.** Só o cliente, em `/portal/relatorios`. A administração gera pelo "Ver como cliente", quando ele existir. | **6b.** A administração também gera o relatório de qualquer cliente desde já, pela ficha. É uma permissão nova, com tela própria. |

**Perguntas à Talita (não bloqueiam a recomendação):**
1. "Próximos vencimentos" com 90 dias está bom, ou ela prefere outro prazo? (decisão 3)
2. As seções "Situação geral" e "Pendências da empresa" podem esperar a etapa seguinte (5.3b), ou o relatório só serve à reunião de diretoria com elas? (decisão 1)

## 8. Implementação (04/12/2026)

Implementada conforme as decisões 1a a 6a, sem migration.

- **Regras puras** em `src/lib/relatorio-cliente-regras.ts`:
  - períodos (mês atual, mês anterior, último trimestre, ano), contados pelo dia de Brasília;
  - seções e a leitura dos parâmetros da montagem;
  - linhas de projetos, entregas e vencimentos (90 dias, vencidos no topo);
  - nome do arquivo e texto do rodapé.
- **Dados** em `src/lib/relatorio-cliente.ts`:
  - `montarRelatorioCliente` reaproveita a trilha da 5.3 (`trilhaDoProjeto`, agora exportada de `portal-cliente.ts`) e as funções `SECURITY DEFINER` do portal;
  - `listarResumosMensaisDoCliente` e `buscarResumoMensalDoCliente` leem sob o RLS do cliente, só os já enviados.
  - Outros perfis recebem "Visão exclusiva do cliente.".
- **PDF** em `src/lib/relatorio-cliente-pdf.ts` (`pdfkit`, A4, fontes e logo das exportações). A prévia e o PDF saem do mesmo objeto `RelatorioCliente`; o teste de integração confere que os textos da prévia estão no PDF e que ele tem uma folha só.
- **Rotas** `GET /api/portal/relatorio` e `GET /api/portal/resumo-mensal/[id]`: 401 sem sessão, 403 para quem não é cliente, 404 para unidade ou resumo que não são do cliente.
- **Tela** `/portal/relatorios`:
  - a montagem é um formulário GET que atualiza a prévia ao mudar um campo (com botão "Atualizar prévia" sem JavaScript);
  - "Baixar PDF", "Imprimir" (CSS de impressão só da folha) e a lista de resumos mensais com "Baixar";
  - no celular, as tabelas da prévia viram lista.
- **Menu e Painel.** Item "Relatórios" no menu do cliente e botão "Gerar relatório" no Painel, que leva a unidade escolhida. O item "Painel" deixa de ficar ativo dentro de `/portal/relatorios` (`excluir` em `nav-link.tsx`).
- **Testes:**
  - `relatorio-cliente-regras.unit.test.ts`;
  - `relatorio-cliente.integration.test.ts` (empresa, unidade, desativados, perfil negado, PDF e resumos);
  - `relatorio-cliente.smoke.test.ts`;
  - `tests/browser/relatorio-cliente.spec.ts` (375 px e 1280 px, e a administração barrada).
