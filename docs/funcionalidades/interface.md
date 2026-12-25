# Interface e legibilidade

## Visão geral

Padrões visuais compartilhados pelo login, painel, telas dos colaboradores e portal.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Usar a interface nas telas acessíveis | Sim | Sim | Sim | Sim |

## Funcionalidades

### Cursor dos botões

O cursor vira uma mão sobre os botões habilitados. Nos campos de arquivo habilitados, a mão também aparece
sobre a área do nome do arquivo e o rótulo que envolve o campo.
Botões desativados e ações com cursor próprio, como ampliar uma imagem, mantêm a indicação específica.
O fundo escurecido mostra a mão quando clicar nele fecha o menu lateral, a janela do link de acesso,
a imagem ampliada ou a confirmação de desativação e reativação do cliente.

### Meu perfil

**Como funciona.** A mesma tela serve aos quatro perfis. No topo do cartão **Meus dados** ficam o avatar com as iniciais, o nome e
o selo do perfil. Nome e telefone são editáveis. E-mail e cargo aparecem para conferência. O botão "Salvar alterações" habilita
quando o nome ou o telefone muda. A administração e os colaboradores internos veem a dica para usar um número de trabalho.
O cartão **Senha** fica
sempre à vista, com os requisitos (8 caracteres, uma letra, um número e as duas senhas iguais) conferidos enquanto a pessoa digita,
e "Alterar senha" só habilita com a senha atual preenchida e todos os requisitos atendidos. Os campos ficam em duas colunas no desktop e em uma no celular.

No perfil interno, o selo vem acompanhado de “Múltiplus Ambiental” e as iniciais do avatar têm 18 px.
**O que você acessa** lista os projetos e as tarefas atribuídos ao interno. Até 900 px, os campos e os requisitos de senha ficam em uma coluna, a ajuda fica abaixo do título de cada cartão e o nome do cliente aparece abaixo da atribuição.

No perfil externo, os cartões têm até 760 px e seguem a mesma disposição em uma coluna até 900 px.
Depois de uma troca de senha bem-sucedida, o externo volta ao login com a confirmação e entra com a nova senha.
**Itens atribuídos a você** abre as tarefas e subtarefas próprias em aberto. A linha de uma série mostra a frequência e abre a ocorrência de primeiro vencimento. As subtarefas abrem em foco. O cabeçalho leva aos contatos das Instruções. [Análise aprovada](../analises/externo-perfil-itens-atribuidos.md)

**Avisos que você recebe** mostra os canais configurados pela administração para o perfil. Os rótulos do externo descrevem a nova atribuição, a resposta aos pedidos e as mensagens da Múltiplus. Ver [Notificações](notificacoes.md).

**Detalhes técnicos.** `meu-perfil/page.tsx` e `formularios.tsx` usam `Cartao`, `Avatar` e `CampoTelefone`. As ações
`atualizarDadosAction` e `alterarSenhaAction` validam os campos no servidor. `jornadas.spec.ts` confere a dica de telefone e a
troca de senha. `colaborador.spec.ts` cobre o perfil a 375 px, incluindo máscara, validação, gravação e remoção do telefone.

### Busca e ordenação nas listas

**Como funciona.** Várias listas ganharam, conforme os protótipos, um campo de busca que vale enquanto se digita, e as tabelas de Tarefas
e Subtarefas ganharam cabeçalhos que ordenam (clicar alterna entre crescente e decrescente; o que não tem valor, como tarefa sem prazo,
fica no fim). A busca ignora maiúsculas e acentos e exige que todas as palavras apareçam. Telas: Tarefas, Subtarefas, Clientes,
Usuários, Meus projetos, Clientes e Minhas tarefas dos colaboradores. Busca, ordem e filtros ficam na URL, então o link pode ser
compartilhado e o botão Voltar funciona.

**Detalhes técnicos.** `src/lib/busca-lista.ts` (busca sobre as linhas que a consulta já entregou), `src/lib/ordenacao-lista.ts`
(`?ordem=prazo` ou `?ordem=-prazo`), `src/lib/lista-tarefas.ts` (busca e ordem de Tarefas e Subtarefas, usada também pelo PDF, para a
exportação levar a mesma lista da tela), `src/ui/campo-busca-lista.tsx` (campo com pausa na digitação, que acompanha o "Limpar filtros") e
`ColunaLista.ordenacao` em `src/ui/lista.tsx`. A busca não amplia acesso: ela só filtra o que o perfil já pode ler.

**Pendências.** O "Novo" do colaborador interno depende da Fase 3b (permissão de escrita). "Minhas / Da equipe", o tipo "Só subtarefas" e o Exportar PDF do colaborador foram feitos em 01/12/2026 (Fase 3); veja `tarefas.md`. A coluna "Pendências" e os demais números do protótipo eram dados ilustrativos e não serão criados. "Cadastro incompleto" (Clientes) e "Último acesso" (Usuários) foram feitos em 18/11/2026; veja `clientes.md` e `usuarios.md`. "Com atraso" (Clientes), "Aguardando outras pessoas" (Minhas tarefas e painel) e "Marcar como não lido" (Avisos) foram feitos em 16/11/2026; veja `clientes.md`, `tarefas.md` e `notificacoes.md`.

### Busca geral

**Como funciona.** A barra superior da administração e do colaborador interno tem o campo "Buscar cliente, projeto ou tarefa". Ao enviar,
abre `/busca?q=` com os resultados agrupados em Clientes, Projetos e Tarefas (até 8 de cada), cada um levando ao registro pela rota do perfil
(`/clientes`, `/projetos`, `/tarefas` para a administração; `/meus-clientes`, `/meus-projetos`, `/minhas-tarefas` para o interno). A busca começa
com 2 letras e procura no nome (e na proposta, nos projetos). No celular, a barra mostra um ícone de lupa que leva a `/busca`, onde está o campo.
O colaborador externo e o cliente não têm busca.

