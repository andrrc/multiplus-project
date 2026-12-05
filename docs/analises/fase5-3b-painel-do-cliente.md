# Análise da etapa 5.3b — Painel completo do cliente e página Projetos

- **Data** — 04/12/2026.
- **Status** — André aprovou as recomendações 1a a 8a em 04/12/2026. A 5.3b-1 foi publicada em 04/12/2026 (`8d006f9`, seção 7). A 5.3b-2 (página Projetos) foi publicada no mesmo dia (`7439422`, seção 8).
- **Referências:**
  - Especificação do cliente, seções 3.1, 3.3 (regra 1), 4, 5.1, 5.2 e 5.3 (`telas-novas/cliente/00-especificacao-cliente.md`).
  - Protótipos `cliente/01-painel.html` e `cliente/02-projetos.html`.
  - Análise da 5.3 ([fase5-3-etapas-e-atualizacoes.md](fase5-3-etapas-e-atualizacoes.md), decisão 1a, que criou esta etapa).
  - Análise da 5.4 ([fase5-4-relatorios.md](fase5-4-relatorios.md), decisão 1a, que deixou para cá as seções 1 e 3 do relatório).
  - Instruções do externo, etapa 4b (contato do coordenador por função do banco).

## 1. Escopo

O Painel do cliente ganha os blocos do protótipo que ainda faltam, e o menu ganha a página **Projetos**:

1. **Situação geral:** anel com "X de Y obrigações em dia" e as pendências em aberto por responsável, em três quadros (com a sua empresa, com a Múltiplus, com o órgão ambiental).
2. **Precisa de vocês:** o que está com a empresa, com nome e setor do responsável, unidade, prazo e atraso, e a nota de como enviar.
3. **Responsável da Múltiplus** em cada projeto do Painel.
4. **Próximos 90 dias** e **Feito nos últimos 30 dias**, em linha do tempo.
5. **Seus consultores:** nome, função, e-mail e WhatsApp.
6. **Página Projetos** (`/portal/projetos`), com os filtros Em andamento, Concluídos e Todos. O Painel passa a mostrar só os projetos em andamento, com "Ver todos".
7. **Relatório (5.4):** entram as seções "Situação geral" e "Pendências da empresa", com o mesmo cálculo do Painel. O relatório fica com as 5 seções do protótipo.

**Fora desta etapa:**
- "Ver como cliente", que fica por último, com análise de segurança própria.
- "Período personalizado" do relatório, que o protótipo mostra no diálogo mas a especificação (5.3) não lista.
- Conformidade por frente de gestão e modelos de etapas por tipo de projeto, que a especificação adia.
- Horário de visita na linha do tempo: o prazo da tarefa é só data.

## 2. O que existe no sistema

- **Painel atual (`/portal`):**
  - saudação e seletor de unidade;
  - resumo "X de Y tarefas concluídas", com anel e as contagens "Em andamento" e "Concluídos";
  - filtros Em andamento, Concluídos e Todos;
  - lista de projetos com trilha e a última atualização da Múltiplus (5.3);
  - bloco Documentos (5.2).
- **O que o cliente lê no banco:**
  - projetos e tarefas da própria empresa, pelo RLS;
  - a contagem de subtarefas, pela função `contar_subtarefas_portal`;
  - o nome do responsável da tarefa, pela função `responsavel_nome_portal`;
  - etapas e atualizações, pelas funções da 5.3.
  - Ele **não lê** subtarefas (título, prazo, responsável), pessoas envolvidas (cargo) nem usuários da Múltiplus.
