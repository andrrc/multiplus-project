# Clientes e pessoas envolvidas

- **Última revisão:** 2026-09-29, no commit `fe1b5b4` do `staging`.
- **Requisitos:** RF-001, RF-002 (a–d), RF-003, RF-013, RF-020, RF-026, RF-027, RF-028,
  RF-029, RF-031, RF-033, RF-034, RF-035, RF-039, RF-046, RF-051; ADR-006, ADR-007, ADR-008.
- **Módulos relacionados:** Projetos, Usuários, Autenticação e acesso.

## Visão geral

O **cliente** é a empresa (Pessoa Jurídica) ou a pessoa (Pessoa Física) atendida pela
Múltiplus. Cada cliente recebe um **número de identificação** sequencial.

Além dos dados cadastrais, um cliente PJ pode ter:
- um **Responsável Legal** e um **Ponto de Contato**;
- **Pessoas Envolvidas**, que podem ser pessoas ou empresas terceiras;
- **documentos**, com nome, classificação e link HTTP ou HTTPS validado no servidor. A administração pode usar “Revisar documentos em lote” na aba Drive e escolher registros do cliente ou de um projeto. Só os operacionais entram nas consultas autorizadas da equipe e do portal. Os comerciais e os pendentes de revisão ficam reservados à administração, inclusive quando o nome do arquivo é genérico;
- **projetos**;
- um **acesso ao portal** para o próprio cliente.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Cadastrar, editar, desativar e reativar | Sim | Não | Não | Não |
| Ver todos os clientes (`/clientes`) | Sim | Não | Não | Não |
| Ver clientes relacionados ao próprio trabalho (`/meus-clientes`) | — | Clientes dos projetos atribuídos | Clientes das tarefas e subtarefas dele | Não |
| Ver o **telefone** do Responsável Legal e do Ponto de Contato | Sim | **Não** (mascarado no banco) | **Não** | Não |
| Ver dados financeiros (valor contratado) | Sim | Não | Não | Não |
| Criar e bloquear o acesso do cliente ao portal | Sim | Não | Não | Não |
| Consultar/gerir laudo, anotações, links e filtro de laudo | Sim | Não | Não | Não |
| Cadastrar, trocar ou remover a **pasta do Drive** (Fase 5.2) | Sim | Não | Não | Não |
| Ver a pasta do Drive | Sim | Clientes que já enxerga (só a da empresa) | **Não** | A da própria empresa e as das próprias unidades, no portal |
| Cadastrar, trocar ou remover a **pasta de uma unidade** (Fase 5.2b) | Sim | Não | Não | Não |
| **Ver como o cliente** (Fase 5.5): abrir o portal da empresa, somente leitura | Sim | Não | Não | Não |

---

## Funcionalidades

A listagem administrativa e os cabeçalhos das fichas de clientes para administrador e colaborador estão em adaptação visual aos modelos da Múltiplus, mantendo dados, filtros e ações existentes.


### C2. Link de detalhe na listagem

**Como funciona.** A listagem aproveita a largura disponível do painel, e o CNPJ/CPF e o link “Ver detalhe” permanecem em uma linha na tabela.

- **Tabela longa:** no desktop, a tabela tem altura máxima adaptada à janela, rolagem vertical e cabeçalho fixo; no celular, os cartões seguem a rolagem normal da página.

**Detalhes técnicos.** A rota `/clientes` ocupa a largura do painel (até 1420 px) e aplica `whitespace-nowrap` ao documento e ao link na tabela.

### C1. Cadastrar cliente PJ ou PF (RF-001, RF-034, RF-035)

**Como funciona.**
- **Primeiro passo:** escolher o tipo de cliente.
- **Pessoa Jurídica:**
  - ao digitar o CNPJ, razão social e endereço são preenchidos automaticamente;
  - informam-se também segmento, origem do contato, atividade principal, porte, estado e
    município;
  - Responsável Legal e Ponto de Contato são opcionais. Se o Ponto de Contato for a
    mesma pessoa do Responsável Legal, basta marcar e informar o cargo, e os dados são
    copiados (RF-027).
- **Pessoa Física:** nome, CPF, RG, CEP, endereço, e-mail, segmento e origem.
- Campos de celular usam máscara `(DD) XXXXX-XXXX`, aceitam colagem com `+55` e verificam no servidor os 11 dígitos quando preenchidos. Essa regra também vale para Responsável Legal, Ponto de Contato e Pessoa Envolvida (pessoa ou empresa); todos esses telefones são opcionais.
- **Segmento:** vem de uma lista fechada por tipo. "Outros" (PJ) ou "Outro" (PF) abre um
  campo livre.
- **Duplicidade:** CNPJ e CPF não podem se repetir.

**Detalhes técnicos.**
- **Rota:** `/clientes/novo`.
- **Função:** `criarCliente` (`src/lib/clientes.ts`), com validação em
  `validarNovoCliente` (`src/lib/validacao-cliente.ts`).