**Detalhes técnicos.** `src/lib/busca-global.ts` roda com o contexto do usuário, então a RLS limita o interno ao escopo dele; só devolve
identificador e nomes, sem dado cadastral ou financeiro, e recusa os outros perfis. `busca/page.tsx` e `busca/campo-busca.tsx` (formulário GET, que
funciona sem JavaScript). A rota `/busca` entra no `MENU` para `ADMIN` e `ADMIN_INTERNO` e fica fora da lista do menu lateral. Testes:
`busca-e-exportacao-projetos.integration.test.ts`, `lista-projetos-busca.unit.test.ts` e as jornadas de navegador.

### Projeto no portal do cliente

**Como funciona.** O detalhe do projeto (`/portal/[id]`) ganhou a trilha "Painel / Projeto", o título com o código e o status, a faixa
de resumo (progresso, início, conclusão prevista, dias restantes e última atualização) e os cartões **Tarefas** (nome, código,
andamento, prazo, responsável e progresso das subtarefas) e **Documentos**.

**Detalhes técnicos.** `portal/[id]/page.tsx` usa só `buscarProjetoPortal`, que já limita o que o cliente enxerga; nenhum dado novo
foi exposto. A trilha de etapas e as atualizações da Múltiplus do protótipo dependem de dados que o portal não entrega (etapas nomeadas,
comentários liberados ao cliente) e ficaram de fora. O filtro Em andamento, Concluídos e Todos da lista de projetos do painel foi
feito em 18/11/2026 (veja [Área exclusiva do cliente](area-exclusiva-cliente.md), C1b).

### Navegação e identidade dos modelos

**Como funciona.** O menu lateral organiza os acessos do perfil em grupos, com os ícones e
as cores dos modelos. A rota atual ganha uma barra verde. No rodapé do menu ficam o avatar
com a inicial, o nome, o perfil e os ícones de Meu perfil e Sair. Há uma barra superior de
64 px: no desktop ela aparece só para a Administradora, com o botão "Novo", que abre atalhos
para Novo projeto, Novo cliente e Novo usuário; no celular ela traz o botão que abre o menu.
No celular o menu abre como gaveta lateral sobre um fundo escurecido, fecha ao navegar, ao
tocar fora ou com Esc. A caixa de avisos aparece como Avisos, com o contador de não lidos.

O menu do colaborador interno mostra **Painel**, **Agenda** e **Avisos** em **Dia a dia**, **Meus projetos** e **Minhas tarefas** em
**Trabalho** e **Clientes** em **Consulta**. Nomes longos do interno quebram linha no rodapé.