- **Com quem está** já é calculado para a etapa pela 5.3 (`etapas-portal-regras.ts`, `seloDaEtapa`). O responsável é "da empresa" quando é pessoa envolvida do cliente ou usuário externo ligado a uma delas.
- **Prazo pausado** em conferência de comprovante: `src/lib/prazo-em-conferencia.ts`, usado por todas as contas de atraso. O atraso vira à meia-noite de Brasília.
- **"Setor".** Não existe esse campo. A pessoa envolvida e o usuário têm `cargo`, texto livre.
- **Responsável da Múltiplus no projeto.** Não existe campo. O interno trabalha no projeto por atribuição (`atribuicoes`, tipo PROJETO). As Instruções do externo (4b) já mostram "coordenadores" assim: internos ativos atribuídos ao projeto, com nome e telefone, por uma função `SECURITY DEFINER`, e o contato geral da Múltiplus quando não há nenhum.
- **Contato:** `usuarios.email` (o e-mail de acesso), `usuarios.telefone` (editável desde a 6.4, com o aviso de número de trabalho para a equipe) e `usuarios.cargo`.
- **Painel da administração:** `src/lib/painel.ts` já tem `separarItensPainel` e `percentualEmDia`, em que o item sem prazo conta como em dia.

## 3. Regras propostas

### 3.1 Obrigações e situação geral (decisões 2 e 3)

- **Obrigação** = tarefa ou subtarefa ativa e aberta (não concluída nem cancelada) de projeto ativo **em andamento** da empresa, na unidade escolhida.
  - Projeto "A iniciar" fica fora da conta, para nunca aparecer como atrasado ao cliente (regra 3.3.1 da especificação).
  - Projeto concluído ou cancelado também fica fora.
- **Em dia:**
  - prazo de hoje em diante;
  - sem prazo;
  - em conferência de comprovante (prazo pausado);
  - tarefa "Sob análise do órgão ambiental", mesmo com o prazo vencido, porque o atraso não depende de ninguém da relação.
- **Atrasada:** as demais com prazo vencido.
- **Anel:** "X de Y obrigações em dia" e a porcentagem, com a frase "N atrasadas. Veja abaixo com quem está cada uma." Sem obrigações, o anel some e aparece "Nenhuma obrigação em aberto".
- **Quadros por responsável:**
  - "Com a sua empresa": atrasadas com o selo da empresa.
  - "Com a Múltiplus": atrasadas com o selo da Múltiplus.
  - "Com o órgão ambiental": quantas estão em análise, com o texto "em análise, dentro do prazo" ou "nada em análise". Por definição, nenhuma dessas conta como atrasada.
- **Com quem**, para a subtarefa:
  - "Sua empresa" quando está atribuída a uma pessoa envolvida do cliente ou a um usuário externo ligado a ela;
  - "Múltiplus" nos demais casos.
  - A subtarefa não tem status de órgão nem de documento.
  - Para a tarefa, vale a regra da 5.3.

### 3.2 Precisa de vocês (decisões 3, 4 e 5)

- **Lista:** obrigações abertas com o selo "Sua empresa", incluindo as que estão no prazo. As atrasadas vêm primeiro (as mais atrasadas no topo), depois as demais por prazo e, por último, as sem prazo. O título mostra o total.
- **Cada linha:**
  - nome do item;
  - responsável: nome, setor e unidade;
  - prazo;
  - "Atrasado N dias", "Em N dias", "Hoje" ou "Enviado em dd/mm" (quando em conferência).
- **Setor** = o `cargo` da pessoa envolvida, sem campo novo. Sem cargo, aparece só o nome.
- **Pedido à diretoria:** a tarefa "Aguardando documento do cliente" sem responsável externo da empresa aparece como **"Diretoria"**, sem nome. O sistema não liga a tarefa a um usuário cliente, por isso não dá para escrever "Você" com segurança.
- **Nota no rodapé:** "Os responsáveis de setor enviam pelo próprio acesso ao sistema. Documentos pedidos à diretoria podem ser enviados ao seu consultor por e-mail ou WhatsApp."
- O item não é link: o cliente não abre subtarefa e não envia arquivo (regra 3.3.3). A linha da tarefa pode levar ao detalhe do projeto.
- Vazio: "Nada pendente com a sua empresa."

### 3.3 Linha do tempo (decisão 7)

