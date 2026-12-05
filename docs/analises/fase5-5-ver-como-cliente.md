# Análise da etapa 5.5 — "Ver como o cliente"

- **Data** — 04/12/2026.
- **Status** — André aprovou as recomendações 1a a 6a em 04/12/2026. Implementada no mesmo dia (seção 8).
- **Referências:**
  - Especificação do sistema, seção 4.7 (ficha do cliente, coluna lateral "Portal do cliente") e item 12 da seção 5 (`telas-novas/sistema-gestao-multiplus/00-especificacao.md`).
  - Protótipo `sistema-gestao-multiplus/06-clientes.html` (botão "Ver como o cliente" na ficha).
  - Planejamento da Fase 5: "Ver como cliente" por último, com análise de segurança própria e registro ([planejamento](planejamento-diferencas-prototipos.md#fase-5-portal-do-cliente)).
  - Análise da 5.4 ([fase5-4-relatorios.md](fase5-4-relatorios.md), decisão 6a): a administração gera o relatório do cliente por aqui.
  - Limitação L6 de `docs/funcionalidades/clientes.md`.

## 1. Escopo

A administradora abre, pela ficha do cliente, o portal **exatamente como a empresa o vê**, para conferir o que o cliente está lendo, tirar dúvidas por telefone e gerar o relatório em nome dele.

Entra:
1. Botão **"Ver como o cliente"** no quadro "Portal do cliente" da ficha.
2. As páginas do portal na visão da empresa: Painel, Projetos, detalhe do projeto e Relatórios, com a prévia, o PDF e os resumos mensais.
3. Uma faixa fixa no topo: "Você está vendo o portal como **<empresa>**. Somente leitura." e o botão "Sair da visão do cliente".
4. O registro de cada visualização.

Fica fora:
- **Meu perfil** e os **avisos** do cliente: são da pessoa, não da empresa, e mostrariam telefone, e-mail e notificações de um usuário específico.
- Qualquer ação em nome do cliente. Hoje o portal não tem ação que grave dado, além de Meu perfil, e a prévia não pode passar a ter.
- Entrar na conta do cliente (trocar a sessão). Ver a decisão 1.

## 2. O que existe no sistema

- **Sessão:** JWT do Auth.js com `id`, `perfil`, `clienteId` e `versaoSessao`. `obterContexto` relê perfil e `ativo` no banco a cada requisição.
- **Banco:** toda leitura autenticada roda em `comContextoDeUsuario`, que grava `app.usuario_id` e `app.perfil` na transação. O RLS e as funções do portal leem essas variáveis.
- **O portal é por empresa, não por pessoa.** As funções do portal (`etapas_portal`, `atualizacoes_portal`, `obrigacoes_portal`, `consultores_portal`, `contar_subtarefas_portal`, `responsavel_nome_portal`, `ultima_atualizacao_portal`) e as políticas de CLIENTE descobrem a empresa pelo `clienteId` do usuário da sessão, e exigem perfil CLIENTE, usuário ativo e empresa ativa. Duas pessoas da mesma empresa veem o mesmo Painel, os mesmos Projetos e os mesmos Relatórios. Os resumos mensais também são por empresa (`resumos_mensais.clienteId`).
- **Páginas e rotas do cliente:** `/portal`, `/portal/projetos`, `/portal/[id]`, `/portal/relatorios`, `/api/portal/relatorio` (PDF) e `/api/portal/resumo-mensal/[id]`. Todas exigem o perfil CLIENTE.
- **Ficha do cliente:** já tem o quadro do acesso ao portal, com "Bloquear acesso ao portal" e o reenvio do convite. Só o ADMIN abre a ficha completa.
- **Auditoria:** não há tabela de acesso. O histórico (`historico_itens`) é de projeto, tarefa e subtarefa.

## 3. Riscos

| Risco | Como a proposta trata |
|---|---|
| A administradora **age como o cliente** sem querer (grava algo, confirma algo, muda preferência). | A leitura roda numa transação **somente leitura** do Postgres. Qualquer escrita falha no banco, mesmo que uma tela futura tente gravar. Meu perfil e os avisos ficam fora. |
| **Sessão presa** na visão do cliente: a pessoa esquece que está "logada como" e segue trabalhando. | A sessão **não muda**. A visão vive em rotas próprias dentro da área administrativa, com a faixa fixa. Ao sair delas, tudo volta ao normal. |
| **Ganho de privilégio:** alguém que não é ADMIN abrir o portal de qualquer empresa pela URL. | A rota exige ADMIN no servidor (`exigirAcessoARota` e checagem do perfil no banco a cada requisição), como o resto de `/clientes`. A empresa vem da URL, e o usuário usado na leitura é buscado no banco pela empresa, nunca recebido do navegador. |
| **Mistura de empresas**: a visão de A mostrar dado de B. | A leitura usa o contexto de um usuário CLIENTE da própria empresa A. As funções do portal e o RLS já isolam as empresas, e os testes da 5.1 a 5.3b cobrem isso. |
| A visão **amplia** o que a administradora já vê. | Não amplia: o contexto CLIENTE enxerga menos que o ADMIN. A prévia só mostra o recorte do cliente. |
| **Rastro**: não saber quem olhou o portal de quem. | Cada página aberta grava um registro com a administradora, a empresa, o usuário usado, a página, a data e a hora. |
| **Efeito colateral** no cliente: "último acesso" do cliente mudar ou aviso marcado como lido. | O último acesso é do usuário da sessão (a administradora), que não muda. A transação somente leitura impede qualquer marcação. |

## 4. Proposta

### 4.1 Rotas e tela

- Rotas na área administrativa, só ADMIN:
  - `/clientes/[id]/como-cliente` (Painel);
  - `/clientes/[id]/como-cliente/projetos`;
  - `/clientes/[id]/como-cliente/projetos/[projetoId]` (detalhe);
  - `/clientes/[id]/como-cliente/relatorios`;
  - `/api/clientes/[id]/como-cliente/relatorio` (PDF) e `.../resumo-mensal/[resumoId]`.
- As páginas reaproveitam os componentes do portal. Os links internos (projetos, detalhe, "Ver todos", relatório) passam a receber o endereço base, para continuar dentro da visão.
- **Faixa fixa no topo**, em todas as páginas da visão:
  - "Você está vendo o portal como **<empresa>**. Somente leitura.";
  - as abas do cliente (Painel, Projetos, Relatórios);
  - o botão "Sair da visão do cliente", que volta à ficha.
- O menu lateral continua o da administração. A barra superior também, para deixar claro que a sessão é a da administradora.
- No celular, a faixa ocupa a largura toda e as abas viram uma linha rolável dentro dela, sem rolagem lateral na página.

### 4.2 Como a leitura acontece

1. O servidor confere que a sessão é ADMIN (`exigirAcessoARota`).
2. Busca a empresa pelo `id` da URL e um **usuário CLIENTE ativo** dela, o mais antigo, já que todos veem o mesmo.
3. Grava o registro da visualização, no contexto da administradora.
4. Lê os dados com o contexto `{ usuarioId: <usuário do cliente>, perfil: "CLIENTE" }`, numa transação que começa com `SET TRANSACTION READ ONLY`. A função nova `comContextoSomenteLeitura` em `src/lib/prisma-app.ts` faz isso. As funções de leitura do portal passam a aceitar o executor da transação, para a prévia e o portal usarem o mesmo código.
5. Sem usuário CLIENTE ativo (empresa sem acesso criado, com o acesso bloqueado ou desativada), o botão fica indisponível com a explicação. O convite pendente conta como acesso ativo. Ver a decisão 3.

### 4.3 Registro

- Tabela nova `visualizacoes_como_cliente`: `id`, `administradorId`, `clienteId`, `usuarioClienteId`, `pagina` e `criadoEm`.
- RLS: só ADMIN insere, e só com `administradorId` igual ao usuário da sessão. Só ADMIN lê. Ninguém altera nem apaga.
- A ficha mostra, no quadro do portal, a **última visualização**: "Visto como cliente por <nome> em dd/mm/aaaa hh:mm".

## 5. Acesso e dados

- **Quem usa:** só ADMIN (decisão 2). Interno, externo e cliente recebem o redirecionamento padrão da rota proibida, e as rotas de PDF respondem 404.
- **O que aparece:** exatamente o que o cliente vê, pelas mesmas funções. Nada novo sai do banco.
- **O que não aparece:** Meu perfil, avisos, laudo técnico e qualquer dado que o portal já não mostre ao cliente.
- **Migration nova:** a tabela de registro, com RLS e `GRANT`. As funções do portal **não mudam** (decisão 3a).
- O endereço do PDF da prévia é outro, para o arquivo baixado pela administradora nunca depender da sessão de cliente.

## 6. Critérios de aceite e verificação

| Cenário | Esperado |
|---|---|
| ADMIN clica "Ver como o cliente" numa empresa com acesso ativo | Abre o Painel da empresa, com a faixa "Somente leitura", os mesmos números que o cliente vê e um registro gravado. |
| ADMIN navega para Projetos, abre um projeto e volta | Continua dentro da visão. Os links nunca levam a `/portal`. |
| ADMIN gera o relatório e baixa o PDF | Mesmo conteúdo que o cliente geraria, com o nome da empresa. |
| Empresa sem usuário CLIENTE ativo | Botão indisponível, com "A empresa ainda não tem acesso ativo ao portal". A URL direta mostra a mesma mensagem. |
| Interno, externo ou cliente abrem a URL | Redirecionados para a tela inicial. O PDF responde 404. |
| Uma escrita qualquer dentro da transação da prévia | Falha no banco (teste de integração com `UPDATE` forçado). |
| Último acesso e avisos do usuário cliente | Não mudam depois da visualização. |
| Registro | Só ADMIN lê. Ninguém altera nem apaga. A ficha mostra a última visualização. |
| 375 px e desktop | Faixa e abas sem rolagem lateral. |

**Cobertura prevista:**
- Unitário: montagem dos endereços com a base da visão.
- Integração:
  - `comContextoSomenteLeitura` recusando escrita;
  - escolha do usuário cliente (ativo, da empresa, inexistente);
  - RLS do registro (ADMIN insere e lê; outros perfis negados; `UPDATE` e `DELETE` negados);
  - a mesma montagem do Painel pela visão e pelo cliente.
- Smoke: Painel montado pela visão.
- Navegador: ficha → Painel → Projetos → detalhe → Relatórios com PDF → sair, em 375 px e no desktop; outro perfil barrado.

## 7. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Forma** | **1a.** Prévia **somente leitura** dentro da área administrativa, sem trocar a sessão, com a faixa fixa e transação somente leitura no banco. | **1b.** Entrar na conta do cliente (trocar a sessão e voltar depois). Permite usar Meu perfil e os avisos, mas a administradora age como o cliente, a sessão pode ficar presa e o rastro se mistura com o do cliente. |
| **2. Quem pode** | **2a.** Só a administração (ADMIN), que é quem abre a ficha completa. | **2b.** Também o colaborador interno, nos clientes que já enxerga. |
| **3. Empresa sem acesso ativo** | **3a.** Botão indisponível com a explicação. Sem mudar as funções do portal. | **3b.** As funções do portal passam a aceitar a empresa direto quando o perfil é ADMIN, para ver o portal antes do convite. Mexe em 8 funções e nas políticas de CLIENTE, com risco maior. |
| **4. Páginas** | **4a.** Painel, Projetos, detalhe e Relatórios, com a prévia, o PDF e os resumos mensais. Cumpre a decisão 6a da 5.4. Meu perfil e avisos ficam fora. | **4b.** Só Painel e Projetos, e o relatório numa etapa posterior. |
| **5. Registro** | **5a.** Tabela própria, uma linha por página aberta, e a última visualização na ficha. | **5b.** Só no log do servidor, sem migration. O rastro some com a rotação dos logs. |
| **6. Aviso ao cliente** | **6a.** O cliente não é avisado. O registro fica com a Múltiplus. | **6b.** O cliente vê, em Meu perfil, quando a Múltiplus abriu o portal dele. |

**Perguntas à Talita (não bloqueiam a recomendação):**
1. Ver o portal só das empresas que já têm acesso ativo atende? Ou ela precisa ver antes de mandar o convite? (decisão 3)
2. O cliente precisa saber que a Múltiplus abriu o portal dele? (decisão 6)
3. Os colaboradores internos também usariam o "Ver como o cliente"? (decisão 2)

## 8. Implementação (04/12/2026)

**Banco** (`20261204220000_visualizacoes_como_cliente`):
- tabela `visualizacoes_como_cliente`, com RLS: só ADMIN insere e lê, sem `UPDATE` nem `DELETE`;
- gatilho `carimbar_visualizacao_como_cliente`: administradora e data vêm da sessão, e o usuário usado precisa ser CLIENTE da mesma empresa;
- as chaves para `usuarios` são `CASCADE` só para a limpeza dos testes, porque o sistema não apaga usuário (RF-039).

**Aplicação:**
- `ContextoUsuario.somenteLeitura` em `src/lib/prisma-app.ts`: `comContextoDeUsuario` começa a transação com `SET TRANSACTION READ ONLY`.
- `src/lib/ver-como-cliente.ts`: `abrirVisaoDoCliente` (confere ADMIN, escolhe o usuário CLIENTE ativo mais antigo da empresa ativa, grava o registro e devolve o contexto de leitura), `visaoDisponivel` e `ultimaVisualizacao`.
- O conteúdo das páginas do portal saiu das rotas para componentes comuns:
  - `conteudo-painel.tsx`, `conteudo-projetos.tsx` e `conteudo-projeto.tsx` em `src/app/(painel)/portal/`;
  - `relatorios/conteudo-relatorios.tsx`.
- Os endereços recebem a base: `RotasPortal`, `ROTAS_DO_PORTAL` e `rotasDaVisao` em `portal-filtro-projetos.ts`.
- Rotas da visão em `src/app/(painel)/clientes/[id]/como-cliente/`, com a faixa e a guarda em `visao.tsx`. PDFs em `src/app/api/clientes/[id]/como-cliente/`, com `contextoDaVisaoNaRota` (`relatorio-cliente-rota.ts`).
- O relatório aceita `geradoPor`: pela visão, o rodapé diz "por <nome> (Múltiplus)".
- Ficha: botão "Ver como o cliente" (ou indisponível, com a explicação) e a última visualização, no quadro "Portal do cliente".

**Diferença em relação à seção 4.2:** o convite pendente conta como acesso ativo. A leitura do portal só exige usuário e empresa ativos, e assim a administradora vê o que o cliente vai encontrar no primeiro acesso.

**Testes:**
- `ver-como-cliente.integration.test.ts`:
  - transação recusando escrita;
  - usuário escolhido;
  - Painel, Projetos e relatório iguais aos do cliente;
  - empresa sem acesso, bloqueada, desativada e inexistente;
  - perfis negados;
  - último acesso do cliente intacto;
  - gatilho e RLS do registro.
- `portal-filtro-projetos.unit.test.ts`: endereços da visão.
- `tests/browser/ver-como-cliente.spec.ts`: ficha → Painel → Projetos → detalhe → Relatórios com PDF → sair, em 375 px e 1280 px; empresa sem acesso; interno barrado na página e no PDF.
