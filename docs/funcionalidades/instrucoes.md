# Instruções do colaborador externo

## Visão geral

A página **Instruções de uso** reúne as orientações de envio de comprovantes e os contatos de apoio. A administração pode mudar o
vídeo, o contato geral, o link da política de privacidade e os modelos sem alterar o código.

## Quem pode fazer o quê

| Ação | Administração | Colaborador interno | Colaborador externo | Cliente |
|---|---|---|---|---|
| Abrir `/instrucoes` | — | — | Sim | — |
| Configurar conteúdo, cadastrar e desativar modelos | Sim | — | — | — |
| Baixar um modelo ativo | Sim | — | Sim | — |
| Consultar os coordenadores dos próprios itens nas Instruções | — | — | Sim | — |

## Conteúdo e configuração

**Como funciona.** Abra **Configurações → Instruções do externo** para editar o vídeo do YouTube ou do Google Drive, o contato geral
e o link HTTPS da política de privacidade. Os campos são opcionais. O externo vê as orientações, os títulos das perguntas frequentes
e os contatos. O sumário acompanha as seções disponíveis. Sem vídeo ou modelos ativos, as respectivas seções ficam ocultas.
Sem URL da política, a seção de privacidade apresenta só o texto de orientação. O nome do contato geral aceita até 120
caracteres. Se preenchido, o telefone precisa estar no padrão brasileiro com DDD para gerar o link de WhatsApp.

**Prazos e avisos.** O texto usa a antecedência padrão, a configuração da véspera e a frequência de avisos de atraso. Os canais
habilitados para o colaborador estão no quadro **Avisos que você recebe**, em Meu perfil. O prazo do item fica
pausado enquanto há comprovante aguardando conferência. Se o item voltar para correção, o prazo volta a contar.

**Detalhes técnicos.** A configuração usa a linha `id = 1` de `configuracoes_instrucoes`. A página e as Server Actions verificam o
perfil no servidor, e o banco limita a gravação à administração. O servidor constrói o endereço do iframe a partir do identificador
do vídeo. O CSP permite frames de `www.youtube-nocookie.com` e `drive.google.com`. O vídeo no serviço de origem precisa permitir
incorporação e estar acessível aos colaboradores.

## Modelos

**Como funciona.** A administração cadastra até 10 modelos ativos, com título de até 120 caracteres e arquivo de até 10 MB.
São aceitos os formatos dos comprovantes: JPEG, PNG, WebP, PDF, CSV, XLS, XLSX, DOC e DOCX. Desativar retira o arquivo da lista do
externo e bloqueia o download. A administração vê o registro desativado no histórico.
Quando a seleção está habilitada, o cursor vira uma mão em todo o campo **Arquivo do modelo**, inclusive no rótulo.

**Detalhes técnicos.** O tipo é conferido pelo conteúdo com o mesmo detector dos comprovantes. O bucket privado guarda os objetos
com chaves próprias. O banco mantém metadados e autoria em `modelos_instrucao` e aplica o limite de ativos em cadastros concorrentes.
A rota `/api/instrucoes/modelos/[id]` consulta o registro com RLS antes de ler o objeto e responde sem cache e com `nosniff`.
Acessos recusados, IDs inexistentes e modelos desativados recebem 404. Os links da interface baixam o arquivo.
O acesso direto pode abrir imagens e PDF, e os formatos de planilha
e documento são sempre baixados.

## Contatos

**Como funciona.** Aparecem os internos ativos atribuídos aos projetos das tarefas e subtarefas abertas e ativas do externo.
A lista de cada coordenador mostra cada nome de item uma vez, inclusive em séries recorrentes. O botão de WhatsApp aparece para
números no padrão brasileiro. Para itens sem coordenador,
o externo pode usar o contato geral. Quando não há telefone nem e-mail geral cadastrado, aparece a orientação de usar o e-mail do aviso.

**Detalhes técnicos.** `contatos_do_externo()` devolve apenas nome, telefone e IDs e nomes dos itens. A função verifica o usuário logado
e a atribuição ou responsabilidade de cada item, incluindo a distinção entre a subtarefa do externo e a tarefa pai visível por contexto.
Outros perfis recebem uma lista vazia. O botão abre um link `wa.me`.

## Limitações e pendências

- A Talita aprovou (02/12/2026) o uso do telefone cadastrado do coordenador, **desde que seja um número de trabalho**: cada
  coordenador precisa cadastrar o dele no usuário. Se a frase sobre a visibilidade de atrasos voltar ao texto, deve dizer "coordenação", não "diretoria".
- O contato geral da Múltiplus ainda não foi cadastrado: a Talita preenche em Configurações → Instruções do externo.
- A política de privacidade ainda **precisa ser elaborada** (a Talita confirmou em 02/12/2026). O texto das Instruções, que informa o registro do último acesso e as mensagens escritas nas tarefas, depende dela e da revisão jurídica.
- As orientações acompanham os avisos e contatos disponíveis. Em 30/11/2026, as perguntas "Enviei a foto errada" e "Esta tarefa não é minha" passaram a mandar o externo escrever em "Mensagens com a Múltiplus" (etapa 4c), e os contatos ficam para a tarefa já concluída. A régua de avisos tem entrega própria (Fase 6).

## Histórico

- 17/12/2026 — Alinhamento ao `03-instrucoes`. Seção **Prazos e avisos** revisada, largura de até 760 px, ícones nos modelos e sinais de abrir e fechar no FAQ.
- 30/11/2026 — Etapa 4b dos comprovantes. Página de Instruções, aba de administração, RLS, modelos, vídeo incorporado e contatos.
  [Análise aprovada](../analises/comprovantes-etapa4-instrucoes-foto-mensagens.md) e [tarefa](../tarefas/etapa4b-instrucoes.md).