- **Próximos 90 dias:**
  - de hoje até 90 dias: prazos das etapas abertas e a conclusão prevista dos projetos;
  - cada item com "com quem" e a unidade (quando estiver em "Todas as unidades");
  - os vencidos não entram aqui, porque já estão na situação geral e em "Precisa de vocês".
  - É a mesma regra da seção "Próximos vencimentos" do relatório, sem os vencidos.
- **Feito nos últimos 30 dias:** as etapas concluídas nos últimos 30 dias, pela data de conclusão da 5.3, com a unidade. É a mesma regra das "Entregas do período" do relatório.
- Até 8 itens em cada bloco, com "e mais N" que leva ao relatório já montado.

### 3.4 Consultores e responsável do projeto (decisão 6)

- **Seus consultores:**
  - os usuários internos ativos atribuídos aos projetos ativos da empresa, na unidade escolhida, cada um uma vez;
  - cada um com nome, cargo (como "função"), botão **E-mail** (`mailto:` com o e-mail de acesso) e botão **WhatsApp** (o mesmo `linkWhatsApp` das Instruções);
  - sem telefone, o botão WhatsApp não aparece;
  - sem nenhum interno atribuído, aparece o **contato geral da Múltiplus** de Configurações, como nas Instruções do externo.
- **Responsável no cartão do projeto:** "Responsável: <nomes>", com os internos atribuídos ao projeto. Sem nenhum, a linha não aparece.

### 3.5 Página Projetos (decisão 1)

- `/portal/projetos`, com o item **Projetos** no menu do cliente, entre Painel e Relatórios.
- Leva os filtros Em andamento, Concluídos e Todos, com contagem, e respeita o seletor de unidade.
- Cada projeto mostra:
  - a trilha;
  - a etapa atual com quem está;
  - o responsável;
  - o prazo com o semáforo;
  - o link **"Ver etapas e atualizações"**, que abre o detalhe atual (`/portal/[id]`).
- No Painel, ficam só os projetos em andamento, com "Ver todos" para a página nova.
- O endereço antigo do Painel com filtro (`/portal?situacao=…`) redireciona para `/portal/projetos` com o mesmo filtro. O resumo "X de Y tarefas concluídas" dá lugar à situação geral.

### 3.6 Relatório (5.4)

- **Seção 1, "Situação geral":** o anel e os três quadros da seção 3.1, na data da geração.
- **Seção 3, "Pendências da empresa":** a lista da seção 3.2, com responsável e setor.
- Como as demais seções do relatório, as duas seguem a decisão 2a da 5.4: mostram a situação do dia, e o período não as afeta.
- O PDF e a prévia continuam saindo do mesmo objeto. O resumo mensal por e-mail não muda.

## 4. Acesso e dados

- **Nenhuma política de leitura nova em tabela.** Abrir `subtarefas`, `pessoas_envolvidas` ou `usuarios` ao cliente pelo RLS exporia descrição, comprovantes, CPF, telefone e e-mail de quem não deve aparecer, porque a política é por linha, não por coluna.
- **Funções novas, `SECURITY DEFINER`** (decisão 3). As duas exigem perfil CLIENTE, cliente ativo e usuário ativo, e recebem a unidade:
  - `obrigacoes_portal(unidade)`: uma linha por tarefa ou subtarefa aberta dos projetos em andamento da empresa. Devolve só tipo, nome, projeto, unidade, prazo, status resumido, se está em conferência e desde quando, com quem, nome e cargo do responsável (só quando é da empresa) e a data de referência.
  - `consultores_portal(unidade)`: nome, cargo, e-mail e telefone dos internos ativos atribuídos aos projetos ativos da empresa, e os nomes por projeto, para a linha "Responsável".
- **Nunca saem:**
  - descrição, etiquetas, comentários, mensagens, comprovantes, foto de exemplo e histórico das subtarefas;
  - CPF, telefone e e-mail das pessoas da empresa;
  - nome de pessoa da Múltiplus que não esteja atribuída a um projeto da empresa;
  - valores.