**Detalhes técnicos.** `casca-painel.tsx` guarda o estado da gaveta e monta menu, barra e
conteúdo; `layout.tsx` (servidor) entrega o menu, o rodapé e as ações. `navegacao-painel.tsx`
organiza visualmente os itens de `menuDoPerfil`, sem alterar a matriz de permissões nem as
rotas; Meu perfil continua no `MENU` (para a guarda de rota) mas sai da lista, pois fica no
rodapé. `botao-novo.tsx` usa só rotas já existentes. Os ícones estão em `icones-shell.tsx`.
Os rótulos passaram a usar minúsculas ("Colaborador interno", "Meus projetos", "Minhas
tarefas", "Meu perfil"). A paleta de tokens e a tipografia estão na
[identidade visual](../Identidade_Visual_Multiplus.md).

**Pendências desta área.** O seletor de unidade e o botão "Gerar relatório" do cliente e a
barra do colaborador externo dependem de dados e regras ainda não decididos e não foram
criados. A busca geral da barra superior existe (veja "Busca geral"), assim como o Painel e as
Configurações (veja "Painéis e Configurações").

### Listas de projetos, tarefas e subtarefas

**Como funciona.** As três listas seguem o mesmo padrão dos modelos. No desktop, cada uma é
uma tabela dentro de um cartão e a linha inteira abre o registro. No celular cada linha vira
um cartão, sem rolagem lateral. O status aparece como texto com um ponto colorido e o prazo
mostra a data com o selo de situação ("Atrasado N dias", "Vence hoje", "Amanhã", "Em N dias").
Acima da tabela há os filtros, os botões de situação do prazo com contagem (Todos, Atrasados,
Vencem em até N dias, No prazo, Sem prazo), a linha com o total de resultados e o link
"Limpar filtros". As contagens dos botões consideram os demais filtros e não o botão de
situação. Em Projetos a busca é aplicada enquanto se digita, sem botão "Filtrar". Em
Subtarefas continuam o indicador "Em dia", as conclusões aguardando confirmação e o filtro
"Mostrar concluídas e canceladas". Itens abertos aparecem antes dos concluídos e cancelados.

**Detalhes técnicos.** `src/ui/lista.tsx` reúne as peças da tabela responsiva (`TabelaLista`,
`LinhaLista`, `CelulaLista`, `TituloLinha` com link esticado, `StatusPonto`, `CelulaPrazo`,
`ProgressoBarra`). A situação do prazo é decidida por `src/lib/situacao-prazo.ts`, com o mesmo
limite de dias do semáforo, e vai na URL como `situacao`. `filtros-listagens.tsx` (tarefas e
subtarefas) e `projetos/filtros-projetos.tsx` atualizam a URL e a página refaz a consulta no
servidor. O PDF de tarefas e subtarefas ignora o filtro de situação. As classes de botão
ficam em `src/ui/botoes.ts` e `calcularDiasRestantes` passou para `src/lib/datas.ts`
(reexportado por `indicador-dias-restantes.tsx`). Testes: `tests/unit/situacao-prazo.unit.test.ts`,
`tests/unit/filtro-responsavel.unit.test.ts` e a jornada de `tests/browser/jornadas.spec.ts`.

**Pendências desta área.** Nenhuma conhecida. A busca por texto e a ordenação nas colunas (16/11/2026) e, em 18/11/2026, as
etiquetas nas subtarefas, o papel do responsável nas tarefas e a situação do prazo no PDF já existem.

### Lista e ficha de clientes

**Como funciona.** A lista de clientes usa a mesma tabela das outras listas (ID em coluna própria, cliente
com o CNPJ/CPF logo abaixo, segmento, cidade e situação) e vira cartões no celular. Segmento ou cidade vazios
aparecem como "Não informado" em âmbar. A ficha tem trilha de navegação, cabeçalho com ID, documento, segmento,
cidade e "Cliente desde", e um resumo (projetos ativos, próxima conclusão prevista, portal do cliente e data de
cadastro). Abaixo, projetos, pessoas envolvidas e laudo técnico ocupam a coluna principal; dados da empresa,
responsável legal, ponto de contato, portal do cliente e documentos ficam na coluna lateral, que no celular vem
depois. O laudo mostra o selo "Só a administração vê".

**Detalhes técnicos.** `clientes/page.tsx`, `clientes/filtros-clientes.tsx` e `clientes/[id]/page.tsx`, com
`src/ui/cartao.tsx` (`Cartao`, `CartaoLateral`, `BlocoLateral`, `ListaChaveValor`, `NaoInformado`) e `src/ui/lista.tsx`.
As permissões e o mascaramento não mudaram: o telefone continua vindo mascarado da consulta e o resumo do portal,
o laudo e os valores só aparecem para a Administradora. A jornada de `tests/browser/jornadas.spec.ts` abre a ficha
no desktop e a 375 px e confere que não há rolagem lateral.

### Detalhe de projeto e de tarefa

**Como funciona.** As duas páginas seguem o mesmo desenho: trilha de navegação, cabeçalho com o status em botão com
menu, "Editar" e "Desativar", uma faixa de resumo e duas colunas. No projeto, o resumo mostra prazo, progresso com
barra, pendências (itens atrasados e tarefas que vencem dentro do limite do semáforo) e valor contratado; as tarefas
abrem filtradas em "Abertas", com "Todas" a um clique. Na tarefa, o resumo mostra prazo, responsável, subtarefas e
recorrência, e as subtarefas são linhas expansíveis dentro de um cartão. Os comentários ficam em um cartão com
avatar, e a coluna lateral reúne descrição, documentos, configuração e registro. Desativar o projeto ou a tarefa
agora abre uma janela de confirmação; a tarefa deixou de ter o botão "Excluir tarefa" (a ação sempre foi a
desativação, que é reversível).

**Detalhes técnicos.** `projetos/[id]/page.tsx`, `tarefas/[id]/page.tsx`, `projetos/comentarios.tsx`,
`src/ui/cartao.tsx` (`Trilha`, `FaixaResumo`, `CelulaResumo`, `Avatar`), `src/ui/botao-confirmacao.tsx` (janela
`<dialog>` com a ação do servidor) e `src/ui/status-inline.tsx`. `StatusPonto` ficou em `src/ui/status-ponto.tsx`, sem
importar código de servidor, porque o menu de status é um componente de cliente. As ações, permissões e dados não
mudaram. A jornada de `tests/browser/jornadas.spec.ts` abre as duas páginas, cancela a confirmação e confere a
tarefa a 375 px.

**Pendências desta área.** Histórico automático junto dos comentários, duplicar projeto e o "Cobrar responsável" dentro dos avisos dependem de
dados ou regras novas. Em 18/11/2026 entraram "Quem acessa este projeto", o "Exportar PDF" do projeto e a "Próxima ocorrência" da
tarefa; os comprovantes das subtarefas e a rejeição com motivo, em 17/11/2026. O aviso "Atribuição pendente" (subtarefas sem
responsável) já existe na tarefa; o protótipo não traz mais nada com esse nome.

### Lista, cadastro e detalhe de usuários

**Como funciona.** A lista de usuários usa a mesma tabela das outras listas (nome com e-mail e cargo, perfil, o que acessa,
situação com ponto colorido e as ações de cada pessoa) e vira cartões no celular. Acima dela há a busca, a situação do
acesso e botões de perfil com contagem. O cadastro tem etapas em cartões numerados (identificação, perfil de acesso,
atribuições), perfis como cartões selecionáveis e um rodapé fixo que resume o que a pessoa vai ver, com Cancelar e o envio
do convite. O detalhe tem trilha, avatar e a situação em texto com ponto. As etapas numeradas dos formulários de cliente,
projeto e tarefa passaram a usar o mesmo cartão.

**Detalhes técnicos.** `usuarios/page.tsx`, `usuarios/filtros-usuarios.tsx`, `usuarios/usuario-form.tsx`, `usuarios/[id]/page.tsx`
e `SecaoNumerada` em `src/ui/campo.tsx`. As permissões e as ações não mudaram. A jornada de `tests/browser/jornadas.spec.ts`
abre a lista e o cadastro no desktop e a 375 px.

**Pendências desta área.** Nenhuma. A lista única com clientes e externos, o filtro por empresa (16/11/2026), o "Último
acesso" (18/11/2026) e a escolha da empresa antes do perfil no cadastro (03/12/2026, coberta por
`tests/browser/empresa-do-usuario.spec.ts`) já existem.

