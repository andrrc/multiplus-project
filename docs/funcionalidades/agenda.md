# Agenda

- **Última revisão:** 2026-10-20.
- **Requisitos:** RF-036; ADR-009.
- **Módulos relacionados:** Tarefas.

## Visão geral

A **Agenda** é um calendário mensal com os prazos de todas as tarefas. Ela mostra também
as **próximas ocorrências** de tarefas recorrentes que ainda não existem, calculadas na
hora, para a Administradora planejar o mês.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Ver a agenda de todos os projetos (`/agenda`) | Sim | Não | Não | Não |
| Ver a agenda dos prazos do próprio escopo (`/minha-agenda`), com filtros de cliente, responsável e tipo ("Só os meus") | Não se aplica | Sim | Não | Não |
| Exportar a agenda em PDF | Sim (`/agenda`) | Sim (`/minha-agenda`, só o escopo dele) | Não | Não |

---

## Funcionalidades

A apresentação do calendário está em adaptação visual aos modelos da Múltiplus; os eventos, consultas e a navegação mensal continuam existentes. No celular, os mesmos itens são agrupados por dia em ordem cronológica para facilitar a leitura.


### G1. Calendário mensal de prazos (RF-036)

**Como funciona.**
- **Navegação:** mês anterior e próximo mês, com o dia de hoje destacado.
- **Tipos de item:** prazo normal, atrasado (vermelho terra, a partir da meia-noite de
  Brasília seguinte ao prazo), visita/reunião e tarefa
  recorrente ainda não criada (fundo azul claro com borda tracejada, identificada como
  "Tarefa recorrente").
- **Filtros:** por cliente, por projeto, **por responsável** (18/11/2026; pessoa envolvida, equipe ou "Sem responsável") e "Só visitas/reuniões".
- **Em conferência (23/11/2026):** a tarefa com pedido de conclusão pendente que tem comprovantes ganha a
  classe "Em conferência" (azul claro, na legenda), nem atrasada nem "vence em breve", e fica fora da faixa de
  atrasados de meses anteriores ([análise](../analises/comprovantes-etapa2-prazo.md)). Na lista por dia e no painel do dia o item mostra "Em conferência · Enviado em dd/mm" (dia de Brasília); no PDF, a situação sai como "Enviado em dd/mm". A agenda lista só tarefas, não subtarefas.
- **Faixa de atrasados (23/11/2026):** quando há itens abertos e vencidos em meses anteriores ao exibido, uma faixa vermelha avisa "N itens atrasados de meses anteriores continuam abertos" e o link "Ver atrasados" abre a lista de tarefas atrasadas (na agenda da administração, com os filtros de cliente, projeto e responsável em uso; na do colaborador interno, em Minhas tarefas). Sem ela, o atraso do mês passado sumia ao navegar para o mês atual. Concluído, cancelado, desativado e sem prazo não contam; o dia do prazo ainda não é atraso. `contarAtrasadosAnteriores` (`src/lib/agenda-itens.ts`), `contarAtrasadosAnterioresAgenda` e `contarAtrasadosAnterioresColaborador` (`src/lib/projetos-tarefas.ts`); o colaborador interno só conta o que a RLS já entrega a ele.
- **Exportar PDF (18/11/2026):** o botão "Exportar PDF" da barra de filtros gera a agenda do mês, em lista (data, item, projeto, cliente, responsável e situação do prazo), com os mesmos filtros da tela. A ocorrência futura de tarefa recorrente sai como "Próxima ocorrência", sem situação de prazo.
- **Mês vazio:** a tela avisa que não há prazos no mês.

- **Nome completo:** ao passar o mouse sobre um item, a dica do navegador mostra o nome
  completo da tarefa, inclusive nas recorrências e na lista "+N mais".

**Detalhes técnicos.**
- **Exibição:** atributo HTML `title` nos itens, usando o nome já carregado; recorrências
  mantêm também a identificação "Tarefa recorrente" na dica.
- **Rota:** `/agenda?mes=&cliente=&projeto=&responsavel=&visitas=1`. O PDF vem de `GET /api/exportacao-pdf/agenda` (mesmos parâmetros), só para `ADMIN`; o mês sai de `intervaloDoMes` (`src/lib/agenda-periodo.ts`), a mesma conta da tela. Testes: `filtro-responsavel.integration.test.ts`, `busca-e-exportacao-projetos.integration.test.ts` e `agenda-periodo.unit.test.ts`.
- **Função:** `listarItensAgenda` (`src/lib/projetos-tarefas.ts`), que reaproveita
  `listarPrazos`: tarefas ativas de projetos ativos, em todos os status.

