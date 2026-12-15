# Pessoas da empresa na ficha do cliente do interno

**Aprovada e implementada em 15/12/2026.**

O [protótipo 06-clientes](../../telas-novas/colaborador-interno/06-clientes.html) traz nome, função e situação de acesso das pessoas da empresa. Antes da mudança, a ficha do interno entregava dados cadastrais mínimos, projetos e documentos. **Quem acessa este projeto** e **Quem acessa esta tarefa** já tinham listas nominais reduzidas para o interno com atribuição ao projeto inteiro. O cartão da ficha abrange o cadastro da empresa.

## Recomendação

Mostrar o cartão somente ao **interno explicitamente atribuído a pelo menos um projeto inteiro com cadastro ativo no cliente**, com conta e cliente ativos. O status do projeto segue o mesmo critério de acesso usado em **Quem acessa este projeto**. A consulta deve verificar esse vínculo a cada leitura. O restante da ficha continua disponível conforme as permissões atuais, inclusive para quem chega por tarefa ou subtarefa.

Mostrar as **pessoas envolvidas ativas já cadastradas naquela empresa**, com nome de exibição, função ou cargo quando preenchido e situação da conta externa vinculada. Exibir **Sem acesso** se não houver conta, **Convite pendente** quando a conta aguarda ativação, **Acesso bloqueado** se a conta estiver inativa e **Colaborador externo** se a conta estiver ativa e habilitada. Quando a pessoa tiver itens em projetos visíveis ao interno, pode aparecer um total por tipo, contando cada tarefa ou subtarefa visível uma vez.

As contas do portal aparecem em uma única linha com o nome da empresa quando houver conta de cliente ativa, incluindo convite pendente. A linha segue o agrupamento já aprovado para projeto e tarefa. Um prestador de serviço cadastrado separadamente só entra quando também constar no cadastro de pessoas envolvidas da empresa, pelas mesmas condições do cartão. O cartão entrega nome, função, situação e contagens autorizadas. E-mails, telefones, identificadores pessoais, datas de convite e ações de gestão ficam restritos ao fluxo administrativo.

## Implementação e aceite

Usar consulta própria sob o contexto restrito, com verificação de conta, empresa, projeto e atribuição no banco. Unificar os vínculos da pessoa com sua conta antes de devolver o resumo. Consultas públicas de usuários e as permissões de gestão seguem as regras vigentes.

- Cobrir conta ativa, pendente, bloqueada, pessoa sem conta e pessoa desativada. Verificar uma única linha por pessoa e uma única linha para várias contas de portal.
- Conferir responsabilidade por pessoa ou conta, inclusive quando ambas representam a mesma pessoa. Um item de projeto inacessível fica fora dos totais.
- Testar o interno atribuído ao projeto inteiro, o interno de um item, o interno alheio, o externo, o cliente e a revogação da atribuição. Verificar o conteúdo retornado no banco e o cartão no celular.

[Consulta atual da ficha](../../src/lib/clientes.ts) · [Acessos do projeto](projeto-interno-quem-acessa.md) · [Acessos da tarefa](tarefa-interno-quem-acessa.md)
