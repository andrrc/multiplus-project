# Usuários e atribuições

- **Última revisão:** 2026-09-29, no commit `fe1b5b4` do `staging`.
- **Requisitos:** RF-015, RF-018, RF-019, RF-030, RF-040, RF-041, RF-042; RN-007;
  ADR-007. Prestador de serviço: [análise](../analises/externo-prestador-de-servico.md).
- **Módulos relacionados:** Autenticação e acesso, Clientes, Projetos, Tarefas.

## Visão geral

**Usuários internos** são a Administradora e os colaboradores. Um colaborador só enxerga
o que lhe foi **atribuído**:
- o **Colaborador Interno** (`ADMIN_INTERNO`) é atribuído a **projetos**;
- o **Colaborador Externo** (`ADMIN_EXTERNO`) é atribuído a **tarefas**.

O colaborador externo é **de um cliente** (pessoa envolvida, ADR-007) ou **de um prestador de serviço**, como um laboratório
que atende vários clientes (05/12/2026). O de cliente só recebe tarefas desse cliente; o de prestador, de qualquer cliente.

A Administradora vê tudo e não recebe atribuições. Usuários com perfil `CLIENTE` são
criados pela ficha do cliente (ver `clientes.md`) e não aparecem aqui.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Listar, criar, editar, desativar e reativar usuários | Sim | Não | Não | Não |
| Adicionar e remover atribuições | Sim | Não | Não | Não |
| Cadastrar, editar, desativar e reativar prestador de serviço | Sim | Não | Não | Não |
| Ler prestadores (RLS) | Todos | Todos | Só o próprio | Não |
| Reenviar convite ou gerar link manual | Sim | Não | Não | Não |
| Editar nome e telefone próprios e trocar a própria senha (Meu perfil) | Sim | Sim | Sim | Sim |
| Desativar o próprio acesso | **Não** (bloqueado) | — | — | — |

---

## Funcionalidades

A listagem administrativa apresenta uma tabela no desktop e cartões no celular, mantendo dados, filtros e ações existentes.


### U1. Listar usuários (RF-040)

**Como funciona.**
- **Colunas:** nome (com e-mail e cargo), perfil, **empresa**, o que acessa, **último acesso**, situação do acesso e ações. A linha inteira abre o
  usuário e vira cartão no celular.
- **Filtros:** busca enquanto se digita (nome, e-mail, cargo ou empresa), filtro por empresa, botões de perfil com contagem (inclui **Cliente**), situação do acesso e "Mostrar desativados".
- **Empresa e clientes (16/11/2026):** a lista inclui os acessos do perfil Cliente, só para leitura: o nome abre a ficha do cliente e a ação é "Ver cliente" (o acesso do cliente continua sendo gerido na ficha, RF-029/RF-031). A empresa é a Múltiplus Ambiental para a equipe, o cliente para o portal e para colaboradores externos que vieram de uma pessoa envolvida.
  A contagem dos botões considera a busca e a situação escolhidas.
- **Prestador (05/12/2026):** o externo de prestador mostra o nome do prestador na coluna Empresa, com a etiqueta
  "Prestador". A busca e o filtro por empresa também encontram o prestador.
- **Situação do acesso:** Ativo, Pendente de ativação ou Desativado.
- **Último acesso (18/11/2026):** data e hora do último login bem-sucedido, no horário de Brasília (a ficha do usuário mostra o mesmo dado). Quem ainda não definiu a senha aparece como "Ainda não acessou"; quem já tem senha e entrou antes de o registro existir aparece como "Sem registro" até o próximo login. Só a administração vê esse dado, que não é guardado como histórico: fica só o último momento, sem IP nem aparelho.
- **Alcance:** "Acesso total" para a Administradora, ou as atribuições do colaborador.
- **Alertas:** colaborador sem nenhuma atribuição aparece com o aviso "não vê nada ao
  entrar". Falha no envio do convite também aparece na lista.

**Detalhes técnicos.**
- **Rota:** `/usuarios`.
- **Funções:** `listarUsuarios` e `statusAcesso` (`src/lib/usuarios.ts`); `registrarUltimoAcesso` e `descreverUltimoAcesso` (`src/lib/ultimo-acesso.ts`). A coluna é `usuarios.ultimoAcessoEm`, gravada na autenticação (veja [Autenticação](autenticacao-acesso.md), A1). A página traz a equipe toda e aplica o perfil
  e a situação no servidor da página, para contar cada perfil.