- **Telefone:** `CampoTelefone` (`src/ui/campo-telefone.tsx`), `mascararTelefone`,
  `formatarTelefone` e `validarTelefoneCelular` (`src/lib/formatacao.ts`).
- **Integrações externas:**
  - consulta de CNPJ pela BrasilAPI (`src/lib/cnpj.ts`, exige header `User-Agent`);
  - estados e municípios pelo IBGE (`src/lib/localidades.ts`). A lista de estados é consultada pela
    página no servidor e chega ao seletor por streaming (`use` + `Suspense`), sem server action: o
    "Salvar" não espera o IBGE. Os municípios continuam por server action, ao escolher o estado.
- **Número de identificação:** gerado por sequence do banco, seguro em cadastros
  simultâneos, e exibido com zero à esquerda.
- **Testes:**
  - `cadastro-clientes*.unit.test.ts`, com 39 casos de validação, CPF/CNPJ, máscaras,
    segmento e herança;
  - `numero-cliente.*.test.ts`;
  - `cadastro-clientes.smoke.test.ts`.

### C2. Listar clientes (Administradora)

**Como funciona.**
- **Colunas:** número, nome ou razão social, CNPJ/CPF, cidade e segmento.
- **Ordem:** número de identificação crescente, igual nos cartões de celular e na tabela desktop.
- **Filtros:** busca por texto (nome, **ID do cliente** quando só há números, CNPJ, CPF ou cidade), filtro por segmento e por cidade (só aparecem os que já têm
  cliente) e botões **Todos / Com projeto ativo / Com pendências / Sem projeto ativo / Cadastro incompleto** com contagem. Os filtros se aplicam automaticamente.
- **Colunas (10/12/2026, como no protótipo `06-clientes`):** ID, Cliente (com "CNPJ" ou "CPF" antes do número), Segmento, Cidade ("Cidade/UF"; vazia aparece "Não informada"), **Projetos ativos** (só projetos ativos; zero aparece "Nenhum"), **Pendências** e **Portal do cliente** (Ativo, Convite pendente ou Sem acesso, derivado dos usuários do cliente; no celular o rótulo é "Portal"). No celular o número aparece como "ID 01" numa linha só, e os filtros de segmento, cidade e laudo dividem a linha.
- **Pendências (10/12/2026):** selo vermelho "1 atrasada" / "N atrasadas" com a soma das tarefas e subtarefas atrasadas do cliente, ou "Nenhuma". A conta é a do antigo "Com atraso" (mesma regra, mesmo contexto RLS), agora por item em vez de sim ou não: `atrasosPorCliente` em `src/lib/clientes.ts`. Sem migration nem campo novo. Revê a decisão de 16/11/2026, que tinha deixado a coluna de fora como número de exemplo.
- **Desativados na lista (10/12/2026):** com "Mostrar desativados", o cliente desativado aparece na linha esmaecida e com "· Desativado" ao lado do documento, como no protótipo. A coluna "Situação" saiu.
- **Busca por texto:** sem dígitos, CNPJ e CPF não entram na busca (antes, um texto qualquer também casava com todos os clientes que têm documento).
- **Com pendências (antes "Com atraso", 16/11/2026; renomeado e movido para a 3ª posição em 10/12/2026):** o botão traz os clientes com ao menos uma tarefa ou subtarefa ativa, ainda aberta, com prazo anterior a hoje (dia civil de Brasília, a mesma conta do semáforo). Concluídas, canceladas, desativadas e itens em conferência não contam. Vai na URL como `?situacao=pendencias`. A regra está em `atrasosPorCliente` (`src/lib/clientes.ts`) e roda no contexto de quem pergunta: o colaborador interno só vê o atraso do que a RLS já mostra a ele. A lista do interno (`/meus-clientes`) mantém o botão com o nome "Com atraso".
- **Cadastro incompleto (18/11/2026):** o botão traz os clientes **sem segmento ou sem cidade** (texto vazio ou só com espaços conta como ausente), a mesma marca "Não informado" da lista. Vai na URL como `?situacao=incompleto` e a contagem acompanha a busca e os filtros de segmento, cidade e laudo. A regra está em `clienteIncompleto` (`src/lib/clientes-cadastro.ts`); não há campo novo nem mudança de permissão. Só a lista da administração tem o botão.
- **Portal "Bloqueado" (10/12/2026):** com acesso criado e nenhum usuário Cliente ativo, a coluna mostra "Bloqueado" com o ponto vermelho, seja o bloqueio feito à mão na ficha ou junto com a desativação (C8). Antes aparecia "Sem acesso", que agora é só para quem nunca teve acesso criado.
- **Desativados:** "Mostrar desativados" inclui os clientes desativados.

**Detalhes técnicos.**
- **Rota:** `/clientes`.
- **Funções:** `listarClientes` e `listarCidadesComCliente`, com o componente
  `filtros-clientes.tsx`.
- **Teste:** `cadastro-clientes-cidade.integration.test.ts` e cobertura da ordenação/filtros em
  `laudos-tecnicos.integration.test.ts`.

