# Cobrança na caixa de Avisos do colaborador interno

**15/12/2026 · Aprovada e implementada.**

O protótipo de Avisos do interno mostra **Cobrar responsável** em um aviso de atraso. Hoje o responsável já recebe os avisos regulares de seus próprios itens. A régua envia a escalada à administração e oferece a cobrança nesse aviso. O interno atribuído ao projeto inteiro já pode cobrar pelo detalhe do item e pelos demais atalhos autorizados. Só mostrar um botão nos avisos atuais do interno deixaria de fora os atrasos de outras pessoas, que são o motivo da cobrança proposta. [Protótipo 08](../../telas-novas/colaborador-interno/08-avisos.html) · [Régua aprovada](fase6-avisos-e-preferencias.md) · [Regra de cobrança](fase4-cobrar-responsavel.md)

## Recomendação

Enviar **Atraso na equipe** no marco de escalada já configurado. O aviso chega uma vez por item, prazo e destinatário aos internos com conta ativa e atribuição explícita ao projeto inteiro. O item precisa estar aberto, ativo e vencido, com outra pessoa ativa que possa receber a cobrança. A escalada da administração e os lembretes regulares ao responsável seguem a régua vigente.

| Situação | Resultado proposto |
|---|---|
| Tarefa ou subtarefa de outro responsável passa do marco de escalada | Cada interno elegível do projeto recebe um aviso com **Abrir registro** e **Cobrar responsável**. A subtarefa abre expandida no detalhe da tarefa. |
| O próprio interno é um dos responsáveis | Recebe o aviso pessoal da régua, conforme a preferência vigente. A escalada da equipe fica para os internos que coordenam o projeto e não respondem pelo item. |
| Prestador sem conta ativa, interno com acesso só por item ou projeto desativado | Esse vínculo não gera envio nem oferece cobrança na caixa do interno. |
| Prazo prorrogado, item encerrado ou envio em conferência | O aviso já recebido permanece na caixa. O botão desaparece quando o item deixa de atender às condições da cobrança daquele prazo. |
| O interno perde a atribuição depois de receber o aviso | A caixa mostra apenas o aviso genérico. O título gravado usa **Atraso na equipe** e o nome do item e seu contexto são resolvidos na leitura, quando o acesso ainda existe. A abertura do registro e a cobrança passam pelas mesmas verificações de acesso do item. |

Recomendo um tipo de aviso próprio, **Atraso na equipe**, para que a administração possa configurar esse canal sem mudar os lembretes pessoais. Habilitar inicialmente **Sistema** e deixar **E-mail** desligado para o perfil interno. Usar o marco e o fuso da régua existente, com chave de deduplicação por destinatário. Na ativação, considerar os marcos novos a partir da publicação e evitar uma leva de avisos sobre atrasos já escalados. [Implementação da régua](../../src/lib/regua-prazo.ts) · [Consulta atual dos avisos](../../src/lib/notificacoes.ts)

## Ação no aviso

- Mostrar a ação após verificar a propriedade do aviso, a atribuição atual ao projeto e o estado e vencimento do item. Resolver os destinatários pela regra de cobrança vigente. Uma mudança de responsável é reavaliada antes do clique e também no servidor.
- Reaproveitar a cobrança com registro no histórico e o limite compartilhado de **uma cobrança por item a cada 24 horas**, inclusive quando feita pelo Painel, por outra pessoa ou pela administração. O aviso vira lido quando a cobrança é registrada. Se a cobrança for recusada, mostrar o motivo e conservar o estado de leitura. Se o registro ocorrer e um canal falhar, apresentar o mesmo retorno do fluxo atual e impedir nova cobrança durante o intervalo.
- Validar a ação no servidor e no banco, usando o aviso da própria conta como origem quando o clique vier da caixa. O cliente e o externo continuam fora da lista de destinatários deste aviso de coordenação.

## Aceite

- Testar tarefa e subtarefa, dois internos do mesmo projeto, interno responsável pelo item, interno de outro projeto e interno com acesso apenas a um item. Verificar o primeiro marco, a repetição da rotina, a deduplicação, a prorrogação e a conferência.
- Confirmar a ação em celular e desktop, o link da subtarefa e o estado lido. Testar retirada de atribuição, troca de responsável, ausência de conta ativa e envio simultâneo pelo aviso e pelo detalhe.
- Verificar que a administração continua recebendo a escalada vigente e que o responsável recebe a cobrança uma vez pelo caminho já previsto para sua conta.

**Decisão para aprovação.** Adotar a escalada para os internos do projeto inteiro que não respondem pelo item, com preferência própria, aviso no sistema por padrão e a cobrança existente dentro da caixa.