### G2. Ocorrências projetadas (ADR-009)

**Como funciona.**
- **O que é:** para tarefas recorrentes, a agenda mostra as ocorrências futuras que ainda
  não foram criadas. Na interface, elas são identificadas como "Tarefa recorrente".
- **Quando vira real:** a ocorrência só é criada de fato quando a anterior é concluída
  (ver T5 em `tarefas.md`).

**Detalhes técnicos.**
- **Função:** `projetarOcorrenciasFuturas` (`src/lib/regras-projetos-tarefas.ts`). Calcula
  em memória, sem gravar, e não duplica ocorrências que já existem.
- **O que não é projetado:** série cancelada, desativada ou encerrada.
- **Teste:** `projetos-tarefas.unit.test.ts`, no bloco "ADR-009 — projeção da Agenda",
  com 4 casos.

---

### G3. Referência de hoje em Brasília

**Como funciona.** O dia destacado e o mês inicial acompanham Brasília, inclusive após 21h, nas viradas de mês e de ano. Os prazos continuam no dia cadastrado.

**Detalhes técnicos.** `dataDeHojeEmSaoPaulo` determina o dia civil usado por `/agenda`, com o mesmo instante usado para avaliar atrasos. Cobertura em `agenda.unit.test.ts` e `datas.unit.test.ts`.

### G4. Agenda do colaborador interno (13/11/2026)

**Como funciona.** A Agenda do interno (`/minha-agenda`, protótipo `colaborador-interno/07-agenda`) mostra tarefas, visitas, subtarefas e
previsões de conclusão de projetos segundo o acesso do perfil. O prazo da subtarefa abre sua linha expandida na tarefa. A previsão abre
o projeto. Cada registro aparece uma vez. Eventos com o mesmo nome, dia e projeto exibem o código para distinguir as ocorrências. O
colaborador externo não tem agenda.

**Cliente**, **Responsável** e **Tipo** combinam entre si, ficam na URL e se aplicam à Agenda, ao PDF mensal e à faixa de atrasados.
**Prazos** inclui os marcos e exclui visitas. **Só os meus** inclui itens de responsabilidade do interno. Para ver os marcos de projeto,
use **Todos os responsáveis**, pois o projeto carece de responsável individual. A lista e o painel do dia identificam o responsável da
tarefa ou subtarefa, com **Você** para o interno. O PDF traz o nome de cada pessoa.

Na Agenda interna, os marcos de projeto têm uma bandeira no calendário. Até 900 px, a Agenda usa a lista por dia. De 901 a 1100 px,
o painel do dia fica abaixo do calendário. A partir de 1101 px, fica à direita.

**Ver atrasados** abre na própria Agenda a lista que a faixa conta. Inclui os itens reais e abertos do escopo, anteriores ao início
do mês exibido e a hoje em Brasília. O pedido de conclusão pendente com comprovante pausa somente o prazo do próprio item.
A espera por cliente ou órgão e o pedido sem comprovante mantêm o prazo em contagem.

As visitas e reuniões podem ter **horário opcional em Brasília** no formulário da tarefa. A administração pode informar o horário,
inclusive em séries. O interno atribuído ao projeto inteiro pode editá-lo na visita avulsa sem pedido de conclusão pendente.
A hora pertence à ocorrência e aparece no calendário, na lista, no painel do dia e no PDF. No mesmo dia, as visitas com horário
vêm primeiro, da mais cedo à mais tarde, seguidas pelos demais itens em ordem de nome. Ao concluir ou cancelar, a tarefa mantém a
categoria de visita e seu horário. Ao voltar a outro status aberto, limpa o agendamento e registra a mudança no histórico.
As próximas ocorrências da série começam sem horário.

Nas duas agendas, a linha do item ficou como nos protótipos: tipo (Tarefa ou Visita ou reunião) · cliente · projeto, a linha "Responsável", o selo
do prazo das listas ("Atrasado N dias", "Hoje", "Em N dias", "Enviado em dd/mm", "Próxima ocorrência") e "Recorrente: mensal". O calendário mostra
o número dos dias do mês anterior e do seguinte, esmaecido, e um ícone nos itens de visita ou reunião e de tarefa recorrente.