### C3. Ficha do cliente (Administradora)

**Como funciona.**
- **Blocos da tela:** Cadastro, Responsável Legal, Ponto de Contato, Pessoas Envolvidas,
  **Laudo técnico** (somente ADMIN), **Drive** (documentos), **Projetos** e Acesso ao portal.
- **Data de cadastro:** a ficha administrativa mostra “Cadastrado em” com dia, mês e ano
  da criação original do cliente. A data permanece a mesma após edições e não aparece nas
  fichas contextuais de colaboradores nem no portal.
- **Projetos:** o bloco mostra o total contratado em projetos ativos e tem o atalho para
  criar um projeto já com o cliente selecionado.
- **Pasta do Drive (Fase 5.2):** bloco próprio, acima de Documentos. Mostra "Abrir pasta do cliente ↗" e quem trocou
  o link por último, com "Cadastrar link", "Trocar link" e "Remover link". Só aceita link de pasta em
  `drive.google.com` (link de arquivo tem mensagem própria) e grava a forma canônica, mantendo só a `resourcekey`.
  O aviso fixo lembra de compartilhar a pasta só com os e-mails da diretoria. Com o acesso ao portal bloqueado e
  pasta cadastrada, o bloco "Portal do cliente" lembra de retirar o acesso da pessoa à pasta no Drive. O interno
  vê "Pasta do cliente ↗" no topo dos documentos em `/meus-clientes/[id]`.

**Detalhes técnicos.**
- **Rotas:** `/clientes/[id]` e `/clientes/[id]/editar`.
- **Pasta do Drive:** tabela `pastas_drive_cliente` (uma linha por cliente, `url` nula quando removida, sem `DELETE`),
  com RLS própria: a administração grava em cliente ativo; o cliente e o interno leem só os clientes que a política
  de `clientes` já lhes mostra; o externo nunca lê. Tabela própria porque a linha de `clientes` é legível pelo
  externo. Um gatilho carimba `atualizadoEm` e `atualizadoPorId` pela sessão, e um `CHECK` exige a forma canônica.
  Funções em `src/lib/pasta-drive.ts`; regra do link em `src/lib/pasta-drive-regras.ts`.
- **Funções:** `buscarClienteDetalheSeguro`, `atualizarCliente` e `adicionarDocumento`.
- **Data de cadastro:** usa `Cliente.criadoEm`, campo existente preenchido no banco; a
  ficha administrativa formata somente o dia em UTC por `formatarDataCadastro`.
- **Testes:** `datas.unit.test.ts` cobre a formatação UTC; `laudos-tecnicos.integration.test.ts`
  confirma que a consulta contextual não inclui `criadoEm`; `cadastro-clientes.smoke.test.ts`
  confirma que a leitura administrativa recebe o timestamp.

### C10. Unidades da pessoa jurídica (Fase 5.1)

A ficha administrativa lista os CNPJs, nomes, situação e quantidade de projetos ativos de cada unidade. A principal usa o CNPJ do cadastro. A administração pode cadastrar filiais, editar o nome das unidades e desativar ou reativar uma filial. A desativação exige resolver os vínculos dos projetos ativos. O CNPJ fica reservado, inclusive quando a filial está desativada. Desde a Fase 5.2b, cada unidade ativa tem a linha da pasta do Drive: "Abrir pasta da unidade ↗" com quem trocou por último, ou "Usa a pasta da empresa." ("Sem pasta do Drive." quando a empresa também não tem), com "Cadastrar pasta própria", "Trocar pasta" e "Remover link". A pasta fica na tabela `pastas_drive_unidade`, no molde da pasta da empresa: só a administração grava em unidade ativa, o cliente lê só as unidades ativas da própria empresa, o interno e o externo não leem ([análise da 5.2b](../analises/fase5-2b-pasta-drive-por-unidade.md)). CNPJs numéricos e alfanuméricos usam os mesmos fluxos de cadastro, validação e máscara. [Análise da 5.1](../analises/fase5-1-unidades-do-cliente.md)

### C4. Pessoas envolvidas (RF-028, RF-033, ADR-007)

**Como funciona.**
- **O que são:** pessoas ou empresas ligadas ao cliente que participam do trabalho. Elas
  podem ser responsáveis por tarefas e subtarefas.
- **Telefone opcional:** pode ficar vazio no cadastro inicial e na inclusão posterior pela ficha do cliente, tanto para Pessoa quanto para Empresa/PJ. Isso também permite adicionar outra pessoa à lista sem preencher telefone da anterior. Quando informado, deve ser um celular com DDD e nove dígitos; nome/razão social e e-mail continuam obrigatórios.
- **Colaborador externo:** ao marcar "é um colaborador?", no cadastro ou depois, a pessoa
  recebe um usuário **Colaborador Externo** e um e-mail para definir a senha.
- **Criar acesso (03/12/2026):** na ficha, o botão "Criar acesso" da pessoa abre o cadastro de usuário
  (`/usuarios/novo?pessoa=<id>`) com nome, e-mail e empresa preenchidos, para escolher as tarefas antes de enviar o
  convite. A empresa do externo é este cliente ([análise](../analises/fase4-empresa-antes-do-perfil.md)).