- **A conta fica no servidor**, em regras puras (`src/lib/painel-cliente-regras.ts`) com teste unitário. O "em conferência" vem de `prazo-em-conferencia.ts`, para não divergir das outras telas.
- **Migration nova**, só com as funções e os `GRANT EXECUTE` à role da aplicação. Nenhum dado existente muda. O timestamp precisa ser posterior a `20261204170000`.
- O seletor de unidade e o filtro `ativo` (projeto, cliente e item) valem em todas as funções. A unidade de outra empresa ou inventada devolve vazio, como na 5.1.

## 5. Critérios de aceite e verificação

| Cenário | Esperado |
|---|---|
| Empresa com 20 obrigações abertas e 4 vencidas, sendo 1 sob análise do órgão | "17 de 20 obrigações em dia". Os quadros somam 3 atrasadas e mostram "1 em análise". |
| Item em conferência de comprovante, com o prazo vencido | Conta como em dia; em "Precisa de vocês", mostra "Enviado em dd/mm". |
| Projeto "A iniciar" com tarefa vencida | Fica fora da conta, de "Precisa de vocês" e dos próximos 90 dias. |
| Subtarefa atribuída a externo da empresa, vencida | Entra em "Precisa de vocês" com nome e cargo; o cliente não recebe a descrição nem os arquivos. |
| Tarefa "Aguardando documento do cliente" sem responsável externo | Aparece com o responsável "Diretoria". |
| Unidade escolhida | Todos os blocos, os quadros e os consultores mostram só a unidade. |
| Projeto sem interno atribuído | Sem linha "Responsável". Se a empresa inteira não tiver nenhum, aparece o contato geral da Múltiplus. |
| Interno sem telefone | Só o botão de e-mail. |
| Cliente B chamando as funções, ou outro perfil chamando-as | Nada é devolvido. |
| Projeto ou cliente desativado; subtarefa ou tarefa desativada | Fica fora. |
| `/portal?situacao=concluidos` | Redireciona para `/portal/projetos?situacao=concluidos`. |
| Relatório com as 5 seções | A prévia e o PDF trazem a situação geral e as pendências com os mesmos números do Painel. |
| 375 px e desktop | Sem rolagem horizontal; os quadros empilham e as listas viram linhas no celular. |

**Cobertura prevista:**
- Unitários: regras de em dia e atrasada, com quem da subtarefa, ordem de "Precisa de vocês", janela de 90 e 30 dias, e "Diretoria".
- Integração:
  - as duas funções com o cliente próprio e o alheio, e o perfil negado;
  - unidade alheia;
  - desativados e item em conferência;
  - a garantia de que a descrição da subtarefa e o CPF não aparecem em nenhuma coluna devolvida.
- Smoke: o Painel montado.
- Jornadas de navegador: o Painel e Projetos em 375 px e no desktop, o redirecionamento e o relatório com as 5 seções.