- **Telas:** `usuarios/page.tsx`, `usuarios/filtros-usuarios.tsx` e `src/ui/lista.tsx`.
- **Teste:** `administracao-acesso.unit.test.ts`, com os casos da situação do acesso; `ultimo-acesso.unit.test.ts` e `ultimo-acesso.integration.test.ts`, com o texto da coluna, a gravação no login e quem pode ler.

### U2. Criar usuário e enviar convite (RF-030)

**Como funciona.**
- **Cadastro:** a Administradora informa nome, e-mail, **empresa**, perfil e dados complementares.
- **Empresa antes do perfil (03/12/2026, [análise](../analises/fase4-empresa-antes-do-perfil.md)):** a empresa vem no passo 1 e limita os perfis. Múltiplus Ambiental (equipe): Administração e Colaborador interno. Empresa cliente: Colaborador externo e Cliente. O perfil Cliente não é criado aqui: a tela leva à ficha do cliente. O rodapé resume o acesso ("Carlos Souza verá 1 tarefa de Indústria Alfa Ltda.").
- **Externo:** a empresa dele é o cliente da pessoa envolvida ligada ao usuário (ADR-007). O cadastro cria essa pessoa envolvida na mesma transação, ou reaproveita uma sem acesso do mesmo cliente com o mesmo e-mail. O "Criar acesso" da ficha do cliente abre este formulário com a pessoa preenchida e a empresa travada.
- **Prestador de serviço (05/12/2026, [análise](../analises/externo-prestador-de-servico.md)):** o campo Empresa tem o grupo
  "Prestadores de serviço", com os prestadores ativos e "+ Novo prestador" (nome e CNPJ opcional, gravado junto com a conta;
  nome e CNPJ não se repetem). Com prestador, o passo 2 só oferece Colaborador externo e o passo 3 lista as tarefas de todos os
  clientes. Não cria pessoa envolvida. Prestador desativado não aparece no cadastro novo; na edição, o atual da pessoa aparece
  marcado "(desativado)".
- O telefone opcional é tratado como celular brasileiro: máscara `(DD) XXXXX-XXXX`, com
  suporte a colagem com `+55` e validação de 11 dígitos no servidor.
- **Convite:** o usuário recebe um e-mail para definir a senha, com link válido por
  **7 dias**.
- **Se o e-mail falhar:** o usuário é criado mesmo assim, e o convite pode ser reenviado.
- **Link manual:** a Administradora pode gerar um link de uso único para enviar por outro
  canal.

**Detalhes técnicos.**
- **Rotas:** `/usuarios/novo` e `/usuarios/[id]/editar`.
- **Telefone:** usa `CampoTelefone` (`src/ui/campo-telefone.tsx`) e a validação
  `validarTelefoneCelular` (`src/lib/formatacao.ts`).
- **Funções:** `criarUsuarioInterno`, `reenviarConvite`, `gerarLinkConvite` e
  `enviarConviteDefinicaoSenha`. A regra da empresa fica em `src/lib/empresa-usuario.ts` (perfis por empresa,
  situação do externo diante de um projeto e o texto do resumo); as mensagens de recusa, em `usuarios/mensagens.ts`.
- **Edição:** `atualizarUsuario` também troca a empresa. A troca remove as atribuições de tarefa de outro cliente,
  deixa a pessoa envolvida antiga sem acesso e é recusada enquanto o usuário for responsável por item de outro cliente.
  Passar de cliente para prestador deixa a pessoa envolvida sem acesso e mantém as atribuições; de prestador para cliente,
  vale a regra da troca de cliente. O externo antigo "Sem empresa" pode passar a prestador.
- **Prestadores:** tabela `prestadores` e coluna `usuarios.prestadorId` (migration `20261205010000_prestadores`). Um `CHECK`
  garante que só o externo tem prestador e nunca junto de pessoa envolvida. Funções em `src/lib/prestadores.ts` e
  `src/lib/prestadores-regras.ts`; a lista fica em Configurações → Prestadores de serviço (`configuracoes/prestadores-aba.tsx`),
  com cadastrar, editar, desativar e reativar e a contagem de pessoas ativas. Desativar o prestador não desativa as contas.
- **Token:** o banco guarda só o hash. O link novo invalida o anterior.
- **Testes:** `administracao-acesso.smoke.test.ts`, que cobre o fluxo completo, a falha
  de envio, o reenvio e o link manual.

### U3. Atribuições (RF-041, RN-007)

**Como funciona.**
- **Onde:** na tela do usuário, a Administradora adiciona e remove projetos (para
  Colaborador Interno) ou tarefas (para Colaborador Externo).