**Detalhes técnicos.**
- **Validação (RF-028):** `validarPessoaEnvolvida` aceita telefone vazio/espaços e valida formato quando preenchido; `validarNovoCliente` reaproveita a regra. A coluna já é opcional, sem migration. Os dois formulários deixam de exigir o campo. Cobertura em `celular.unit.test.ts`, `cadastro-clientes-rf002.unit.test.ts` e `cadastro-clientes.smoke.test.ts`, incluindo persistência e convite por e-mail sem telefone nos dois caminhos e nos dois tipos.
- **Funções:** `adicionarPessoaEnvolvida` e `criarAcessoPessoaEnvolvida`
  (`src/lib/pessoas-envolvidas.ts`). A criação de acesso é recusada se o cliente estiver
  desativado ou se o e-mail já for de outro usuário.
- **Teste:** `cadastro-clientes.smoke.test.ts`, que cobre os três caminhos de criação do
  acesso.

### C5. Mascaramento de dados sensíveis (RF-020)

**Como funciona.** Colaboradores veem os dados cadastrais necessários para o trabalho, mas
**não** o telefone do Responsável Legal e do Ponto de Contato, nem valores financeiros.

**Detalhes técnicos.**
- **Onde é filtrado:** no banco, por views com `security_invoker` e RLS. Nada é
  escondido só na interface.
- **Teste:** `cadastro-clientes-rls.integration.test.ts`, que confere que o telefone não
  vem na resposta, que o cliente de outro projeto fica invisível e que a escrita é
  exclusiva do `ADMIN`.

### C6. Clientes do colaborador (RF-046)

**Como funciona.**
- **Onde:** o colaborador vê em "Clientes" apenas os clientes ligados ao trabalho dele. A lista usa cartões até 900 px e tabela em telas maiores. O documento tem o prefixo **CNPJ** ou **CPF** e a cidade inclui a UF quando informada.
- **Busca e filtros.** Busca por ID, nome, CNPJ, CPF ou cidade, filtros de segmento e Cidade/UF e abas **Todos**, **Com pendências minhas** e **Com atraso**. As duas últimas usam os itens abertos e vencidos do próprio interno, respectivamente. A coluna **Pendências** mostra quantas estão atrasadas quando houver atraso e quantas estão abertas nos demais casos. Links com apenas o município incluem todas as UFs. **Projetos comigo** inclui os projetos acessíveis ativos no cadastro.
- **Resumo da ficha.** Mostra os projetos visíveis a iniciar ou em andamento, os atrasos visíveis divididos entre os do interno, os de colaborador externo e os demais, a próxima tarefa a vencer a partir de hoje e as mesmas pendências pessoais da lista. O quadro de projetos acessíveis inclui o histórico. [Análise de pendências](../analises/clientes-interno-pendencias.md).
- **Cartões com acesso integral.** Basta atribuição explícita a um projeto inteiro ativo no cadastro do cliente, com conta e cliente ativos. **Pessoas da empresa** mostra nomes, cargos, situação da conta externa e contagens de itens acessíveis, com uma linha da empresa para o portal. **Ponto de contato** exibe os campos preenchidos entre nome, cargo e e-mail cadastrado. O telefone do contato segue reservado à administração. [Análise de pessoas](../analises/clientes-interno-pessoas-da-empresa.md) · [Análise de contato](../analises/clientes-interno-ponto-de-contato.md).
- **Dados da ficha.** Documento (CNPJ/CPF), segmento, atividade, porte, município, origem do contato e links do Drive. RG, endereço e CEP ficam reservados à administração. A lateral fica abaixo dos projetos até 1100 px e a trilha **Clientes** preserva a busca e os filtros.

**Detalhes técnicos.**
- **Rotas:** `/meus-clientes` e `/meus-clientes/[id]` (só `ADMIN_INTERNO`).
- **Funções.** `listarClientesContextuais` e `buscarResumoClienteDoInterno` compartilham a contagem pessoal sob RLS. `buscarClienteContextual` limita os dados da ficha e `pessoas_e_contato_do_cliente_para_interno` verifica a atribuição e os cadastros ativos a cada leitura, retornando somente os campos dos dois cartões.

### C7. Acesso do cliente ao portal (RF-029, RF-031)

**Como funciona.**
- **Criar o acesso:** a Administradora cria o acesso, e o convite vai para o e-mail do
  Ponto de Contato (PJ) ou da própria pessoa (PF).
- Após criar, a Administradora recebe um link copiável na ficha mesmo quando o e-mail foi
  enviado. Se o Resend não estiver configurado ou falhar, pode compartilhar esse link
  manualmente. O link vale 7 dias, só pode ser usado uma vez e desaparece ao sair da tela;
  quem o receber pode definir a senha da conta.
