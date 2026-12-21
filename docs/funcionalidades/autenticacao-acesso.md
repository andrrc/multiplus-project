# Autenticação e acesso

- **Última revisão:** 2026-10-23, nome do remetente compartilhado de e-mail e ordem do botão do convite (hardening do login e cabeçalhos em 2026-10-08).
- **Requisitos:** RF-011, RF-014, RF-031, RF-032, RF-043, RF-050.
- **Módulos relacionados:** Usuários, Clientes.

## Visão geral

Todos entram com **e-mail e senha**. Ninguém escolhe a própria senha no cadastro: ela é
definida pelo **link do convite**. Quem esquece a senha recebe um link de recuperação por
e-mail.

Depois do login, cada perfil cai na **sua tela inicial** e só vê no menu o que pode
acessar.

## Tela inicial e menu por perfil (RF-043)

| Perfil | Tela inicial | Menu |
|---|---|---|
| `ADMIN` | Painel (`/painel`) | Painel, Agenda, Avisos, Projetos, Tarefas, Subtarefas, Clientes, Usuários, Etiquetas, Prazos e notificações, Meu perfil |
| `ADMIN_INTERNO` | Painel (`/painel`) | Painel, Agenda (`/minha-agenda`), Minhas tarefas, Avisos, Meus projetos, Clientes, Meu perfil |
| `ADMIN_EXTERNO` | Minhas tarefas | Minhas tarefas, Avisos, Meu perfil. Sem Meus projetos e Clientes: as duas rotas respondem "negado" também por URL direta (decisão de 13/11/2026, [análise](../analises/restricao-externo-e-agenda-interno.md)) |
| `CLIENTE` | Painel (`/portal`) | Painel, Meu perfil |

---

## Funcionalidades

### A1. Login (RF-014, RF-011)

**Como funciona.**
- **Quem entra:** o usuário ativo e com senha definida entra com e-mail e senha.
- **Quem não entra:** o usuário desativado ou que ainda não definiu a senha.

**Detalhes técnicos.**
- **Rota:** `/login`.
- **Links com sessão encerrada.** O login preserva o caminho e os parâmetros de um destino do sistema, como o foco de uma subtarefa. O formulário inclui a âncora do navegador para retomar o ponto indicado pelo link. A ação normaliza o destino local e usa a tela inicial quando o endereço é inválido.
- **Identificação:** a tela apresenta o nome “Sistema de Gestão Múltiplus”, a marca e um painel institucional em telas largas, conforme a referência visual do login. O formulário permite mostrar ou ocultar a senha, avisa sobre Caps Lock e mantém o acesso à recuperação de senha. A tela orienta a procurar a equipe para suporte; contatos e política de privacidade aguardam dados e destino reais.
- **Funções:** `autenticarComCredenciais` (`src/server/auth/credentials.ts`) e Auth.js,
  com sessão JWT (`src/server/auth/config.ts`).
- **Senha:** hash com bcrypt (`src/lib/senha.ts`).
- **Proteção contra tentativa e erro:** 5 falhas por e-mail e 20 por IP em cada janela de 15 minutos. Tentativas em andamento reservam uma posição; o sucesso libera a reserva e limpa falhas anteriores quando não há falhas concorrentes. O bloqueio é temporário e a recuperação de senha continua disponível.
- **Proteção compartilhada:** os limites são persistidos no PostgreSQL, com chaves resumidas por hash e capacidade limitada; valem entre instâncias e sobrevivem ao reinício. Se o banco estiver indisponível ou a capacidade se esgotar, a autenticação é negada por segurança.
- **Último acesso (18/11/2026):** depois de a senha conferir e de o limite ser liberado, `autenticarComCredenciais` grava o instante em `usuarios.ultimoAcessoEm` (`registrarUltimoAcesso`, `src/lib/ultimo-acesso.ts`). É um UPDATE direto, que não altera `atualizadoEm` nem `versaoSessao`. Login recusado (senha errada, conta desativada ou sem senha) não grava, e uma falha na gravação vai para o log do servidor sem derrubar o login. O dado é o último momento, sem histórico, IP nem aparelho; só a administração o vê (lista e ficha de Usuários). A sessão dura vários dias, então a data é a do login, não a do último uso.
- **Origem do IP:** o Caddy substitui `X-Real-IP` pelo peer da conexão; o app não confia no `X-Forwarded-For` fornecido pelo cliente.
- **Testes:** `autenticacao.smoke.test.ts` e `limites-autenticacao.integration.test.ts` cobrem limites, concorrência e acesso negado à tabela interna.

### A2. Definir senha pelo convite (RF-031)

**Como funciona.**
- **O link:** vale por **7 dias** e só pode ser usado uma vez.
- **Acesso do cliente:** ao criar a conta, o `ADMIN` também vê na ficha o link para copiar
  e compartilhar manualmente, mesmo se o Resend enviar o e-mail. Sem Resend, a criação da
  conta continua válida e o link manual é a forma de entregar o convite. O link fica apenas
  no resultado transitório da ação e some ao sair da ficha.
