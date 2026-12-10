# Análise: bloquear o portal e os acessos da empresa ao desativar o cliente

- **Data:** 2026-12-10
- **Pedido original:** comparação da lista de Clientes com o protótipo `telas-novas/sistema-gestao-multiplus/06-clientes.html`.
  Os itens 1 a 9 foram feitos no mesmo dia (`f03dafe`). O item 10, o estado "Bloqueado" do portal e a opção de bloquear
  os acessos ao desativar o cliente, muda permissão e ficou para esta análise ("pode escrever a análise com as
  recomendações").
- **Status:** aprovada pelo André em 2026-12-10 ("Aprovo os cinco pontos, pode implementar"), com as cinco
  recomendações. Implementada no mesmo dia (migration `20261210200000_usuarios_bloqueado_com_cliente`). Acréscimo na
  implementação: todo bloqueio (pela desativação do cliente, na ficha ou em Usuários) troca a `versaoSessao` do
  usuário. O teste de navegador mostrou que, sem isso, o cookie de antes do bloqueio voltava a valer quando o acesso
  era reativado, e a pessoa entrava sem digitar a senha.

## 1. O que o protótipo pede

- A confirmação "Desativar o cliente …?" traz a caixa, **já marcada**, "Bloquear também o portal do cliente e os
  acessos das pessoas da empresa".
- A coluna "Portal do cliente" da lista tem quatro estados: Ativo, Convite pendente, **Bloqueado** (ponto vermelho) e
  Sem acesso.
- Na ficha, o quadro do portal mantém "Bloquear acesso", com o texto "Bloquear impede a entrada no portal, mas não
  desativa o cadastro". Bloquear o acesso e desativar o cadastro continuam sendo ações separadas.
- A especificação (`00-especificacao.md`, §4.7 e item 2 dos problemas) registra que hoje "desativar cliente não
  bloqueia o login do cliente".

## 2. Como funciona hoje

| Ponto | Comportamento atual | Onde |
|---|---|---|
| Desativar o cliente | Marca só `clientes.ativo = false` (com `desativadoEm` e `desativadoPor`). Projetos, tarefas e pessoas envolvidas não são marcados: o RLS os esconde por herança (ADR-008), e reativar devolve tudo como estava. | `definirAtivo` em `src/lib/desativacao.ts` |
| Bloquear o acesso do cliente (RF-029) | Botão "Bloquear acesso ao portal" na ficha. Põe `usuarios.ativo = false` no usuário do perfil Cliente. | `definirAcessoClienteAtivo` em `src/lib/clientes.ts` |
| Efeito de `usuarios.ativo = false` | O login recusa, a sessão aberta cai no pedido seguinte e o link de definir senha deixa de funcionar. | `src/server/auth/credentials.ts`, `src/server/auth/contexto.ts`, `src/app/definir-senha/actions.ts` |
| Usuário Cliente de um cliente desativado | Continua entrando, mas o RLS esconde o próprio cadastro (`clientes_select` exige `ativo` para quem não é administração). Ele vê um portal vazio. | migration `rls_soft_delete_cascata` |
| Colaborador externo da empresa | É o usuário `ADMIN_EXTERNO` cuja pessoa envolvida pertence ao cliente (ADR-007). Continua entrando, sem ver as tarefas desse cliente. O banco já impede que ele receba tarefa de outro cliente (`externo_de_outra_empresa`), então a conta fica sem uso. | `src/lib/empresa-usuario.ts` |
| Prestador de serviço | Externo que atende vários clientes, sem pessoa envolvida de um cliente só. Não é "pessoa da empresa". | [análise do prestador](externo-prestador-de-servico.md) |
| Avisos | Os disparos já filtram `cliente.ativo`: projeto e tarefa de cliente desativado não geram aviso. | `src/lib/notificacoes.ts` |
| Coluna "Portal" da lista | Ativo, Convite pendente ou Sem acesso. Um acesso bloqueado aparece como "Sem acesso". | `statusPortalDoCliente` em `src/lib/status-portal-cliente.ts` |
| Ficha | Já mostra "Bloqueado" em vermelho no quadro do portal. | `src/app/(painel)/clientes/[id]/page.tsx` |

Não há vazamento de dados: o RLS já esconde tudo do cliente desativado. O problema é de higiene de acesso e de
clareza: ficam logins ativos que não levam a nada, e a lista não mostra que o acesso foi bloqueado.

## 3. Proposta

### 3.1 Desativar

A confirmação de "Desativar cadastro" ganha a caixa do protótipo, marcada por padrão, com a contagem do que vai ser
bloqueado: "Bloquear também o portal do cliente e os acessos das pessoas da empresa (3 acessos)". Quando não há acesso
ativo, a caixa não aparece.

Com a caixa marcada, na **mesma transação** da desativação do cliente:

- o usuário do perfil Cliente do cadastro (`perfil = CLIENTE`, `clienteId` do cliente);
- os colaboradores externos da empresa (`perfil = ADMIN_EXTERNO` cuja pessoa envolvida é do cliente, ativa ou não);

que estiverem ativos passam a `ativo = false`, com `desativadoEm` e `desativadoPor` preenchidos e uma marca nova,
`bloqueadoComCliente = true`. Usuário já bloqueado antes não é tocado e não recebe a marca.

Ficam de fora a equipe da Múltiplus (administração e interno) e os prestadores de serviço.

### 3.2 Reativar

A confirmação de "Reativar cadastro" ganha a caixa, também marcada, "Desbloquear os acessos bloqueados junto com a
desativação (3 acessos)". Ela devolve `ativo = true` **só** aos usuários do cliente com `bloqueadoComCliente = true` e
limpa a marca. Quem estava bloqueado antes da desativação continua bloqueado.

Sem a marca, não haveria como distinguir quem foi bloqueado pela desativação de quem já estava bloqueado por outro
motivo. Reabrir todos os acessos seria uma escalada de permissão. Por isso a proposta precisa de uma migration.

### 3.3 Enquanto o cliente está desativado

- Bloquear um acesso continua permitido, porque só reduz acesso. Bloquear limpa a marca, e esse usuário deixa de
  voltar na reativação.
- Desbloquear um acesso de cliente desativado é recusado no servidor ("Reative o cadastro do cliente antes de
  desbloquear o acesso"), como já acontece com "Criar acesso" e "Reenviar convite". Vale para o "Desbloquear acesso ao
  portal" da ficha e para o "Reativar" da tela de Usuários.

### 3.4 Status "Bloqueado"

`statusPortalDoCliente` passa a devolver `BLOQUEADO` quando o cliente tem usuário do perfil Cliente e nenhum deles está
ativo (hoje devolve `SEM_ACESSO`). Vale para qualquer bloqueio, manual ou pela desativação. A lista mostra "Bloqueado"
com o ponto vermelho do protótipo (`bg-critico`). A ficha já usa esse texto. A tela de Usuários continua chamando o
usuário inativo de "Desativado" (é a mesma coluna `usuarios.ativo`); unificar os nomes fica fora desta análise.

### 3.5 Clientes que já estão desativados

A migration só cria a coluna, com padrão `false`, e não altera nenhum usuário. Os acessos de clientes desativados antes
desta mudança continuam como estão. A administração pode bloqueá-los pela ficha (Cliente) ou pela tela de Usuários
(externos), já que bloquear é permitido com o cliente desativado.

## 4. Permissões

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Desativar o cliente bloqueando os acessos | Sim | Não | Não | Não |
| Reativar o cliente desbloqueando os acessos marcados | Sim | Não | Não | Não |
| Bloquear acesso com o cliente desativado | Sim | Não | Não | Não |
| Desbloquear acesso com o cliente desativado | **Passa a ser recusado** | Não | Não | Não |
| Entrar no sistema com o acesso bloqueado | Não se aplica | Não se aplica | Não (como hoje para inativo) | Não (como hoje para inativo) |

A checagem fica no servidor (`definirAtivo` e `definirAcessoClienteAtivo` exigem ADMIN) e no banco (`usuarios_write` já
é só da administração). Nenhuma política de RLS muda.

## 5. Mudanças previstas

- **Migration:** `usuarios."bloqueadoComCliente" BOOLEAN NOT NULL DEFAULT false`. Sem alteração de dados nem de RLS.
- **`src/lib/desativacao.ts`:** desativar e reativar cliente recebem a opção de bloquear ou desbloquear os acessos, na
  mesma transação, com a contagem do que mudou.
- **`src/lib/clientes.ts`:** `definirAcessoClienteAtivo` recusa desbloquear com o cliente desativado e limpa a marca ao
  bloquear. Mesma regra no "Reativar" da tela de Usuários (`definirAtivo` com entidade `usuario`).
- **`src/lib/status-portal-cliente.ts`:** estado `BLOQUEADO`.
- **Ficha (`acoes-cliente.tsx`):** caixas nas confirmações de desativar e reativar, com a contagem.
- **Lista:** rótulo e cor de "Bloqueado".
- **Documentação:** `docs/funcionalidades/clientes.md` e `usuarios.md`, planejamento e decisões.

## 6. Riscos

| Risco | Cuidado |
|---|---|
| Reativar devolver acesso a quem estava bloqueado antes | A marca `bloqueadoComCliente`; teste específico. |
| Bloquear o externo de outro cliente ou um prestador | Filtro pela pessoa envolvida do cliente; teste com prestador e com externo de outro cliente. |
| Desativação ficar pela metade (cliente desativado, acessos abertos) | Uma transação só. |
| Sessão aberta continuar funcionando | Já coberto: `contexto.ts` confere `ativo` a cada pedido. |
| Desbloqueio manual reabrir o acesso de cliente desativado | Recusa no servidor, nas duas telas. |

## 7. Testes

- **Integração (`tests/integration/`):**
  - desativar com a caixa bloqueia o Cliente e os externos da empresa e marca só eles;
  - não toca prestador, externo de outro cliente, equipe nem usuário já bloqueado;
  - reativar com a caixa devolve só os marcados;
  - desativar sem a caixa não muda usuário nenhum;
  - desbloquear com o cliente desativado é recusado;
  - perfis que não são ADMIN são recusados.
- **Unitário:** `statusPortalDoCliente` com usuário Cliente inativo devolve `BLOQUEADO`.
- **Navegador:** a confirmação mostra a caixa marcada e a contagem; depois de desativar, o usuário Cliente não entra.

## 8. Decisões pedidas

1. **Quem é bloqueado junto:** o usuário Cliente e os colaboradores externos da empresa, deixando de fora a equipe e
   os prestadores? **Recomendação:** sim, como em 3.1.
2. **Reativação:** devolver só os acessos bloqueados pela desativação, com a marca `bloqueadoComCliente` (migration de
   uma coluna), e a caixa de desbloqueio marcada por padrão? **Recomendação:** sim. A alternativa sem migration seria
   não desbloquear nada e deixar a administração reabrir um por um.
3. **Desbloquear com o cliente desativado:** recusar no servidor? **Recomendação:** sim, e manter permitido bloquear.
4. **"Bloqueado" na lista de Clientes:** para qualquer usuário Cliente inativo, não só pela desativação?
   **Recomendação:** sim, como a ficha já faz.
5. **Clientes já desativados:** não mexer nos acessos deles na migration? **Recomendação:** sim. A administração
   bloqueia à mão se quiser.
