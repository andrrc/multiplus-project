# Painel: quantos dias contam como "vencem nos próximos"

**Status:** opção A aprovada pelo André e implementada em 11/12/2026 (seção 5).

**Origem:** comparação do Painel com o protótipo `02-painel`, item 5. O resto da comparação (visual, limite de 10 itens,
motivo ao rejeitar) foi feito em 11/12/2026, sem mudar regra.

## 1. O problema

A especificação (`telas-novas/sistema-gestao-multiplus/00-especificacao.md`, §4.3) diz que os "X dias" do Painel são "o
mesmo número do amarelo do semáforo, configurado na tela de Configurações", e que as duas coisas nunca podem divergir. O
desenho do protótipo, porém, escreve "Vencem em 7 dias", e o sistema seguiu o desenho: o número 7 está fixo no código.

Hoje o semáforo está configurado com 5 dias (o padrão). Por isso:

| Onde | Janela usada hoje |
|---|---|
| Painel da administradora: indicador e cartão "Vencem nos próximos 7 dias" | 7 fixo, de hoje até daqui a 7 dias (8 dias de calendário) |
| Painel do colaborador interno: indicador "Vencem em 7 dias" e a semana | 7 fixo, de hoje até daqui a 6 dias |
| Lista de tarefas e Minhas tarefas: filtro "Vencem em até N dias" | número do semáforo (hoje até daqui a N dias) |
| Agenda: cor âmbar e legenda "Vence em até N dias" | número do semáforo |
| Selo de prazo em todas as telas ("Em N dias" âmbar ou verde) | número do semáforo |

Consequências que o usuário vê:

1. No Painel, um item que vence em 6 ou 7 dias aparece em "Vencem nos próximos 7 dias" com o selo **verde** ("Em 6 dias"):
   o cartão diz que vence logo, o selo diz que está no prazo.
2. O indicador do colaborador interno leva a `/minhas-tarefas?situacao=proximo`, que filtra pelos N dias do semáforo. Com
   o semáforo em 5, o indicador conta 7 dias e a lista aberta por ele mostra só 5: os números não batem.
3. Os dois painéis contam a janela de jeitos diferentes (até o 7º dia ou até o 6º).

## 2. Opções

**A. Usar o número do semáforo nos dois painéis (recomendada).** O título passa a "Vencem nos próximos N dias", o indicador
a "Vencem em N dias", com a mesma regra do filtro "Vencem em até N dias" (de hoje até daqui a N dias, inclusive). Ao mudar
o número em Configurações, o Painel acompanha. A semana do colaborador interno continua com 7 dias, porque é um calendário
da semana e não uma contagem de vencimentos.

- A favor: segue a especificação; o selo, o filtro, a agenda e o Painel passam a dizer a mesma coisa; o indicador do
  interno bate com a lista que ele abre.
- Contra: com o semáforo em 5, o Painel mostra menos itens que hoje. Se o número for 0 ou 1, o cartão fica quase vazio
  (tratado com o texto de vazio que já existe).

**B. Manter 7 fixo, como no desenho.** Só corrigir o painel do interno para contar até o 7º dia, como o da
administradora.

- A favor: nada muda para quem já usa.
- Contra: continua contrariando a especificação e o selo verde dentro do cartão "vencem logo".

**C. Configuração separada para o Painel.** Um número próprio em Configurações.

- Contra: dado novo (migration) para algo que a especificação manda ser o mesmo número. Não recomendo.

## 3. O que muda na opção A

- `painel/page.tsx` e `painel/painel-interno.tsx`: trocar `DIAS_ADIANTE` por `limites.diasAmareloAte` nos indicadores,
  no título do cartão e na separação; "até dd/mm" acompanha.
- O painel do interno passa a contar até o N-ésimo dia, inclusive, como o filtro.
- Sem migration, sem mudança de permissão. Os testes de `src/lib/painel.ts` já recebem o número de dias como parâmetro;
  entra um teste de navegador com o semáforo configurado em outro número.
- Documentação: `docs/funcionalidades/interface.md` (Painéis), planejamento e decisões.

## 4. Pergunta

1. Seguir a opção A (número do semáforo nos dois painéis)? **Recomendação: sim.** **Aprovada em 11/12/2026.**

## 5. Implementação (11/12/2026)

- `textosJanelaVencimentos(N)` em `src/lib/painel.ts` escreve "Vencem em N dias" / "Vencem nos próximos N dias", com
  "1 dia" / "até amanhã" e "hoje" para 1 e 0.
- Painel da administradora: indicador, título do cartão, texto de vazio e "até dd/mm" usam o número do semáforo.
- Painel do interno: o indicador conta de hoje até o N-ésimo dia, inclusive, e mostra "Tarefas com prazo até dd/mm"; a
  faixa da semana continua com 7 dias.
- Teste: o teste de navegador do Painel lê o número configurado e confere os textos, em vez de mudar a configuração
  (ela é global e mudaria as outras jornadas que rodam em paralelo); os casos 0, 1 e N ficam no teste unitário.