- **Reenvio:** para conta CLIENTE ainda pendente, a ADMIN pode enviar um novo convite ao
  e-mail atual da conta. O link anterior é invalidado; o novo vale sete dias e também fica
  copiável na ficha, inclusive se o Resend estiver indisponível. Conta já ativada deve usar
  recuperação de senha; conta bloqueada ou cliente desativado não permite reenvio.
- **Apresentação:** o convite enviado por e-mail usa a estrutura institucional compartilhada
  pelos e-mails do sistema: logo da Múltiplus, cartão, botão principal e link em texto para
  os casos em que o botão não funcione. O botão aparece antes do link alternativo; links
  relativos dos e-mails são resolvidos com `AUTH_URL`.
- **Política de senha:** no mínimo 8 caracteres, com pelo menos uma letra e um número.

**Detalhes técnicos.**
- **Rota:** `/definir-senha`.
- **Funções:** `validarTokenAcesso`, `consumirTokenAcesso` e `validarPoliticaSenha`
  (`src/lib/politica-senha.ts`).
- **Token:** `DEFINIR_SENHA`, com TTL de 168 h.
- **Uso único:** emissões da mesma conta são serializadas, e o consumo e a gravação da senha acontecem na mesma transação.
- **Reenvio de cliente:** `reenviarConviteAcessoCliente` localiza o usuário por `clienteId`
  e perfil `CLIENTE`, exige ADMIN, cadastro e conta ativos e senha ainda não definida.
- **Escopo do link manual:** criação e reenvio de acesso de cliente; convites de usuários
  internos e Pessoas Envolvidas mantêm o fluxo atual sem devolver o segredo à tela.
- **Testes:** `reenviar-convite-cliente.integration.test.ts` e
  `cadastro-clientes.smoke.test.ts` cobrem as permissões, token substituído e ativação.

### A3. Recuperar senha (RF-032)

**Como funciona.**
- **O pedido:** a pessoa informa o e-mail e recebe um link válido por **1 hora**.
- **Resposta igual para todos:** a tela responde da mesma forma se o e-mail existe ou
  não, para não revelar quem tem conta.
- **Link novo invalida o anterior.**

**Detalhes técnicos.**
- **Rota:** `/esqueci-senha`.
- **Token:** `RECUPERAR_SENHA`, com TTL de 1 h.
- **Limite de pedidos:** 3 por e-mail e 10 por IP, a cada 15 minutos. O controle é compartilhado no PostgreSQL (`src/lib/rate-limit-banco.ts`).
- **Envio do e-mail:** acontece fora do caminho da resposta, para o tempo de resposta não
  revelar se a conta existe.
- **Testes:** `recuperacao-senha.integration.test.ts` (13 casos) e
  `autenticacao.smoke.test.ts`.

### A4. Proteção de rotas (RF-043)

**Como funciona.**
- **Acesso por URL:** abrir diretamente uma página de outro perfil leva de volta à tela
  inicial.
- **Rota nova:** fica **negada por padrão** até ser declarada no menu.

**Detalhes técnicos.**
- **Duas camadas:**
  - `src/proxy.ts` encaminha sessões ausentes ao login, sem usar perfil possivelmente antigo
    para decidir permissões;
  - `exigirAcessoARota` (`src/server/auth/contexto.ts`) protege cada página com o perfil
    atual do banco.
- **Configuração:** as regras vêm de `MENU` e `perfilPodeAcessar` (`src/lib/navegacao.ts`).
- **Dados:** a camada que vale é o RLS no banco, que recebe perfil e usuário por
  `comContextoDeUsuario`.
- **Sessão atualizada:** `obterContexto` consulta a própria linha do usuário no banco em
  cada request autenticado. Conta inativa ou ausente é redirecionada ao login com uma
  mensagem; mudança de perfil passa a valer no request seguinte. O layout também usa o
  perfil atual para montar o menu. A revalidação aguarda conexão pelo mesmo limite das demais consultas protegidas e continua recusando acesso se o banco falhar.
- **Troca ou recuperação de senha:** invalida sessões anteriores. Após trocar a senha em Meu Perfil, a pessoa entra novamente; após usar um link, recebe uma sessão nova. A implantação da versão de sessão também encerra as sessões anteriores uma vez.
- **CSP:** `src/proxy.ts` envia nonce diferente por requisição; scripts inline não autorizados não são liberados em produção. As páginas são renderizadas dinamicamente, com impacto potencial de desempenho e cache.
- **Conexão RLS:** `APP_DATABASE_URL` é obrigatória; não há fallback para a conexão privilegiada.
- **Cobertura adicional:** `revalidacao-sessao.integration.test.ts`, `conexao-rls.unit.test.ts`, `politica-csp.unit.test.ts` e `tests/browser/jornadas.spec.ts` cobrem revogação, conexão e CSP no navegador.
- **Testes:** `administracao-acesso.unit.test.ts`, que cobre negação de rota, sub-rota e
  rota desconhecida, e `revalidacao-sessao.integration.test.ts`, que cobre desativação,
  remoção e mudança de perfil durante uma sessão existente.

