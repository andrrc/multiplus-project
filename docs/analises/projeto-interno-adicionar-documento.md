# Permitir ao interno adicionar documento ao projeto

**Aprovada por André em 14/12/2026.**

No protótipo, o interno informa o nome do documento e o link do Drive. Hoje ele consulta links. A função de cadastro exige administração e a política de escrita do banco também restringe a operação. Os documentos de projeto podem aparecer no portal do cliente. Um vínculo novo muda, portanto, o conteúdo acessível a terceiros.

## Alcance recomendado

Permitir **inserção de documento operacional de projeto** ao interno com atribuição explícita ao projeto inteiro, com projeto e cliente ativos. O acesso por tarefa ou subtarefa permite trabalhar naquele item e não autoriza escrever na documentação geral. A administração preserva o fluxo atual. Externo, cliente e interno de outro projeto não ganham a ação. A permissão proposta cobre inclusão; edição, desativação, reclassificação e cadastro de documentos gerais do cliente ou de tarefa continuam com suas regras atuais.

O servidor deve receber o ID do projeto, o nome e o link, obter a conta pela sessão e derivar o cliente do projeto. Validar nome e URL HTTPS do Google Drive ou dos editores Google aceitos pelo produto. O fluxo atual da administração aceita links HTTP(S); a restrição proposta vale para o novo formulário do interno. Fixar o tipo operacional na operação. Impedir que um envio troque o cliente, a classificação, a tarefa ou o estado ativo do registro. No banco, conferir a atribuição e os vínculos na mesma operação e conceder apenas o necessário para inserir. Preservar o evento de documento na linha do tempo.

**Visibilidade proposta.** Aplicar ao documento operacional a mesma regra de leitura de um documento de projeto inserido pela administração, inclusive no portal quando já permitido. Informar esse alcance junto a “Salvar”. Coordenar a entrega com a [classificação de documentos comerciais](projeto-interno-proposta.md). O acesso ao arquivo depende também das permissões do Drive. Se a cliente preferir curadoria, a alternativa é exigir aprovação administrativa antes de expor o link no portal; isso requer um novo estado e fluxo de revisão.

**Aceite.** Cobrir inclusão autorizada e consulta após recarregar a página. Testar interno apenas de item, projeto alheio, cliente ou projeto inativo, externo, cliente e atribuição revogada entre abrir o formulário e salvar. Verificar rejeição de vínculo ou classificação divergente pelo servidor e pelo banco, e a visibilidade no portal.

**Decisão de 14/12/2026.** O interno com atribuição ao projeto inteiro pode adicionar documento operacional. A visibilidade segue a do projeto, inclusive no portal do cliente.

Fontes: [cadastro no servidor](../../src/lib/projetos-tarefas.ts), [regras de leitura de documentos](../../prisma/migrations/20261210180000_documentos_da_tarefa_e_duplicar_pela_administracao/migration.sql) e [protótipo](../../telas-novas/colaborador-interno/04-projeto.html).
