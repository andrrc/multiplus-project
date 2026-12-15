# Anexo opcional no pedido de conclusão do colaborador interno

**15/12/2026 · Aprovada e implementada.**

Os protótipos do Painel e de Minhas tarefas mostram um campo de arquivos em **Concluir**. Hoje esse diálogo envia apenas o comentário opcional. A tarefa ou subtarefa configurada para exigir comprovantes tem um formulário próprio de envio. O banco autoriza arquivos apenas nesse fluxo, e um pedido pendente com comprovantes pausa o prazo. [Painel 01](../../telas-novas/colaborador-interno/01-painel.html) · [Minhas tarefas 02](../../telas-novas/colaborador-interno/02-minhas-tarefas.html) · [Regra de conferência aprovada](comprovantes-etapa2-prazo.md)

## Recomendação

Permitir ao interno enviar **anexos de apoio** junto ao pedido de conclusão de uma tarefa ou subtarefa própria que esteja aberta e dispense comprovante obrigatório. O arquivo dá contexto à administração, que decide o pedido normalmente. O prazo continua contando, inclusive com um ou mais anexos de apoio. Manter a pausa vinculada aos comprovantes do fluxo de conferência. A alternativa, tratar qualquer arquivo opcional como comprovante, faria o envio do mesmo pedido mudar o semáforo, a Agenda e os avisos só pela presença de um arquivo.

| Caso | Comportamento proposto |
|---|---|
| Item próprio que dispensa comprovante | **Concluir** oferece comentário e **Anexos de apoio (opcional)** no Painel, nas duas abas de Minhas tarefas e no detalhe do item, quando o pedido já é permitido. O diálogo informa que o prazo segue contando. |
| Item que exige comprovante | O formulário **Enviar comprovante** conserva a exigência, a quantidade e a conferência. Um anexo de apoio não satisfaz essa exigência. |
| Interno tem acesso por projeto, mas outra pessoa responde pelo item | Vale a permissão atual do pedido de conclusão. O novo campo fica reservado a itens próprios. |
| Pedido pendente, retirado, confirmado ou devolvido | O arquivo enviado acompanha o pedido original no histórico. A retirada ou devolução permite novo pedido e nova seleção de arquivos. |

A primeira entrega atende o colaborador interno. A administração e o autor com acesso atual ao item podem abrir o arquivo privado. Outros colaboradores e o portal ficam sem acesso ao arquivo. A administração vê o arquivo no pedido e em seu histórico. E-mails e PDFs seguem com os dados que já mostram, sem incorporar o arquivo ou sua URL. [Regras dos pedidos de conclusão](aprovacao-conclusao-tarefas-subtarefas.md) · [Rota atual de arquivos](../../src/app/api/comprovantes/route.ts)

## Dados e validação

- Distinguir no banco anexo de apoio e comprovante. Classificar registros existentes como comprovantes. Manter a contagem usada pela pausa e pela conferência baseada nos comprovantes. Gravar o vínculo entre o arquivo e o pedido na mesma transação do envio.
- Reutilizar o armazenamento privado e as validações de formato, conteúdo e tamanho. Sugestão inicial de até **5 anexos de apoio por pedido**, com **10 MB por arquivo**, usando os formatos já aceitos. O servidor e o banco conferem o vínculo, o perfil, a situação do item e a autoria dos rascunhos. [Limites e formatos atuais](../../src/lib/comprovantes-arquivos.ts)
- Mostrar o progresso do envio e a opção de remover o rascunho antes da confirmação. Se um upload falhar, permitir tentar novamente ou remover o arquivo. O pedido só pode ser enviado depois de os arquivos ainda selecionados ficarem disponíveis. Um arquivo em rascunho só é acessível ao autor autorizado.
- Confirmar no banco que pedidos concorrentes preservam a regra de um pedido pendente por item. Reaproveitar a política atual de arquivos e tratar rascunhos abandonados na rotina de retenção. [Pendências de retenção](../pendencias-antes-producao.md)

## Aceite

- O interno envia uma tarefa atrasada e uma subtarefa própria, com e sem anexo de apoio. A administração lê os arquivos. Os prazos continuam contando e a fila exibe o pedido como aguardando confirmação.
- O fluxo obrigatório aceita seus comprovantes válidos, mantém a quantidade exigida e pausa somente o próprio item. Pedidos antigos conservam a interpretação original.
- Um autor com acesso válido abre o próprio anexo. Outro usuário, o portal e um autor que perdeu o acesso são recusados pelo servidor e pelas regras do banco. Um pedido alheio não aceita vínculo com rascunho.
- Testar reenvio, retirada, falha de upload e submissões simultâneas. Conferir abertura e remoção do rascunho a 375 px e no desktop.

**Decisão para aprovação.** Adotar o anexo de apoio opcional para itens próprios, sem pausa do prazo, com leitura pelo autor autorizado e pela administração e limite inicial de cinco arquivos por pedido.