### Avisos e agenda

**Como funciona.** Os avisos aparecem agrupados por período (Hoje, Ontem, Esta semana e Anteriores), cada um com ícone do tipo,
título, mensagem e horário; os não lidos ganham fundo azul claro e um ponto. Há os botões "Todos" e "Não lidos", com contagem,
e um seletor de tipo. A mesma lista serve à Administradora e aos colaboradores. A agenda mostra o mês com os prazos coloridos
pelo semáforo (atrasado, vence em breve e no prazo), visitas e reuniões em roxo e a próxima ocorrência de tarefa recorrente
tracejada. Clicar no número do dia abre os prazos dele no painel ao lado; é possível alternar entre Mês e Lista, e os filtros de
cliente, projeto e tipo valem na hora. No celular a agenda mostra a lista de prazos por dia.

**Detalhes técnicos.** `notificacoes/lista-avisos.tsx`, `notificacoes/filtros-avisos.tsx`, `notificacoes/page.tsx`,
`minhas-notificacoes/page.tsx`, `src/lib/avisos-agrupamento.ts` (período pelo dia civil em Brasília), `src/lib/avisos-contexto.ts` (janela de 90 dias, trecho, contexto e rótulo do botão),
`agenda/page.tsx`, `agenda/filtros-agenda.tsx` e `src/lib/agenda-itens.ts` (classe de cor de cada item, com o limite do semáforo).
Testes: `tests/unit/avisos-agrupamento.unit.test.ts`, `tests/unit/avisos-contexto.unit.test.ts`, `tests/integration/avisos-contexto.integration.test.ts`, `tests/browser/avisos-contexto.spec.ts`, `tests/unit/agenda-itens.unit.test.ts` e a jornada de
`tests/browser/jornadas.spec.ts`. Na caixa da Administradora, o status do envio de prazos, o semáforo e as preferências por perfil
continuam ao lado da lista até existir a página de Configurações.

**Avisos com contexto (4b-2, 03/12/2026).** Cada aviso mostra "Cliente · Projeto" e, nos comentários, o trecho; o pedido de conclusão pendente com arquivos tem "Ver comprovantes" e o externo vê "Abrir"; a caixa lista os últimos 90 dias, com uma nota.

**Pendências desta área.** O botão "Cobrar responsável" dentro do aviso, que fica para a Fase 6 (com o aviso de item atrasado). A faixa de
atrasados de meses anteriores da agenda foi feita em 23/11/2026. "Marcar como não lido" (16/11/2026), o filtro por responsável e o "Exportar PDF" da agenda
(18/11/2026) já existem.

### Telas do colaborador interno

**Como funciona.** Minhas tarefas é uma tabela (tarefa com código e andamento das subtarefas, projeto e cliente, prazo com selo e
status com ponto) com botões de situação do prazo e contagem. Meus projetos são cartões com o cliente, o status, o anel de progresso,
o prazo com selo, as contagens de tarefas abertas, atrasadas e concluídas e a próxima entrega. O detalhe do projeto e o da tarefa seguem
o mesmo desenho da administradora (trilha, resumo em faixa, cartões e coluna lateral); na tarefa continuam o pedido e a retirada de
conclusão, com o aviso de que a Talita confirma. Os clientes viram uma tabela e uma ficha com projetos acessíveis, dados e documentos.
O que cada colaborador pode ver e fazer não mudou.

**Detalhes técnicos.** `minhas-tarefas/page.tsx`, `minhas-tarefas/[id]/page.tsx`, `meus-projetos/page.tsx`, `meus-projetos/[id]/page.tsx`,
`meus-clientes/page.tsx` e `meus-clientes/[id]/page.tsx`, com `AnelProgresso`
em `src/ui/lista.tsx`. O rodapé do menu deixou de cortar o nome do perfil. O teste `tests/browser/colaborador.spec.ts` entra como
colaborador interno, abre as seis telas e confere que cabem em 1024 e 375 px.

**Pendências desta área.** O "Novo" do colaborador interno e a escrita dele em tarefas (criar, editar, duplicar, cancelar com motivo) ficam para a Fase 3b, depois da confirmação da Talita; o "Cobrar" na aba "Da equipe" foi feito na Fase 4b-1 (02/12/2026), só no item atrasado. Em 23/11/2026 entraram as subtarefas na lista de tarefas com o filtro "Só subtarefas", o "Concluir" na linha (que envia o pedido de conclusão) e as contagens de minhas pendências por pessoa em Meus projetos. Em 01/12/2026 (Fase 3) entraram a aba "Da equipe" em Minhas tarefas (só leitura, com "Conferir"), o Exportar PDF do colaborador (Minhas tarefas, Meus projetos e o projeto) e os comentários da tarefa e do projeto na tela dele; o painel, a agenda e a busca já existem. Em 11/12/2026 Minhas tarefas seguiu o protótipo `02-minhas-tarefas`: contagem nas abas, tipo em lista de seleção, rótulo do tipo e "em <tarefa>" na linha, concluídas escondidas por padrão, "Aguardando confirmação" no fim dos abertos, Concluir com janela de comentário (também no Painel), coluna Responsável com papel e Concluir dos itens dele na aba "Da equipe".

### Tela de tarefas do colaborador externo