## 6. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Entregas** | **1a.** Duas entregas em sequência, sob esta análise. **5.3b-1:** blocos do Painel (seções 3.1 a 3.4) e as seções 1 e 3 do relatório. **5.3b-2:** página Projetos e o Painel só com os em andamento (3.5). | **1b.** Uma entrega só, maior. |
| **2. O que conta como obrigação** | **2a.** Tarefas e subtarefas abertas de projetos **em andamento**. Em dia: no prazo, sem prazo, em conferência ou sob análise do órgão. | **2b.** Incluir também os itens de projetos "A iniciar", mas sem nunca contá-los como atrasados. |
| **3. Subtarefa para o cliente** | **3a.** O cliente passa a ver, das subtarefas abertas, só nome, prazo, com quem está e o responsável da empresa (nome e cargo), por função do banco. Nada de descrição, arquivos ou conversa. | **3b.** Só tarefas na conta e na lista. É mais simples, mas contraria a base de cálculo da especificação (5.1), que inclui as subtarefas. |
| **4. Setor do responsável** | **4a.** Usar o `cargo` da pessoa envolvida, sem campo novo. | **4b.** Campo novo "setor" na pessoa envolvida, com migration e tela. |
| **5. Pedido à diretoria** | **5a.** Tarefa aguardando documento, sem responsável externo, aparece como "Diretoria". | **5b.** Ligar a tarefa a um usuário cliente como responsável, para mostrar "Você". Muda o cadastro de tarefa e a régua de avisos. |
| **6. Consultores e responsável do projeto** | **6a.** Os internos atribuídos aos projetos da empresa, com e-mail de acesso e WhatsApp pelo telefone cadastrado. Sem nenhum, o contato geral da Múltiplus. Mesma regra das Instruções do externo. | **6b.** Campo "consultor responsável" no projeto, escolhido pela administração, que permite pôr a administração (Talita) como consultora. É dado novo, com tela. |
| **7. Linha do tempo** | **7a.** Só etapas (tarefas) e a previsão de conclusão do projeto, como no relatório. As subtarefas da empresa já aparecem em "Precisa de vocês". | **7b.** Incluir todas as subtarefas abertas nos 90 dias, o que lotaria o bloco nos projetos de gestão continuada. |
| **8. Aviso de comentário ao cliente** (pergunta aberta desde a 5.3) | **8a.** O cliente só recebe "Novo comentário" de comentário marcado "Visível ao cliente" e sai da lista de quem pode ser mencionado, porque não lê os demais. Entra na 5.3b-1, com teste de aviso. | **8b.** Manter como está. **8c.** Tratar em etapa própria da régua de avisos. |

**Perguntas à Talita (não bloqueiam a recomendação):**
1. O "setor" do responsável pode ser o campo **cargo** do cadastro da pessoa (ex.: "Manutenção")? (decisão 4)
2. Ela, como administradora, deve aparecer em "Seus consultores"? Pela recomendação, aparecem só os colaboradores internos atribuídos aos projetos. (decisão 6)
3. Projetos "A iniciar" podem ficar fora da conta de obrigações em dia? (decisão 2)

## 7. Implementação da 5.3b-1 (04/12/2026)

**Banco** (`20261204200000_painel_do_cliente`). Funções `SECURITY DEFINER`, sem política nova em tabela:
- `cliente_da_sessao_no_portal(unidade)`: uso interno, não concedida à aplicação. Devolve a empresa do usuário quando o perfil é CLIENTE, o usuário e a empresa estão ativos e a unidade (se houver) é ativa e da mesma empresa.
- `obrigacoes_portal(unidade)`: tarefas e subtarefas ativas e abertas de projetos ativos "Em andamento". O nome e o cargo do responsável só saem quando ele é da empresa. O pedido de conclusão pendente vai junto, e a aplicação decide a pausa do prazo com `prazo-em-conferencia.ts`.
- `consultores_portal(unidade)`: internos ativos atribuídos aos projetos ativos e abertos da empresa, com os projetos de cada um. Sem nenhum, uma linha com o contato geral de Configurações.

**Aplicação:**
- Regras puras em `src/lib/painel-cliente-regras.ts`: com quem está, em dia ou atrasada, situação geral, "Precisa de vocês", linha do tempo e os textos comuns ao Painel, à prévia e ao PDF.
- Leitura em `src/lib/painel-cliente.ts`. O Painel recebe `blocos` em `carregarPainelPortal`.
- O relatório passou a ter as 5 seções, com "Situação geral" e "Pendências da empresa" pela mesma conta.
- A tarefa "Sob análise do órgão" com prazo vencido aparece em "Precisa de vocês" como "Em análise no órgão", sem atraso, quando o responsável é da empresa.
- `LinhaVencimento` ganhou a unidade, para a linha do tempo.