- **Reenviar convite pendente:** enquanto o acesso estiver pendente, a ADMIN pode reenviar
  o convite para o e-mail atualmente associado ao login. Cada reenvio invalida o link
  anterior e cria outro com validade de 7 dias; a ficha exibe o novo link copiável mesmo
  quando o Resend falha. O reenvio não aparece para conta bloqueada, cliente desativado ou
  conta que já definiu senha; neste último caso, a pessoa usa “Esqueci minha senha”.
- **Login do cliente no portal:** bloquear a conta impede o login sem desativar a empresa.
  O controle fica separado da situação do cadastro.
- **Hoje:** o cliente, ao entrar, vê apenas **Meu Perfil** (ver limitações).

**Detalhes técnicos.**
- **Funções:** `criarAcessoCliente` (cria o `Usuario` com perfil `CLIENTE` e obtém o link
  junto ao status de envio), `reenviarConviteAcessoCliente` (resolve a conta pelo vínculo
  cliente/perfil e reemite convite pendente), `enviarConviteDefinicaoSenha` (reutilizado
  pelos dois fluxos) e `definirAcessoClienteAtivo`.
- **Segurança:** o link só volta pela Server Action protegida para `ADMIN`; o banco guarda
  somente o hash do token. O link não aparece na consulta da ficha nem fica persistido.
- **Testes:** `reenviar-convite-cliente.integration.test.ts` cobre autorização, vínculo,
  estados, e-mail, invalidação e falha do Resend; `cadastro-clientes.smoke.test.ts` cobre
  reenvio e uso do novo link, além dos fluxos de criação para PJ e PF.

### C11. Ver como o cliente (Fase 5.5)

**Como funciona.**
- No quadro "Portal do cliente" da ficha, o botão **"Ver como o cliente"** abre o portal da empresa exatamente como ela o vê: Painel, Projetos, detalhe do projeto e Relatórios, com a prévia, o PDF e os resumos mensais.
- Uma faixa no topo diz "Você está vendo o portal como <empresa>. Somente leitura.", com as abas do cliente e "Sair da visão do cliente", que volta à ficha.
- A sessão não muda: o menu e a barra superior continuam os da administradora. Meu perfil e os avisos do cliente ficam fora.
- O relatório gerado pela visão diz no rodapé "por <nome> (Múltiplus)".
- Sem usuário cliente ativo (sem acesso criado, com o acesso bloqueado ou com a empresa desativada), o botão fica indisponível com "A empresa ainda não tem acesso ativo ao portal.". O convite pendente conta como acesso: a administradora já vê o que o cliente vai ver.
- Cada página aberta grava um registro. A ficha mostra "Visto como cliente por <nome> em <data e hora>".

**Detalhes técnicos.**
- **Rotas:** `/clientes/[id]/como-cliente` (e `/projetos`, `/[projetoId]`, `/relatorios`), e os PDFs em `/api/clientes/[id]/como-cliente/relatorio` e `/resumo-mensal/[resumoId]`. Só ADMIN; outro perfil é redirecionado, e o PDF responde 404.
- **Leitura:** `abrirVisaoDoCliente` (`src/lib/ver-como-cliente.ts`) escolhe no banco o usuário CLIENTE ativo mais antigo da empresa e devolve o contexto `{ perfil: "CLIENTE", somenteLeitura: true }`. Com ele, `comContextoDeUsuario` começa a transação com `SET TRANSACTION READ ONLY`, e qualquer escrita falha no banco. As páginas usam o mesmo conteúdo do portal (`src/app/(painel)/portal/conteudo-*.tsx`), com os links sob a visão (`rotasDaVisao`).
- **Registro:** tabela `visualizacoes_como_cliente` (migration `20261204220000_visualizacoes_como_cliente`). Administradora e data vêm da sessão por gatilho, o usuário usado precisa ser CLIENTE da mesma empresa, só ADMIN insere e lê, e não há `UPDATE` nem `DELETE`.
- **Testes:** `ver-como-cliente.integration.test.ts` (somente leitura, escolha do usuário, mesma montagem do cliente, registro e RLS), `portal-filtro-projetos.unit.test.ts` (endereços) e `tests/browser/ver-como-cliente.spec.ts` (375 px e desktop, empresa sem acesso, perfil negado).
- Análise: [fase5-5-ver-como-cliente.md](../analises/fase5-5-ver-como-cliente.md).

### C8. Desativar e reativar (RF-039, ADR-008)

**Como funciona.**
- **Desativar o cadastro:** a empresa sai das listagens ativas e fica somente para consulta.
  Pessoas, documentos, projetos, tarefas e subtarefas vinculados ficam indisponíveis até a
  reativação; o histórico é preservado.
- **Bloquear os acessos junto (10/12/2026, [análise](../analises/desativar-cliente-bloquear-acessos.md)):** a
  confirmação traz, já marcada, “Bloquear também o portal do cliente e os acessos das pessoas da empresa”, com a
  contagem. Bloqueia, na mesma transação, o usuário do perfil Cliente e os colaboradores externos cuja pessoa
  envolvida é do cliente, se estiverem ativos. A equipe da Múltiplus e os prestadores de serviço não são tocados, e
  quem já estava bloqueado continua igual. Cada bloqueado recebe a marca `usuarios.bloqueadoComCliente` e uma
  versão de sessão nova (a sessão aberta cai e não volta a valer). Desmarcada a caixa, nenhum acesso muda.
