# Análise da etapa 5.3c — "Protocolado" aparece ao cliente como "No órgão"

- **Data** — 04/12/2026.
- **Status** — André aprovou as recomendações 1a, 2a e 3a em 04/12/2026. Implementada no mesmo dia (seção 8).
- **Origem** — Resposta da Talita de 04/12/2026 à pergunta da decisão 5 da 5.3 ([decisões](../decisoes-desenvolvimento.md)). Ela escolheu a alternativa 5b: "Protocolado" passa a aparecer ao cliente como "No órgão".
- **Referências:**
  - Análise da 5.3 ([fase5-3-etapas-e-atualizacoes.md](fase5-3-etapas-e-atualizacoes.md), decisão 5).
  - Análise da 5.3b ([fase5-3b-painel-do-cliente.md](fase5-3b-painel-do-cliente.md), decisão 2a: o que está sob análise do órgão conta como em dia, mesmo com o prazo vencido).

## 1. Escopo

Só o que o **cliente** vê no portal (e a administração, pelo "Ver como o cliente"). A equipe da Múltiplus continua vendo "Protocolado" e cobrando o prazo como hoje.

Entra:
1. Na trilha de etapas e na tabela de etapas do portal, a tarefa "Protocolado" ganha o selo e a situação **"No órgão"**, como "Sob análise do órgão ambiental". Hoje ela aparece como "Em andamento", com o selo "Múltiplus".
2. No Painel e no relatório (situação geral, "Precisa de vocês", próximos 90 dias e próximos vencimentos), a tarefa "Protocolado" segue a regra do órgão: entra no quadro "Com o órgão ambiental" e, com o prazo vencido, mostra "Em análise no órgão" em vez de "Atrasado N dias". Ver a decisão 2.

Fica fora:
- O nome do status no detalhe do projeto do portal, que continua "Protocolado" (é o nome do status, não o selo).
- "Com exigência a cumprir", que continua com a Múltiplus (decisão 5a da 5.3, sem pergunta aberta).
- Semáforo, atrasos, agenda, avisos e resumo mensal da equipe: nada muda (decisão 3).

## 2. O que existe no sistema

- `seloDaEtapa` (`src/lib/etapas-portal-regras.ts`) decide com quem está cada etapa: da empresa quando aguarda documento do cliente ou tem responsável externo; do órgão só em "Sob análise do órgão ambiental"; da Múltiplus nos demais casos, inclusive "Protocolado" (decisão 5a).
- O Painel e o relatório usam a mesma regra: `comQuemEsta` (`src/lib/painel-cliente-regras.ts`) chama `seloDaEtapa`.
- O "em dia" do Painel é outra regra: `classificarObrigacao` marca `emAnaliseOrgao` só para "Sob análise do órgão ambiental", e o que está no órgão não conta como atrasado, mesmo vencido (decisão 2a da 5.3b).
- Os quadros da situação geral somam os atrasados com a empresa e com a Múltiplus; o quadro do órgão conta os itens em análise.
- As funções do portal no banco devolvem o rótulo do status; o selo é calculado na aplicação. **Não há migration.**

## 3. Riscos

- **Números que não fecham.** Se só o selo mudar, uma tarefa "Protocolado" vencida passa a estar "com o órgão" e continua atrasada. Ela entra no total de atrasadas, mas em nenhum quadro, porque os quadros de atraso são só os da empresa e da Múltiplus. O cliente leria "1 atrasada" sem ver com quem. A decisão 2 resolve.
- **Atraso escondido do cliente.** Com a regra do órgão, um protocolo vencido deixa de aparecer como atraso para o cliente. É o mesmo tratamento já aprovado para "Sob análise do órgão": depois de protocolado, o prazo depende do órgão, não da empresa nem da Múltiplus. A equipe continua vendo o atraso (decisão 3).

## 4. Proposta

1. `seloDaEtapa`: "Protocolado" e "Sob análise do órgão ambiental" devolvem `ORGAO`. A ordem das regras continua: etapa com responsável externo segue "Com a sua empresa", como já acontece com "Sob análise".
2. `classificarObrigacao`: `emAnaliseOrgao` passa a valer para as duas situações. Assim o item não conta como atrasado, entra no quadro "Com o órgão ambiental" e mostra "Em análise no órgão" quando o prazo venceu.
3. Os comentários do código que citam a decisão 5a passam a citar esta análise.

## 5. Acesso e dados

Nada muda em quem vê o quê: o cliente continua lendo só os próprios projetos ativos, pelas funções do portal. Não há dado novo, coluna, função SQL nem permissão.

## 6. Critérios de aceite e verificação

- Unitários (`tests/unit/etapas-portal-regras.unit.test.ts` e `tests/unit/painel-cliente-regras.unit.test.ts`):
  - "Protocolado" sem responsável externo dá selo "No órgão" e, com responsável externo, "Com a sua empresa";
  - na trilha, a etapa protocolada aparece como "No órgão";
  - protocolado vencido não conta como atrasado, entra no quadro do órgão e mostra "Em análise no órgão";
  - "Com exigência a cumprir" continua com a Múltiplus e conta atraso.
- Integração (`tests/integration/painel-cliente.integration.test.ts`): uma tarefa "Protocolado" vencida aparece no quadro do órgão, e os números do Painel e do relatório fecham.
- Os testes da equipe que usam "Protocolado" (edição do interno e histórico) continuam passando sem mudança.
- `typecheck`, `lint` e os testes de navegador do portal.
- Atualizar `docs/funcionalidades/area-exclusiva-cliente.md` e o planejamento.

## 7. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Selo** | **1a.** "Protocolado" aparece ao cliente como "No órgão" na trilha, na tabela de etapas, no Painel e no relatório. Decidido pela Talita em 04/12/2026. | — |
| **2. Prazo vencido no protocolado** | **2a.** Segue a regra do órgão: não conta como atraso para o cliente, entra no quadro "Com o órgão ambiental" e mostra "Em análise no órgão". Os números da situação geral fecham. | **2b.** Continua contando como atraso, com um quadro novo de "atrasadas com o órgão". Mostra ao cliente um atraso que nem ele nem a Múltiplus conseguem resolver. |
| **3. Visão da equipe** | **3a.** Nada muda: semáforo, atrasos, agenda, avisos e resumo seguem o prazo da tarefa, e a equipe acompanha o protocolo. | **3b.** Pausar o prazo do protocolado também para a equipe. Muda a régua de avisos e pede outra análise. |

## 8. Implementação (04/12/2026)

- `seloDaEtapa` (`src/lib/etapas-portal-regras.ts`): "Protocolado" devolve o selo do órgão, como "Sob análise do órgão ambiental". Com responsável externo, continua "Com a sua empresa".
- `classificarObrigacao` (`src/lib/painel-cliente-regras.ts`): `emAnaliseOrgao` vale para os dois status (`STATUS_NO_ORGAO`). O protocolado vencido não conta como atraso, entra no quadro "Com o órgão ambiental" e mostra "Em análise no órgão".
- Sem migration e sem mudança nas telas da equipe.

**Testes:**
- `etapas-portal-regras.unit.test.ts`: selo do protocolado com e sem responsável externo e a trilha com "No órgão".
- `painel-cliente-regras.unit.test.ts`: com quem está, protocolado vencido em dia, exigência a cumprir ainda atrasada e situação geral com os quadros fechando com o total.
- `painel-cliente.integration.test.ts`: uma tarefa "Protocolado" vencida no Painel e no relatório (8 obrigações, 4 em dia além dela, 2 no órgão, 50%).
