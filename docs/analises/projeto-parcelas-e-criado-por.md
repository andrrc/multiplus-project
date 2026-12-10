# Análise: parcelas do valor contratado e "Criado por" no detalhe do projeto

- **Data:** 2026-12-09
- **Pedido original:** comparar `/projetos/[id]` com `telas-novas/sistema-gestao-multiplus/04-projeto.html` e
  desenvolver o que faltar "para que tudo esteja funcionando". O restante da tela já foi alinhado sem mudança
  de dado. Faltam dois itens que exigem campo novo ou registro novo:
  1. o cartão "Valor contratado" mostra "12 parcelas de R$ 6.800,00";
  2. o bloco "Registro" mostra "Criado por".
- **Status:** aprovada pelo André em 2026-12-09 ("Aprovo os dois") e implementada em 2026-12-10 (seção 5).

## 1. Parcelas do valor contratado

**Hoje.** `ValorProjeto` guarda só `valorContratado` (Decimal 14,2), visível só ao ADMIN (RLS e ADR de valor).
Não existe número de parcelas nem forma de pagamento.

**Proposta.**

- Migration nova: `valores_projeto.quantidadeParcelas INTEGER NULL CHECK (quantidadeParcelas BETWEEN 1 AND 120)`.
  Nula significa "não informado" (os projetos existentes ficam assim, sem backfill).
- O formulário de criar/editar projeto ganha o campo opcional "Parcelas" ao lado do valor, validado no servidor
  e montado campo a campo, como o valor.
- O cartão mostra "N parcelas de R$ X" (valor dividido por N, arredondado a centavos) quando N > 1; com N = 1,
  "Pagamento único"; com nulo, nada.
- Mesma RLS da tabela: a coluna nunca sai do ADMIN. A duplicação não copia o valor contratado (regra de 23/11/2026),
  então também não copia as parcelas.
- Testes: unitário do texto/arredondamento; integração do salvar (recusa 0, 121 e não inteiro) e do RLS
  (ADMIN_INTERNO e CLIENTE continuam sem ver a linha).

**Pergunta.** As parcelas são sempre iguais? Se a cliente precisar de valores ou vencimentos diferentes por
parcela, isso vira uma tabela de parcelas e muda o escopo (fica para outra análise).

## 2. "Criado por" no Registro

**Hoje.** A criação do projeto não grava autor: `criarProjeto` não registra evento `CRIADO` em
`historico_itens` (tarefa e subtarefa já registram quando criadas pelo interno) e `Projeto` não tem coluna de
autor. Por isso o bloco "Registro" mostra só "Criado em" e "Última alteração".

**Opções.**

- **A (recomendada): evento `CRIADO` no histórico.** `criarProjeto` chama
  `registrar_historico_item('PROJETO', id, 'CRIADO', NULL, nome, NULL)` e `duplicarProjeto` registra
  `DUPLICADO` (já previsto no CHECK). Sem migration de schema. O "Criado por" lê o autor desse evento.
  A criação também passa a aparecer na linha do tempo do projeto, como acontece com tarefas.
- **B: coluna `projetos.criadoPorId`.** Migration com FK para `usuarios` (SET NULL). Mais direta para
  consultar, mas duplica o que o histórico já guarda e não aparece na linha do tempo.

Em ambas, projetos antigos não têm autor: a linha "Criado por" só aparece quando houver o dado (sem backfill,
porque não dá para saber quem criou).

**Testes:** integração de que criar e duplicar gravam o evento com o autor da sessão; browser de que o
Registro mostra "Criado por".

## 3. Permissões

Nenhuma muda. Valor e parcelas continuam só do ADMIN; o histórico segue a RLS atual de `historico_itens`.

## 4. Decisão pedida

1. Aprovar as parcelas como número inteiro opcional com parcelas iguais?
2. Aprovar a opção A (evento `CRIADO` no histórico) para o "Criado por"?

## 5. Implementação (2026-12-10)

- **Migration** `20261210100000_parcelas_e_criacao_do_projeto`: coluna `valores_projeto.quantidadeParcelas` com CHECK de 1 a
  120 e gatilho `historico_criacao_projeto` (AFTER INSERT em `projetos`). A opção A virou gatilho em vez de chamada em
  `criarProjeto`, porque `registrar_historico_item` só aceita tarefa e subtarefa e o gatilho cobre qualquer caminho de
  escrita. A duplicação sinaliza `app.projeto_duplicado_de` (local à transação) e o evento sai `DUPLICADO`, com o nome do
  original. Sem sessão, o autor é "Sistema", como nos outros gatilhos do histórico.
- **Domínio:** `interpretarQuantidadeParcelas` e `textoDasParcelas` em `src/lib/projeto-detalhe-regras.ts`; `criarProjeto` e
  `atualizarProjeto` validam de novo no servidor; `buscarProjeto` devolve `quantidadeParcelas` e `criadoPor`.
- **Telas:** campo "Parcelas" ao lado do valor em Novo e Editar projeto; o resumo mostra "N parcelas de R$ X" ou "Pagamento
  único"; o Registro mostra "Criado por" quando há o evento; a linha do tempo do projeto mostra "Projeto criado" e "Projeto
  duplicado de <original>".
- **Testes:** `projeto-detalhe-regras.unit.test.ts`, `projeto-parcelas-criacao.integration.test.ts` (perfis permitido e
  negados) e a jornada `jornada-perfis.spec.ts`. `historico-automatico` e `linha-do-tempo` passaram a esperar o evento de
  criação.