- **Reativar com acessos marcados:** a confirmação traz, já marcada, “Desbloquear também os acessos bloqueados junto
  com a desativação”. Ela devolve só os marcados; quem estava bloqueado antes continua bloqueado. Desmarcada, os
  acessos continuam bloqueados e a marca some. Sem acesso marcado, reativar não pede confirmação.
- **Com o cliente desativado:** bloquear um acesso é permitido; desbloquear é recusado no servidor (“Reative o
  cadastro do cliente antes de desbloquear o acesso.”), na ficha e no “Reativar” de Usuários. Bloquear ou reativar à
  mão tira a marca. Clientes desativados antes desta mudança ficaram com os acessos como estavam.
- **Ação na ficha:** um único botão “Desativar cliente”/“Reativar cliente” fica no topo da
  página de detalhes. A listagem não oferece desativação/reativação; o botão de login do
  portal continua separado.
- **Filtro de registros vinculados:** antes da seção de projetos, a Administradora pode
  mostrar ou ocultar projetos, pessoas envolvidas e links do Drive desativados. O texto de
  apoio informa o escopo desse filtro.
- **Reativar:** devolve tudo como estava (os acessos, conforme a caixa acima).

**Detalhes técnicos.**
- **Função:** `definirAtivo`, com a opção `acessosDaEmpresa` para o cliente; contagens da confirmação em
  `contarAcessosDaEmpresa` (`src/lib/desativacao.ts`). O bloqueio da ficha é `definirAcessoClienteAtivo`.
- **Teste:** `desativar-cliente-bloquear-acessos.integration.test.ts` e o spec de navegador de mesmo nome.
- **Herança sem marcar os filhos:** os filhos não são marcados. A herança é feita pelo RLS
  e por funções `SECURITY DEFINER`.
- **Escrita bloqueada:** escrever em filhos de cliente desativado é recusado no banco,
  inclusive para o `ADMIN`.
- **Teste:** `soft-delete-rf039.integration.test.ts`, com 20 casos.

---

### C9. Laudo técnico por cliente (RF-051)

**Como funciona.** Cada cliente PF ou PJ pode ter um único laudo técnico. No cadastro ou
na edição, marcar "Possui laudo técnico" exige nome, tipo (Ambiental, Rural ou
Agroambiental) e responsável. O responsável é a Talita ou um usuário interno ativo;
ser responsável não concede acesso. Somente a Administradora visualiza e altera o laudo.

Na ficha, a seção fica antes do Drive. O nome do laudo aparece em destaque, seguido do tipo
e do responsável. O histórico é uma linha do tempo; **Nova anotação** abre um diálogo
com texto e links. Cada registro reúne data, autor e documentos, com edição/desativação
no botão **Ações da anotação**. A busca fica junto de **Filtros**, que contém **Mostrar
desativados**. Seu histórico aceita texto, vários links ou ambos,
com autor e data. As anotações podem ser editadas, desativadas e reativadas; o histórico
guarda o texto atual e a última atualização, sem guardar todas as versões anteriores.
Há busca no texto/URLs, paginação de 20 e opção de mostrar desativados. Os links privados
não entram nos documentos compartilhados do cliente. Não há upload nem envio de notificações.

Desmarcar desativa e preserva o laudo; remarcar recupera o mesmo registro. Cliente ou
laudo desativado é somente leitura, e reativar não reativa anotações desativadas
individualmente. Responsável que saiu da equipe permanece identificado; novas escolhas
exigem integrante ativo. Edições concorrentes geram erro sem sobrescrever outra sessão.

O seletor de laudo mostra seu título dentro do campo, e os filtros usam dimensões compactas. A lista de clientes permite filtrar Todos / Com laudo ativo / Sem laudo ativo junto de
busca, cidade e clientes desativados. Sem laudo ativo inclui laudo desativado e ausência
de cadastro. A situação do cliente continua controlada pelo filtro de clientes desativados.

**Detalhes técnicos.**
- Entidades privadas `LaudoTecnico`, `AnotacaoLaudoTecnico` e `LinkAnotacaoLaudoTecnico`;
  clienteId único no banco, RLS ADMIN-only e triggers para vínculos, inatividade e versão.
- Serviço: `src/lib/laudos-tecnicos.ts`; validação: `src/lib/validacao-laudo.ts`.
- Rotas: `/clientes`, `/clientes/novo`, `/clientes/[id]` e `/clientes/[id]/editar`.
- Inputs de cliente aceitam `laudoTecnico` opcional; omissão preserva o existente.
  Cliente e laudo são gravados na mesma transação. Links aceitam HTTP/HTTPS.