**Como funciona.** Quem entra como colaborador externo vê, em Minhas tarefas, uma tela própria feita para o celular: saudação com o
primeiro nome, pílulas de resumo (atrasadas, vencem em breve, devolvidas, para fazer e aguardando conferência) e tarefas e subtarefas próprias em cartões
grandes, agrupadas em "Devolvidas para correção" (com o motivo), "Para fazer", "Aguardando conferência" e "Concluídas". O cartão do item que exige
comprovante mostra quantas fotos ou arquivos são pedidos; no detalhe fica a tela de envio (lista "o que enviar", foto de exemplo quando cadastrada, aviso de privacidade, "Tirar foto",
"Galeria ou arquivo", contador, observação e "Enviar comprovante"), descrita em [Tarefas](tarefas.md) (T6b). A foto é apresentada em tamanho contido e a leitura segue o acesso ao item, sem acesso para CLIENTE. Cada cartão tem uma barra lateral na cor do prazo (vermelho vencido, âmbar próximo, verde no prazo, roxo visita), o nome
do item, seu contexto, a data com o selo de prazo e a recorrência para tarefas. A tarefa mostra o nome do projeto. A subtarefa mostra
o nome da tarefa principal em contexto. Cada cartão conta na situação do próprio item e abre o detalhe daquela entrega.

**Detalhes técnicos.** `minhas-tarefas/page.tsx` escolhe a tela pelo perfil. A consulta `listarItensDoExterno` seleciona os itens próprios sob a RLS,
com prazo e pedido de conclusão por item. A URL da subtarefa inclui o ID da tarefa principal e o ID da subtarefa. O servidor valida os dois IDs
e a responsabilidade atual. O menu do externo tem Minhas tarefas, Avisos, Instruções e Meu perfil. Meus projetos, Clientes e Agenda saem do menu e da rota
(`src/lib/navegacao.ts`, restrição aprovada em 13/11/2026, [análise](../analises/restricao-externo-e-agenda-interno.md)). A tela mostra o
nome do projeto de cada tarefa, mas não o cliente. O teste `tests/browser/colaborador.spec.ts` entra como externo, confere a saudação,
o grupo e a ausência de rolagem lateral a 375 px.

**Navegação no celular (17/12/2026).** A barra inferior do externo oferece **Tarefas, Avisos, Instruções e Perfil**.
Avisos mostra a contagem de não lidos. A ação **Sair** fica no cabeçalho. A barra usa o limite de tela do menu existente e
reserva espaço no rodapé para os botões da página. No desktop, a navegação continua na lateral.
No detalhe do externo, o prazo e o selo de situação aparecem abaixo do título, com a quantidade exigida e a
recorrência quando houver. A conferência continua usando o selo **Enviado em**.

**Instruções de uso.** O externo abre [Instruções](instrucoes.md) pelo menu, com orientação para enviar comprovantes, atalhos para as seções,
vídeo, modelos para baixar e os contatos dos coordenadores dos itens dele. Vídeo e modelos aparecem quando cadastrados.
As mensagens com a Múltiplus seguem na etapa 4c da [análise da etapa 4](../analises/comprovantes-etapa4-instrucoes-foto-mensagens.md).

### Pedidos de prazo no detalhe do item

O botão **Não consigo cumprir este prazo** abre um diálogo com as opções de prorrogação e
impedimento. O cartão **Pedidos de prazo** exibe o estado e a resposta. Na troca de responsável,
o novo colaborador vê apenas a informação de que há um pedido pendente. A administração
e o interno atribuído ao projeto abrem os pendentes pelo bloco **Aguardando sua decisão**
nos seus respectivos painéis.

### Mensagens no detalhe do item

O cartão **Mensagens com a Múltiplus** mostra a conversa do externo com a equipe e a caixa para escrever, a 375 px e no desktop. As mensagens do externo aparecem com fundo neutro e as da equipe com fundo azul; o externo se vê como **Você**. Com o item fechado, o externo lê mas não escreve, e a tela manda para os contatos das Instruções. A equipe vê uma conversa por externo responsável e, quando o responsável mudou, a conversa antiga fica só para consulta. O bloco de comentários internos deixou de aparecer para o externo.

### Painéis e Configurações

**Como funciona.** O **Painel da administradora** (`/painel`, agora a tela inicial) tem quatro indicadores (atrasados, vencem em 7 dias,
aguardando confirmação e itens em dia) e os cartões "Aguardando sua confirmação" (com Confirmar e Rejeitar), "Atrasados", "Vencem nos
próximos 7 dias" agrupados por dia e "Projetos em andamento" com progresso. O **Painel do colaborador interno** (mesma rota, também tela
inicial dele) mostra a semana com as entregas de cada dia, as tarefas atrasadas e as que vencem, "Fazer agora" e "Meus projetos". O
**Painel do cliente** (`/portal`) mostra o total de tarefas concluídas, os projetos em andamento e concluídos e a lista de projetos com
progresso, prazo e última atualização. **Configurações** (`/configuracoes`, só administradora) reúne, em abas, o semáforo de prazos
(com a escala visual) e o envio diário, as notificações por perfil, o atalho para Etiquetas e a aba **Instruções do externo**. A caixa de avisos ficou só com os avisos e um
link "Preferências".