- **Efeito:** o colaborador passa a ver o projeto ou a tarefa, e o cliente relacionado.
- **Atribuição automática:** ser responsável por uma tarefa ou subtarefa também dá acesso
  (ver RN-006 em `tarefas.md`).

**Detalhes técnicos.**
- **Rota:** `/usuarios/[id]`.
- **Funções:** `adicionarAtribuicao`, `removerAtribuicao`, `listarAtribuicoesDetalhadas`
  e `granularidadeDoPerfil`.
- **Regras:**
  - projeto só para `ADMIN_INTERNO` e tarefa só para `ADMIN_EXTERNO`;
  - nada para `ADMIN` ou `CLIENTE`;
  - **o externo só recebe tarefas da própria empresa (03/12/2026).** A lista de opções mostra só as tarefas desse
    cliente; o servidor recusa a de outro cliente e a do externo sem empresa; os gatilhos da migration
    `20261203140000_empresa_do_colaborador_externo` recusam a de outro cliente também na escrita direta, inclusive como
    responsável de tarefa ou subtarefa. Teste: `empresa-do-externo.integration.test.ts`.
  - **o externo de prestador recebe tarefas de qualquer cliente (05/12/2026)**, inclusive como responsável. O banco já o
    aceita, porque ele não tem pessoa envolvida. Com o prestador desativado, o servidor recusa item novo ("O prestador de
    serviço deste colaborador externo está desativado.") e as atribuições atuais continuam. Testes:
    `prestadores.integration.test.ts`, `prestadores-regras.unit.test.ts` e `tests/browser/prestador-de-servico.spec.ts`.
- **Testes:**
  - `usuarios-rn007.integration.test.ts`, com 29 casos que cobrem serviço e RLS,
    granularidade e escrita direta recusada;
  - `autenticacao-permissoes.integration.test.ts`, que cobre a visibilidade por perfil.

### U4. Desativar e reativar usuário (RF-039)

**Como funciona.**
- **Desativar:** o usuário desativado não consegue mais entrar, e o histórico dele é
  mantido.
- **Sessão aberta:** a desativação bloqueia o próximo request autenticado e leva a pessoa
  de volta ao login. Se o perfil mudar, o novo perfil vale no request seguinte.
- **Sessão antiga (10/12/2026):** desativar troca a versão da sessão (`versaoSessao`). Ao reativar, a pessoa precisa
  entrar de novo com a senha; antes, o cookie de antes do bloqueio voltava a valer.
- **Cliente desativado (10/12/2026):** reativar o usuário Cliente ou o externo de uma empresa cujo cliente está
  desativado é recusado ("Reative o cliente antes de reativar o acesso."). Desativar continua permitido. Os acessos
  bloqueados junto com a desativação do cliente voltam pela reativação dele, na ficha
  ([análise](../analises/desativar-cliente-bloquear-acessos.md)).
- **Proteção:** a Administradora não pode desativar a si mesma.

**Detalhes técnicos.**
- **Função:** `definirAtivo` com a entidade `usuario`. O caso `auto_desativacao` é
  recusado.
- **Revalidação:** `obterContexto` consulta `ativo` e `perfil` do banco; não confia nos
  claims antigos do JWT para autorização. Ver também `autenticacao-acesso.md`.
- **Testes:** `administracao-acesso.smoke.test.ts` e
  `revalidacao-sessao.integration.test.ts`.

### U5. Meu Perfil (RF-042)

**Como funciona.**
- **Para todos os perfis:** cada pessoa vê os próprios dados, edita o nome e o telefone e troca a senha com a senha atual.
- **Confirmação da troca de senha:** ao salvar a nova senha, o sistema encerra a sessão e mostra “Senha alterada. Entre com a nova senha.” no login, nos quatro perfis.
- **Telefone (Fase 6.4):** opcional, com DDD e nove dígitos. O campo aceita colar um número com `+55` e exibe o formato nacional. Para remover o número, limpe o campo e salve. A administração e o colaborador interno veem a orientação para usar um número de trabalho, pois o contato do coordenador aparece nas Instruções dos externos dos itens dele.
- **Colaborador interno.** Consulta seus projetos e tarefas atribuídos em **O que você acessa**.
- **Colaborador externo.** Consulta suas tarefas e subtarefas em aberto em **Itens atribuídos a você**, pelos mesmos vínculos de **Minhas tarefas**. Cada série aparece uma vez, com a ocorrência aberta de primeiro vencimento. O quadro inclui itens avulsos, em conferência e devolvidos para correção. [Análise aprovada](../analises/externo-perfil-itens-atribuidos.md)
- **Cliente.** Acessa os projetos pelo portal e pelo vínculo com o próprio cadastro de cliente.
- **Primeira senha:** quem ainda não ativou o acesso define a senha pelo link do convite.

**Detalhes técnicos.**
- **Rota:** `/meu-perfil`. Ver [Interface](interface.md#meu-perfil).
- **Edição dos dados:** `atualizarMeusDados` valida os campos alterados e chama `atualizar_meus_dados` sob o contexto autenticado. A função grava apenas o nome e o telefone da conta ativa da sessão, em uma transação. A escrita direta na tabela segue reservada à administração.
- **Senha:** `alterarMinhaSenha` aplica a política de senha (ver [Autenticação e acesso](autenticacao-acesso.md)).
- **Testes:** `meu-perfil-actions.unit.test.ts`, `meu-perfil-rf042.integration.test.ts`, smoke de Administração e Acesso e jornadas de navegador a 375 px.

---

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| — | Não há limitação conhecida para desativação ou atualização de perfil durante uma sessão aberta. | — |
| L1 | Externos cadastrados antes de 03/12/2026 não têm empresa. | Aparecem como "Sem empresa" na lista e na ficha, mantêm as atribuições que já tinham e não recebem item novo até a administração escolher a empresa na edição. O banco não os recusa: só o servidor. |
| L2 | "Último acesso" é a data do **login**, não do último uso. | A sessão dura vários dias: quem continua logado aparece com a data de quando entrou. Registrar também a atividade é uma alternativa descrita na [análise](../analises/ultimo-acesso-e-cadastro-incompleto.md). |
| L3 | O prestador de serviço recebe tarefa de qualquer cliente. | Não há lista de clientes autorizados por prestador (decisão 2a). Quem controla é a atribuição, feita pela administração. No portal, o item com prestador responsável fica "Com a Múltiplus", e o nome dele aparece na trilha como o de alguém da equipe. |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-22 | este commit | A mesma confirmação de troca de senha aparece no login dos quatro perfis após a alteração em Meu perfil. |
| 2026-12-05 | este commit | Colaborador externo de prestador de serviço: cadastro de prestadores em Configurações, "+ Novo prestador" no cadastro do usuário, tarefas de qualquer cliente e etiqueta "Prestador" ([análise](../analises/externo-prestador-de-servico.md)) |
| 2026-12-03 | este commit | Fase 6.4. Telefone editável e opcional em Meu perfil para os quatro perfis. |
| 2026-12-03 | este commit | Empresa antes do perfil no cadastro e na edição; externo só recebe tarefas da própria empresa, conferido no servidor e por gatilhos no banco ([análise](../analises/fase4-empresa-antes-do-perfil.md)) |
| 2026-11-18 | este commit | Coluna "Último acesso" na lista e na ficha ([análise](../analises/ultimo-acesso-e-cadastro-incompleto.md)) |
| 2026-11-16 | este commit | Lista com coluna e filtro de empresa, busca por empresa e acessos de cliente em modo leitura |
| 2026-11-11 | este commit | Adaptar a listagem responsiva de usuários |
| 2026-11-10 | este commit | Iniciar adaptação visual da listagem de usuários |
| 2026-10-27 | este commit | Ocultar “Minhas atribuições” do perfil CLIENTE; o acesso do cliente continua pelo portal |
| 2026-10-27 | este commit | Explicar perfis, atribuições, convites e manutenção de usuários no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-09-16 | `1169d46` | Sprint 3: usuários, atribuições, convites, desativação e Meu Perfil |
| 2026-09-16 | `363d7c2`, `ccb3962` | Campos extras no cadastro e alinhamento de ações na listagem |
| 2026-09-16 | `e8717c8` | Aviso de falha no envio do convite na listagem |
| 2026-09-16 | `41e4198` | Correção da edição do próprio nome, com testes do RF-042 |
| 2026-09-18 | `36bc769`, `29c71ee` | Link manual de convite, aberto em modal |
| 2026-09-18 | `6afd91d` | Organização das ações na lista de usuários |
| 2026-09-30 | `1d88b94` | Máscara e validação do telefone celular; ver [análise](../analises/formatacao-campos-telefone.md) |
| 2026-10-01 | `9bce2c0` | Sessões passam a respeitar a desativação e o perfil atual ([análise](../analises/revalidacao-sessao-usuarios.md)) |
| 2026-11-13 | este commit | Lista, cadastro e detalhe no padrão do protótipo `07-usuarios`: tabela que vira cartões, filtros com contagem, perfis em cartões e rodapé fixo no cadastro |
| 2026-11-13 | este commit | Visual do Meu perfil refeito: avatar, cartões e requisitos de senha conferidos na hora |