- Filtro de URL: `laudo=com|sem`; histórico: `laudoBusca`, `laudoDesativados=1`, `laudoPagina`.
- Interface: `laudo/secao.tsx` e `laudo/anotacoes.tsx`; diálogo nativo com foco contido,
  fechamento por Esc e retorno de foco. Ícones Tabler, tokens existentes e layout em
  coluna no celular. Conferência visual registrada em [design-qa](../../design-qa.md).
- Controle otimista por versão; instantes em UTC, apresentação em Brasília.
- Testes: `laudos-tecnicos.unit.test.ts`, `laudos-tecnicos.integration.test.ts` e
  `laudos-tecnicos.smoke.test.ts` (validação, RLS, atomicidade, concorrência e ciclo PF/PJ).
- Análise: [laudo técnico](../analises/laudo-tecnico.md).

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L1 | O painel do cliente (RF-012) e o controle de licenças (RF-010) ainda não existem. | O cliente com acesso ao portal só vê Meu Perfil. |
| L2 | A migração assistida de dados (RF-044) e a exclusão por solicitação LGPD (RF-045) não foram implementadas. | — |
| L5 | A policy RLS de `pessoas_envolvidas` ainda permite consulta contextual por colaboradores vinculados, embora as telas atuais não leiam essa tabela. | Uma consulta direta por função do servidor pode expor os campos permitidos pela policy; rever a policy em análise própria. |
| L4 | Pasta vazia ``src/app/(painel)/meus-clientes/`[id`]``, resíduo de um comando do PowerShell. | Fora do git e sem efeito. Pode ser apagada. |
| L6 | Resolvida em 10/12/2026: a lista e a desativação seguem o protótipo `06-clientes`, com o portal "Bloqueado" e o bloqueio dos acessos ao desativar ([análise](../analises/desativar-cliente-bloquear-acessos.md)). | — |

## Histórico de alterações