**Telas.** O Painel mostra, nesta ordem:
- situação geral, que substitui o resumo "X de Y tarefas concluídas";
- "Precisa de vocês";
- a lista de projetos, com a linha "Responsável";
- "Próximos 90 dias" e "Feito nos últimos 30 dias", com até 8 itens e "e mais N no relatório";
- "Seus consultores";
- Documentos.

A lista de projetos com os filtros ficou no Painel até a 5.3b-2.

**Aviso de comentário (decisão 8a).**
- O cliente saiu da lista de menção.
- `destinatariosDoAvisoDeComentario` (`src/lib/comentarios.ts`) inclui os clientes do projeto só quando o comentário está marcado "Visível ao cliente", com o link do portal.
- A action de comentário usa essa função.

**Testes:**
- `painel-cliente-regras.unit.test.ts`.
- `painel-cliente.integration.test.ts`:
  - funções com cliente próprio, alheio e outros perfis;
  - unidade alheia e inventada;
  - desativados;
  - colunas devolvidas, sem descrição da subtarefa nem contato da pessoa;
  - contato geral;
  - Painel e relatório com as 5 seções;
  - aviso de comentário.
- `painel-cliente.smoke.test.ts`.
- `tests/browser/painel-cliente.spec.ts`, em 375 px e 1280 px.
- Ajustes por mudança de regra:
  - `notificacoes-rf022.integration.test.ts`: o cliente não é mais mencionável;
  - `relatorio-cliente-regras.unit.test.ts`: 5 seções;
  - `tests/browser/relatorio-cliente.spec.ts`: numeração das seções;
  - `tests/browser/unidades-cliente.spec.ts`: a situação geral no lugar do resumo de tarefas.

## 8. Implementação da 5.3b-2 (04/12/2026)

Sem migration. A página usa as funções que a 5.3b-1 já criou.

- **Página Projetos** (`/portal/projetos`, item "Projetos" no menu do cliente entre Painel e Relatórios). Tem:
  - os filtros Em andamento, Concluídos e Todos, com contagem, e o seletor de unidade;
  - em cada projeto, a trilha, a etapa atual com quem está, "Responsável", o prazo com o semáforo e "Ver etapas e atualizações". O cartão inteiro leva ao detalhe.
- **Painel:** só os projetos em andamento, no cartão "Projetos em andamento", com "Ver todos" para a página Projetos. Sem nenhum em andamento, aparece um aviso com o mesmo link.
- **Endereço antigo:** `/portal?situacao=…` redireciona para `/portal/projetos` com a mesma situação e unidade. Situação desconhecida cai em "Em andamento", como antes. O caminho do detalhe passou de "Painel" para "Projetos".
- **Código:**
  - `carregarProjetosPortal` em `src/lib/portal-cliente.ts`, que compartilha com o Painel a leitura dos projetos (`projetosDaSessao`) e lê os responsáveis por `consultores_portal`;
  - `hrefPainelPortal` e `redirecionamentoDoFiltroAntigo` em `src/lib/portal-filtro-projetos.ts`;
  - a lista e o seletor de unidade, comuns às duas páginas, em `src/app/(painel)/portal/lista-projetos.tsx`.
- **Testes:**
  - `portal-filtro-projetos.unit.test.ts`: endereços e redirecionamento;
  - `administracao-acesso.unit.test.ts`: menu e acesso do cliente à rota nova, com o perfil negado;
  - `painel-cliente.integration.test.ts`: a página com cliente próprio, alheio, unidade e perfil negado;
  - `tests/browser/painel-cliente.spec.ts`: o Painel só com os em andamento, o redirecionamento, os filtros, a rota em 375 px e 1280 px, e o "voltar" do detalhe;
  - `tests/browser/unidades-cliente.spec.ts`: ajustado ao "Ver todos" e ao caminho "Projetos".
- O login dos specs `painel-cliente` e `etapas-atualizacoes-portal` passou a esperar a hidratação, que falhava às vezes com a máquina lenta.