Em 11/12/2026 o Painel da administradora foi conferido com o protótipo `02-painel`. O indicador "Vencem em 7 dias" mostra até que dia vai a
janela ("até 18/12"). As linhas trazem o tipo junto do título e, abaixo, cliente e projeto e o responsável com o ícone de pessoa. A
conclusão aguardando confirmação mostra quem enviou e quando ("Enviado por Carlos hoje, 14:20"), e o Rejeitar abre a mesma janela da
página da tarefa, com o motivo obrigatório. "Vencem nos próximos 7 dias" mostra os 10 primeiros, sem repetir o status, com o dia escrito
"Quinta, 05/11" e "Ver todos os N na agenda" quando há mais. Os indicadores ficam dois por linha abaixo de 900 px e a coluna de projetos
fica ao lado a partir de 1100 px. As linhas de "Aguardando sua decisão" (pedidos de prazo, também no painel do interno) seguem o mesmo
padrão. No mesmo dia, com a [análise aprovada](../analises/painel-janela-vencimentos.md), a janela de vencimentos dos dois painéis deixou
de ser 7 fixo e passou a ser o amarelo do semáforo de Configurações ("Vencem em 5 dias", de hoje até daqui a 5 dias), a mesma
regra do filtro "Vencem em até N dias" e do selo. No painel do interno, a faixa da semana continua com 7 dias.

Ainda em 11/12/2026, o Painel do colaborador interno foi conferido com o protótipo `colaborador-interno/01-painel` (primeira entrega,
itens 1 a 6). A faixa da semana tem uma barrinha por entrega, na cor do prazo, o dia de hoje em destaque e, no celular, rola de lado;
clicar num dia filtra "Fazer agora" pelos itens que vencem nele. Os quatro cartões (Atrasados comigo, Vencem em N dias, Aguardando
outras pessoas e Meus projetos) têm ícone, borda colorida e levam ao bloco correspondente. "Fazer agora" passa a juntar tarefas e
subtarefas dele, em ordem de prazo, sem o que aguarda outras pessoas nem o que já tem pedido de conclusão pendente. Tem as abas Todos,
Atrasados, Hoje e amanhã e Próximos N dias (com contagem, na URL), mostra até 10 itens e, em cada linha, o tipo junto do título, o
círculo na cor do prazo, a data sobre o selo, o atalho Comentar (abre o item) e Concluir, que envia o pedido como em Minhas tarefas
(com comprovante exigido, "Enviar comprovante" leva ao item). "Meus projetos" mostra o anel de progresso na cor do prazo, o selo e
"N itens seus abertos". A saudação diz quantos itens estão atrasados.

Na segunda entrega (itens 7 a 9), o cartão "Para conferir" entrou no lugar de "Meus projetos", e a saudação passou a dizer também
quantos comprovantes ele tem para conferir. **Comprovantes para conferir** lista os pedidos de conclusão que ele mesmo pode decidir
(de colaborador externo, em projeto ao qual ele está atribuído, pela mesma função `pode_decidir_solicitacao_delegada` da página do
item), com a quantidade de arquivos, quem enviou e quando, e Ver, Rejeitar (com o motivo obrigatório) e Confirmar; o bloco some
quando não há nada. **Aguardando outras pessoas** mostra o trabalho parado com o cliente, o órgão ambiental, a administração ou outro responsável. O cartão leva ao bloco, que conta cada item uma vez. Um envio que o próprio interno pode decidir já aparece em **Para conferir**. O botão **Cobrar** da espera segue as permissões vigentes. **Menções e comentários** mostra até 3 avisos de comentário ainda não lidos, com o trecho, contexto, total e link **Avisos**, omitindo a confirmação que o autor recebe ao mencionar.

Desde 15/12/2026, **Itens seus abertos** no cartão de cada projeto usa o total de **Minhas pendências** de Meus projetos, inclusive os itens próprios em espera. **Fazer agora**, a faixa da semana e os cartões de prazo contam o trabalho que a pessoa pode executar. A pausa de prazo continua vinculada ao envio pendente com comprovante. [Análise aprovada](../analises/interno-aguardando-outras-pessoas.md).

**Detalhes técnicos.** `painel/page.tsx` (administradora), `painel/painel-interno.tsx`, `portal/page.tsx` e `configuracoes/page.tsx`, com
`src/lib/painel.ts` (separação de atrasados e vencimentos, com teste), `src/lib/painel-interno.ts` (lista "Fazer agora", filtros,
semana e contagens do interno, com teste em `tests/unit/painel-interno.unit.test.ts`) e `TELA_INICIAL` e `MENU` em `src/lib/navegacao.ts`. Os painéis
reaproveitam as consultas e permissões anteriores. A aba de Instruções tem consultas e permissões [próprias](instrucoes.md).
As expectativas de tela inicial dos testes de navegador, de integração e de smoke foram
atualizadas de propósito. `tests/browser/colaborador.spec.ts` cobre o painel do interno e o do cliente, `tests/browser/painel-colaborador-interno.spec.ts` os
filtros, o dia da semana, o Concluir, a conferência, o Cobrar e as menções do interno, e `tests/browser/painel-administracao.spec.ts` o da
administradora (motivo ao rejeitar, "até dd/mm" e o celular). `painel/decisao-conclusao.tsx` tem o Rejeitar com a janela.

**Pendências desta área.** *Relatórios* do cliente, com geração de PDF e histórico, segue pendente. Também ficaram de fora:
"Novo" com mais opções para o colaborador interno, comprovantes para conferir,
obrigações por responsável, unidades e trilha de etapas no painel do cliente, e a régua de
avisos, o escalonamento e o resumo mensal em Configurações. A agenda do colaborador interno foi aberta em `/minha-agenda` (veja [Agenda](agenda.md)).

### Recuperar e definir senha

**Como funciona.** As telas de "Esqueci minha senha" e "Definir senha" seguem o visual do
login: painel com foto ao lado, formulário centralizado, aviso de erro e de sucesso no
padrão dos modelos. Ao definir a senha, há o botão Mostrar/Ocultar e os requisitos da senha
são marcados enquanto se digita.