| Data | Commit | Alteração |
|---|---|---|
| 2026-12-08 | este commit | A lista de estados passa a vir da página no servidor, por streaming, e não mais por server action: o "Salvar" do cadastro e da edição não espera mais o IBGE. Resolve a limitação L7 e tira da `jornada-perfis` a espera pela lista. |
| 2026-12-10 | este commit | Desativar o cliente com a opção de bloquear o portal e os acessos da empresa; reativação devolve só os bloqueados junto; portal "Bloqueado" na lista; bloquear troca a versão da sessão ([análise](../analises/desativar-cliente-bloquear-acessos.md)). |
| 2026-12-10 | f03dafe | Lista de clientes alinhada ao protótipo `06-clientes`: coluna "Pendências" com a contagem de atrasados, botão "Com pendências", "CNPJ"/"CPF" no documento, "Cidade/UF", "Nenhum" em projetos ativos, desativado esmaecido no lugar da coluna Situação, ícone no "Novo cliente" e cartão de celular mais compacto. |
| 2026-12-08 | 75b2926 | Registrada a limitação L7 (o "Salvar" espera a lista de estados do IBGE); a jornada `jornada-perfis` passa a esperar a lista antes de salvar. |
| 2026-12-05 | este commit | Fase 5.2b: pasta do Drive própria por unidade, na seção de unidades da ficha. |
| 2026-12-04 | 4accd09 | Fase 5.5: "Ver como o cliente" na ficha, com a prévia somente leitura do portal e o registro de cada visualização. |
| 2026-12-04 | 63a62d2 | Fase 5.2: pasta do Drive do cliente na ficha da administração e do interno. |
| 2026-12-03 | c505c3f | Fase 5.1: gerenciar unidades de PJ e aceitar CNPJs alfanuméricos. |
| 2026-12-03 | este commit | "Criar acesso" da pessoa envolvida abre o cadastro de usuário preenchido, com a empresa travada ([análise](../analises/fase4-empresa-antes-do-perfil.md)) |
| 2026-11-18 | este commit | Botão "Cadastro incompleto" (sem segmento ou sem cidade) na lista de clientes da administração |
| 2026-11-16 | este commit | Botão "Com atraso" na lista de clientes da administração e do colaborador interno |
| 2026-11-16 | este commit | Clientes do colaborador com busca, filtros de segmento e cidade e coluna Projetos comigo |
| 2026-11-16 | este commit | Lista de clientes com busca por ID, filtro de segmento, colunas Projetos ativos e Portal do cliente e botões com e sem projeto ativo; busca por texto deixa de casar com todos os clientes com documento |
| 2026-11-13 | este commit | Ficha contextual sem RG, endereço e CEP; `/meus-clientes` só para o colaborador interno ([análise](../analises/restricao-externo-e-agenda-interno.md)) |
| 2026-11-12 | este commit | Ajustar a lista de clientes dos colaboradores |
| 2026-11-10 | este commit | Iniciar adaptação visual da listagem de clientes |
| 2026-11-02 | este commit | Adicionar rolagem vertical interna e cabeçalho fixo à tabela ([análise](../analises/rolagem-interna-listagens.md)) |
| 2026-11-03 | este commit | Compactar os filtros e identificar o seletor de laudo dentro do campo |
| 2026-11-03 | este commit | Ampliar a largura da listagem e manter CNPJ/CPF em uma linha |
| 2026-11-02 | este commit | Remover desativar/reativar da listagem e manter a ação na ficha ([análise](../analises/remover-desativacao-listagem-clientes.md)) |
| 2026-10-30 | `este commit` | Manter “Ver detalhe” em uma linha na listagem |
| 2026-10-27 | este commit | Explicar validação e fluxos de clientes, pessoas envolvidas e laudos no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-26 | este commit | Mostrar a data original de cadastro na ficha administrativa do cliente, sem expô-la nas visões contextuais ([análise](../analises/data-cadastro-cliente.md)). |
| 2026-10-23 | este commit | Restringir as páginas administrativas de `/clientes` ao ADMIN e manter a visão contextual de colaboradores; policy de `pessoas_envolvidas` fica registrada para revisão própria ([análise](../analises/guarda-clientes-subtarefa-colaborador-links-email.md)). |
| 2026-10-21 | este commit | Visual do laudo aprovado: resumo em destaque, histórico em linha do tempo, documentos com ação de abrir e formulário em diálogo. |
| 2026-10-21 | este commit | Laudo técnico privado por cliente, histórico editável, links, filtro e desativação preservada; ver [análise](../analises/laudo-tecnico.md). |
| 2026-10-21 | este commit | Ordenar a lista central de clientes pelo número de identificação crescente, mantendo filtros e visão contextual de colaboradores ([análise](../analises/ordenacao-lista-clientes-id.md)). |
| 2026-10-20 | este commit | Telefone opcional de Pessoa Envolvida nos dois caminhos e tipos; manter validação se preenchido e acesso por e-mail. Ver [análise](../analises/telefone-opcional-pessoa-envolvida.md). |
| 2026-10-08 | `ee7db52` | Reenviar convite de acesso para cliente pendente, com link copiável e invalidação do anterior ([análise](../analises/reenviar-convite-cliente-pendente.md)) |
| 2026-10-08 | `a5191c8` | Reposicionar e esclarecer o filtro de registros desativados na ficha |
| 2026-10-08 | `aeb2288` | Manter um único botão de desativar/reativar cliente no topo da ficha |
| 2026-10-08 | `d27e273` | Separar na ficha o controle de login do portal da situação do cadastro e remover ação duplicada de desativação |
| 2026-10-05 | `1339997` | Link manual de definição de senha mostrado após criar acesso, com cópia e estado do envio ([análise](../analises/link-manual-convite-cliente.md)) |
| 2026-10-01 | `9e20f9c` | Links de documentos limitados a URLs HTTP/HTTPS no servidor ([análise](../analises/validacao-esquema-links.md)) |
| 2026-09-09 | `d84bd34` | Sprint 2: cadastro de clientes PJ com Responsável Legal, Ponto de Contato, pessoas e documentos |
| 2026-09-10 | `334d49e` | Cliente Pessoa Física (ADR-006) |
| 2026-09-10 | `4818298` | Correções pós-aprovação: Pessoas Envolvidas substituem "Pessoas do Operacional" (ADR-007) |
| 2026-09-16 | `3e21143` | Layout responsivo e acessibilidade |
| 2026-09-16 | `1169d46`, `f672ec7` | Desativação de clientes. Cliente desativado não aceita criar acesso |
| 2026-09-18 | `192c7ec` | Máscaras de CPF e CNPJ |
| 2026-09-18 | `fa3035c` | Colaboradores passam a ver os clientes relacionados |
| 2026-09-25 | `65bf329`, `9f53772` | Ficha do cliente para colaboradores |
| 2026-09-25 | `d26ab9d`, `7f3d748`, `28537e0` | Projetos na ficha do cliente e atalho para criar projeto |
| 2026-09-28 | `f005c46` | Número de identificação sequencial |
| 2026-09-28 | `2af30bc` | Filtros aplicados automaticamente |
| 2026-09-28 | `edac240`, `e2292d8`, `566b48a` | Desativação do cliente separada do acesso ao portal |
| 2026-09-29 | `95589d2` | Controles de acesso exibidos na ficha |
| 2026-09-29 | `d731f79` | Blocos da ficha voltam a ter o fundo `papel` (cor `fundo` não existia) |
| 2026-09-30 | `1d88b94` | Máscara e validação de celular para dados de cliente e Pessoas Envolvidas; ver [análise](../analises/formatacao-campos-telefone.md) |
| 2026-11-13 | este commit | Lista e ficha refeitas no padrão do protótipo `06-clientes`: tabela que vira cartões no celular, ficha em duas colunas com resumo, projetos, pessoas envolvidas e laudo à esquerda e dados, contatos, portal e documentos à direita; campo vazio em âmbar ("Não informado") |
| 2026-11-13 | este commit | Lista e ficha dos clientes do colaborador no padrão do protótipo `06-clientes`, sem alterar o que ele pode ver |
