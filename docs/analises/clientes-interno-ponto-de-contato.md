# Ponto de contato na ficha do cliente do interno

**Aprovada e implementada em 15/12/2026.**

O [protótipo 06-clientes](../../telas-novas/colaborador-interno/06-clientes.html) mostra nome, cargo, e-mail e telefone do ponto de contato. A ficha contextual omitia o bloco. O RF-020 reserva à administração o telefone do responsável legal e do ponto de contato.

## Recomendação

Mostrar **nome, cargo e e-mail cadastrado como ponto de contato** quando preenchidos. Um endereço de e-mail válido pode abrir o programa de correio com um link. O cartão fica disponível ao **interno com atribuição explícita a pelo menos um projeto inteiro com cadastro ativo no cliente**, com cliente e conta ativos. O status do projeto segue o critério de acesso de **Quem acessa este projeto**. A leitura vem do cadastro de Ponto de Contato da empresa. Na ausência desse registro, a ficha segue sem o cartão, inclusive para pessoa física.

O telefone continua restrito pela regra vigente. A consulta do cartão devolve somente os três campos aprovados. Dados do responsável legal, endereço e outros dados cadastrais ficam fora da consulta. Comparar nome ou e-mail com o cadastro de acesso fica fora do bloco, pois o ponto de contato e a conta do portal são cadastros distintos.

## Implementação e aceite

Usar leitura restrita no servidor e verificar a atribuição no banco a cada consulta. O retorno permite preencher o cartão e o link de e-mail com os valores do próprio cliente. Na interface, omitir campos vazios e usar o cartão somente quando houver pelo menos um dado permitido.

- Conferir o interno com projeto inteiro, o interno que chega só por item, o externo e o cliente. Cobrir revogação da atribuição, cliente ou projeto desativado e acesso direto à ficha.
- Conferir registro completo, incompleto e ausente. Verificar que a consulta autorizada entrega nome, cargo e e-mail e que o telefone permanece protegido inclusive no retorno do banco.

[Regra de acesso a contatos](../funcionalidades/clientes.md#c5-mascaramento-de-dados-sensíveis-rf-020) · [Consulta atual da ficha](../../src/lib/clientes.ts)