**Detalhes técnicos.** `src/app/auth-shell.tsx` reaproveita o CSS do login
(`src/app/login/login-reference.css`, escopo `.login-reference`). Os formulários usam as
classes desse CSS (`.field`, `.btn`, `.alert`, `.notice`, `.reqs`), pois o reset do escopo
anula utilitários de espaçamento do Tailwind dentro dele. As regras de senha e os fluxos não
mudaram. A jornada de navegador em `tests/browser/jornadas.spec.ts` cobre a definição de senha.

### Alinhamento do painel em telas largas

**Como funciona.** O conteúdo do painel começa junto à margem interna ao lado do menu, mesmo em monitores largos, mantendo a largura máxima de 1280 px.

**Detalhes técnicos.** O layout compartilhado em `src/app/(painel)/layout.tsx` alinha à esquerda o conteúdo das páginas do painel. Não altera permissões ou dados.

### Rolagem horizontal das tabelas

**Como funciona.** As tabelas largas mantêm rolagem interna e podem ser acessadas pelo teclado, sem exibir uma mensagem adicional instruindo o usuário a deslizar para ver outras colunas.

**Detalhes técnicos.** `src/ui/rolagem-horizontal.tsx` mantém a região com `overflow-auto`, rótulo acessível e foco por teclado. A medição do excesso de largura e a dica visual foram removidas. A mudança é apenas de interface e não altera dados ou permissões.

### I1. Escala de texto

**Como funciona.** A interface usa a escala dos modelos da Múltiplus, com texto-base de
14 px e controles que mantêm área mínima de toque. O zoom e o tamanho de texto
configurados no navegador continuam disponíveis.

**Detalhes técnicos.** `src/app/globals.css` define o texto-base em `rem`; as classes
utilitárias especificam os demais tamanhos. A escala ampliada anteriormente foi
substituída para acompanhar as referências aprovadas de 2026-11-10.

### I2. Tipografia compartilhada

**Como funciona.** As telas usam IBM Plex Sans em textos, campos, botões e números,
conforme os modelos de referência da Múltiplus. A migração visual das telas segue
por etapas; a escala de tamanhos existente permanece até cada tela ser adaptada.

**Detalhes técnicos.** `src/app/layout.tsx` carrega os arquivos locais com
`next/font/local`; os tokens de interface e leitura em `src/app/globals.css`
utilizam a mesma família. Arquivos e licença estão em `src/app/fonts/ibm-plex-sans`.
Não há mudança de dados ou permissões.

### I3. Dependência do framework atualizada por segurança

**Como funciona.** A aplicação usa uma versão corrigida do Next.js para atender a uma
recomendação de segurança do framework. Esta atualização não altera as telas nem as
permissões dos perfis.

**Detalhes técnicos.** `next` e `eslint-config-next` estão fixados em `16.4.1` em
`package.json`, com as dependências resolvidas em `package-lock.json`. A atualização
corrige o alerta [GHSA-673q-mjm6-r5xr](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr).
Verificação: Prisma Client, typecheck, lint e suíte completa. A auditoria de produção
continua apontando vulnerabilidades transitivas em MinIO e Prisma; a correção automática
exige mudanças incompatíveis e deve ser avaliada separadamente.

## Limitações e pendências conhecidas

- Telas internas precisam de conferência visual com sessão autenticada.
- As telas individuais ainda precisam ser conferidas após a mudança da escala compartilhada.
- E-mails e materiais impressos usam suas próprias escalas.
- **Migração para os protótipos de `telas-novas/` (iniciada em 13/11/2026).** A meta é copiar o
  visual por inteiro. O mapa de cada protótipo, a página real e a situação está em
  [mapeamento](../mapeamento-telas-talita.md). Ficam como pendência, por exigirem dado, regra ou
  permissão: parada do prazo durante a conferência e pedido de prazo (etapas 2 e 3 dos
  comprovantes; o envio e a conferência já existem), cobrança de responsável, histórico
  automático, régua de avisos, resumo mensal, PDF de relatório do cliente, unidades e Drive do
  cliente, "Ver como cliente", último acesso, duplicar e
  exportar projeto, pausa de prazo, status "A iniciar" de subtarefa e pedidos de prazo do
  colaborador externo.