**Detalhes técnicos.**
- `carregarAgendaColaborador` consulta tarefas, subtarefas e marcos sob a RLS do interno. A leitura de responsáveis usa
  `responsaveis_da_equipe` e o vínculo da própria sessão, inclusive quando a atribuição é só por item. A seleção do mês usa
  `filtrarAgendaColaborador` na tela e no PDF. A projeção usa a identidade da série e a data civil, com precedência do registro gravado.
- A migration `20261215140000_horario_de_visita` inicializa a categoria nas tarefas em **Visita/reunião agendada** e valida a hora
  entre 0 e 1439 minutos desde meia-noite. `definir_hora_visita_pelo_interno` verifica no banco a atribuição e a situação da visita.
- `agenda/visao-agenda.tsx` é compartilhada entre as duas agendas e recebe o destino de cada evento. A nova seleção se aplica
  à Agenda do interno e ao PDF em `/api/exportacao-pdf/minha-agenda`.
- Cobertura em `agenda-colaborador.integration.test.ts`, `exportacao-pdf-colaborador.integration.test.ts` e `minha-agenda.spec.ts`.

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L1 | A Agenda administrativa agrupa tarefas com mesmo projeto, nome e data. | Duas tarefas coincidentes podem aparecer como uma só. |
| L2 | A Agenda administrativa mostra prazos de tarefas e a data das visitas. | Subtarefas, marcos de projeto e hora da visita são exibidos na Agenda do interno. |
| L3 | A categoria inicial usa o status no momento da migration. | Visitas já encerradas antes da mudança só aparecem com a categoria de prazo da tarefa. |

A [análise de 15/12/2026](../analises/agenda-interno-prazos-e-visitas.md) registra as duas propostas aprovadas para a Agenda do interno.

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-15 | este commit | Bandeira nos marcos de projeto e larguras do calendário e do painel do dia alinhadas ao protótipo interno |
| 2026-12-15 | este commit | Prazos de subtarefas e de projetos, identidade por registro e série, faixa com os itens contados e hora opcional de visita com histórico na Agenda do interno |
| 2026-12-12 | este commit | Agenda do interno alinhada ao protótipo `colaborador-interno/07-agenda`: filtros Cliente, Responsável e Tipo ("Só os meus"), nome do responsável dos colegas, Exportar PDF; nas duas agendas, linha do item com tipo, responsável, selo do prazo e recorrência, dias de fora do mês e ícones no calendário |
| 2026-11-23 | este commit | Classe "Em conferência" para a tarefa com envio de comprovante aguardando conferência (etapa 2) |
| 2026-11-23 | este commit | Faixa de atrasados de meses anteriores na agenda da administração e do colaborador interno |
| 2026-11-18 | este commit | Filtro por responsável e Exportar PDF do mês na agenda da administração |
| 2026-11-13 | este commit | Agenda do colaborador interno (`/minha-agenda`), com consulta própria limitada ao escopo dele ([análise](../analises/restricao-externo-e-agenda-interno.md)) |
| 2026-11-13 | este commit | Agenda no padrão do protótipo: itens coloridos pelo semáforo (visitas em roxo, recorrentes tracejadas), painel do dia ao lado, visualização Mês/Lista e filtros aplicados na hora |
| 2026-11-12 | este commit | Agrupar os itens da agenda por dia no celular |
| 2026-11-10 | este commit | Iniciar adaptação visual da agenda |
| 2026-09-17 | `ddec7eb` | Agenda mensal com ocorrências projetadas (Sprint 4B) |
| 2026-09-28 | `9969bff` | Projeção semanal respeita o dia da semana escolhido |
| 2026-09-29 | `d731f79` | Atrasados e ocorrências projetadas voltam a ter cor (tokens inexistentes corrigidos) |
| 2026-09-30 | `8aa5ba1` | RF-036 formalizado no SRS v2.5; escopo atual mantém a Agenda limitada a tarefas |
| 2026-10-14 | `48dd05d` | Renomear na interface a ocorrência projetada para "Tarefa recorrente" |
| 2026-10-15 | `75498a1` | Atraso passa a virar à meia-noite de Brasília, igual ao semáforo ([análise](../analises/atraso-fuso-e-lista-subtarefas-sem-fundo.md)) |
| 2026-10-20 | este commit | Exibir o nome completo dos itens ao passar o mouse na agenda |
| 2026-10-20 | este commit | Padronizar horários e referência de dia em Brasília ([análise](../analises/padronizacao-horarios-brasilia.md)) |
| 2026-10-27 | este commit | Explicar montagem da agenda e projeção de recorrências no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