### A5. Identificação do remetente de e-mail

**Como funciona.** Os e-mails enviados pelo sistema aparecem com o nome **SGA Múltiplus
Ambiental**. O endereço de envio permanece o configurado no ambiente.

**Detalhes técnicos.** `enviarEmail` (`src/lib/email.ts`) centraliza o remetente para
convites, recuperação de senha, notificações e menções. `EMAIL_FROM` pode definir o nome e
o endereço completos; o valor de exemplo em `.env.example` usa o novo nome. Cobertura em
`email-remetente.unit.test.ts`.

---

### Acesso no navegador: cobertura automatizada

**Como funciona.** Uma jornada automatizada verifica que um convite fictício permite definir senha e entrar, que uma senha incorreta é recusada e que o acesso válido funciona.

**Detalhes técnicos.** `tests/browser/jornadas.spec.ts` usa o formulário e a action reais, com credenciais fictícias e banco exclusivo; não envia e-mail real.

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L3 | A CSP por nonce exige renderização dinâmica e o limitador tem capacidade máxima. | Monitorar tempo de resposta e capacidade; um volume extremo ou falha do banco pode impedir autenticação temporariamente. |
| L4 | CLIENTE ainda não tem página própria para os avisos in-app. | Notificações com canal in-app habilitado não aparecem numa caixa do cliente; o canal de e-mail funciona. Ver `area-exclusiva-cliente.md`. |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-11-12 | este commit | Retirar dados provisórios de suporte e política do login |
| 2026-11-10 | este commit | Reproduzir os detalhes visuais do login conforme o HTML fornecido |
| 2026-11-10 | este commit | Adaptar a tela de login à referência visual recebida |
| 2026-11-03 | este commit | Corrigir espera por conexão ao revalidar sessão ([análise](../analises/erro-transacao-revalidacao-sessao.md)) |
| 2026-10-30 | este commit | Corrigir concorrência de tokens, revogar sessões, compartilhar limites e reforçar CSP e conexão RLS ([análise](../analises/correcoes-auditoria-seguranca-autenticacao.md)) |
| 2026-10-29 | este commit | Proteger bancos de teste e ampliar verificações de acesso e navegador ([análise](../analises/seguranca-e-cobertura-de-testes.md)) |
| 2026-10-27 | este commit | Explicar autenticação, sessão, autorização e fluxos de senha no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-23 | este commit | Padronizar como “SGA Múltiplus Ambiental” o nome da tela de login, dos convites e dos fluxos de senha |
| 2026-10-23 | este commit | Posicionar o botão de definição de senha antes do link alternativo |
| 2026-10-22 | este commit | Identificar e-mails como “SGA Múltiplus Ambiental”, preservando o endereço configurado ([análise](../analises/nome-remetente-email.md)) |
| 2026-10-08 | `900b406` | Limite de falhas no login, origem confiável do IP, CSP e grants das funções SECURITY DEFINER ([análise](../analises/remediacao-auditoria-seguranca.md)) |
| 2026-10-08 | `fd8d21f` | Unificar o layout visual dos convites, notificações e menções |
| 2026-10-08 | `ee7db52` | Reenvio de convite para acesso CLIENTE pendente; substitui o token anterior e retorna link copiável transitório ([análise](../analises/reenviar-convite-cliente-pendente.md)) |
| 2026-09-09 | `c016fe4` | Sprint 1: login, definição de senha, recuperação de senha, RLS base |
| 2026-09-16 | `1169d46` | Sprint 3: menu e tela inicial por perfil, e proteção de rotas |
| 2026-09-16 | `eaecd57` | Envio do e-mail de recuperação fora do caminho da resposta |
| 2026-09-17 | `4f08144` | SEO e identidade da aplicação |
| 2026-09-25 | `0956cdf` | Tela inicial da Administradora passa a ser Subtarefas |
| 2026-10-01 | `9bce2c0` | Revalidar status ativo e perfil da sessão a cada request autenticado ([análise](../analises/revalidacao-sessao-usuarios.md)) |
| 2026-10-02 | `b81feaf` | CLIENTE passa a abrir `/portal`; rotas continuam protegidas por perfil e o bloqueio de sessão permanece aplicado ([análise](../analises/area-exclusiva-cliente-sprint-6.md)) |
| 2026-10-05 | `1339997` | Link de definição de senha copiável na ficha ao criar acesso do cliente ([análise](../analises/link-manual-convite-cliente.md)) |
| 2026-10-08 | `1339997` | Convite de definição de senha ganha layout visual com marca, botão principal e link alternativo |
| 2026-11-13 | este commit | Tela inicial da Administradora e do colaborador interno passa a ser o Painel (`/painel`); o item do cliente passa a se chamar Painel |
| 2026-11-18 | este commit | Gravar o último acesso no login bem-sucedido ([análise](../analises/ultimo-acesso-e-cadastro-incompleto.md)) |