- A restrição de menu e de dados do colaborador externo e a agenda do colaborador interno
  (`/minha-agenda`) foram aprovadas em 13/11/2026 e já estão aplicadas ([análise](../analises/restricao-externo-e-agenda-interno.md)).
  Qualquer nova mudança de permissão continua exigindo análise aprovada antes.

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-25 | este commit | Cursor no campo de arquivo completo e confirmação de exclusão em linha própria no catálogo de etiquetas. |
| 2026-12-24 | c11e9a9 | Cursor de mão nos fundos clicáveis de janelas e do menu lateral. |
| 2026-12-24 | c2bab8b | Cursor de mão nos botões habilitados em todos os perfis. |
| 2026-12-11 | este commit | Minhas tarefas do colaborador interno alinhada ao protótipo `colaborador-interno/02-minhas-tarefas` (veja `tarefas.md`); componente `minhas-tarefas/botao-concluir.tsx` com a janela do Concluir, usado também no Painel; o filtro de tipo de `FiltrosListagens` virou lista de seleção |
| 2026-12-09 | de522f9 | A regra base de h1–h4 (fonte, peso, altura de linha, espaçamento entre letras e margem zero) foi para `@layer base` no `globals.css`. Fora da camada ela vencia os utilitários e anulava `mt-*`, `mb-*`, `tracking-*` e `leading-*` dos títulos em todo o sistema; agora o que está na classe vale. |
| 2026-11-23 | este commit | Minhas tarefas do colaborador interno com subtarefas, filtro de tipo e "Concluir" na linha; minhas pendências em Meus projetos; faixa de atrasados na agenda |
| 2026-11-18 | este commit | Acabamentos da lista e do detalhe da administração: papel do responsável, etiquetas nas subtarefas, próxima ocorrência, quem acessa o projeto, filtro por responsável e PDF da agenda, PDF do projeto e filtro do portal |
| 2026-11-17 | este commit | Tela de tarefas do externo em grupos (devolvidas, para fazer, aguardando conferência, concluídas) e tela de envio de comprovante |
| 2026-11-16 | este commit | Busca de texto e ordenação nas listas (Tarefas, Subtarefas, Clientes, Usuários e as dos colaboradores) |
| 2026-11-13 | este commit | Busca geral na barra superior (`/busca`), filtro de cliente e Exportar PDF na lista de projetos |
| 2026-11-13 | este commit | Menu do colaborador externo reduzido a tarefas, avisos e perfil; agenda do interno em `/minha-agenda` |
| 2026-11-13 | este commit | Rótulo do perfil ADMIN passa a "Administração" (neutro) nas telas; mensagens de erro de domínio não mudaram |
| 2026-11-13 | este commit | Refazer o Meu perfil (todos os perfis) e o detalhe do projeto no portal do cliente conforme os protótipos |
| 2026-11-13 | este commit | Criar o Painel (administradora e colaborador interno), o Painel do cliente e as Configurações, e passar o Painel a tela inicial |
| 2026-11-13 | este commit | Tela própria de tarefas do colaborador externo, só visual e sem restringir menu nem dados |
| 2026-11-13 | este commit | Refazer as telas do colaborador interno no padrão dos protótipos (ver [Tarefas](tarefas.md), [Projetos](projetos.md) e [Clientes](clientes.md)) |
| 2026-11-13 | este commit | Ajustes da conferência visual contra os protótipos: seta pequena nos seletores, botões de 32 px nos cabeçalhos de cartão e nas ações dos avisos, colunas alinhadas nas linhas de tarefa e subtarefa (só em telas largas), ID em negrito na lista de clientes, resumo da ficha sem data repetida, formulário de usuário em duas colunas e correção de um erro de serialização na agenda |
| 2026-11-13 | este commit | Refazer a caixa de avisos e a agenda no padrão dos protótipos (ver [Notificações](notificacoes.md) e [Agenda](agenda.md)) |
| 2026-11-13 | este commit | Refazer lista, cadastro e detalhe de usuários no padrão do protótipo (ver [Usuários](usuarios.md)) |
| 2026-11-13 | este commit | Refazer o detalhe de projeto e de tarefa no padrão dos protótipos, com confirmação ao desativar (ver [Projetos](projetos.md) e [Tarefas](tarefas.md)) |
| 2026-11-13 | este commit | Refazer a lista e a ficha de clientes no padrão do protótipo (ver [Clientes](clientes.md)) |
| 2026-11-13 | este commit | Refazer as listas de projetos, tarefas e subtarefas no padrão dos modelos: tabela que vira cartões no celular, status com ponto, selo de prazo com data e filtro de situação com contagem |
| 2026-11-13 | este commit | Refazer o shell: menu com rodapé de avatar, barra superior com "Novo" (Administradora), gaveta no celular e telas de senha no padrão do login |
| 2026-11-13 | este commit | Aplicar a base visual dos protótipos: tokens `ink`, `faint`, `linha-forte` e `ambar-cl`, raios 8/6/5 px, selo de prazo claro ("Em N dias", "Amanhã"), selos e status sem borda, campos com foco em anel azul, fim do lilás em "A iniciar" e das bordas laterais coloridas decorativas |
| 2026-11-13 | este commit | Adotar os protótipos de `telas-novas/` como fonte da verdade visual: regras de `AGENTS.md` §6 e da [identidade visual](../Identidade_Visual_Multiplus.md) atualizadas (raios 8/6/5 px, sombras só em camadas flutuantes, botão azul-escuro, IBM Plex Sans) e [mapa das telas](../mapeamento-telas-talita.md) corrigido |
| 2026-11-10 | este commit | Adaptar a apresentação da tela compartilhada de perfil |
| 2026-11-10 | este commit | Iniciar adaptação da identidade visual pela tipografia compartilhada |
| 2026-11-03 | este commit | Remover a dica “Deslize para ver as demais colunas” das tabelas com rolagem horizontal |
| 2026-11-03 | este commit | Alinhar conteúdo do painel à margem interna em telas largas |
| 2026-10-29 | este commit | Carregar Raleway e Montserrat por arquivos locais para remover a dependência de fontes remotas no build ([análise](../analises/falha-build-fontes-nextjs.md)) |
| 2026-10-27 | este commit | Documentar fluxos e decisões do código em português do Brasil ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-23 | este commit | Atualizar Next.js e eslint-config-next para 16.4.1 por segurança ([análise](../analises/atualizacao-seguranca-nextjs.md)) |
| 2026-10-21 | este commit | Aplicar Raleway, Montserrat e Droid Serif por papel visual, mantendo os tamanhos atuais |
| 2026-10-21 | 0df5f7d | Ampliar novamente os textos, de 10% para 20% sobre a escala original, a pedido do usuário |
| 2026-10-21 | b7bb72e | Ampliar textos em 10% após relato da Talita; análise dispensada por ser exclusivamente visual |
