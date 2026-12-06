# Análise — colaborador externo que não é funcionário do cliente (prestador de serviço)

- **Data** — 05/12/2026.
- **Status** — André aprovou as recomendações 1a a 5a em 05/12/2026. Implementada no mesmo dia (seção 8).
- **Origem** — Resposta da Talita de 04/12/2026: **existe colaborador externo que não é funcionário do cliente**, como um laboratório ou um prestador que atende vários clientes ([decisões](../decisoes-desenvolvimento.md)). É a pergunta da seção 7 da análise [empresa antes do perfil](fase4-empresa-antes-do-perfil.md).
- **Referências:**
  - Análise da Fase 4, empresa antes do perfil (decisões 1a, 2a, 3a e 5a; implementação na seção 10).
  - ADR-007 (pessoas envolvidas) e RF-046 (nota do SRS: "o Colaborador Externo pode ser terceiro de fora da Múltiplus").
  - Análises da 5.3 e da 5.3b: quem o portal mostra como "da sua empresa".

## 1. O problema

Desde a Fase 4, a empresa do colaborador externo é o **cliente da pessoa envolvida** ligada a ele, e o banco recusa dar a ele tarefa de outro cliente (gatilhos com `externo_de_outra_empresa`). Isso segue o protótipo: o externo é "pessoa da empresa cliente".

Um laboratório que faz as análises de efluentes de três clientes não cabe nesse modelo:
- como pessoa envolvida de um cliente, ele só recebe tarefas desse cliente;
- não dá para criar uma conta por cliente, porque o e-mail é único;
- deixá-lo "Sem empresa" não funciona: o servidor recusa atribuição nova a externo sem empresa (decisão 3a da Fase 4).

## 2. O que existe no sistema

- **Empresa do usuário** (`src/lib/empresa-usuario.ts`, `src/lib/usuarios.ts`): o passo 1 do cadastro escolhe "Múltiplus Ambiental (equipe)" ou um cliente ativo. O externo de cliente ganha uma pessoa envolvida na mesma transação. "Sem empresa" existe só para o externo antigo.
- **Regra no banco:** `externo_de_outra_empresa(usuario, projeto)` só é verdadeira para externo **com** pessoa envolvida de outro cliente. Um externo sem pessoa envolvida não é barrado pelo banco; quem barra item novo é o servidor.
- **O que o externo vê** (RLS): só as tarefas e subtarefas atribuídas a ele, os comprovantes e as mensagens desses itens e a linha básica do cliente dessas tarefas, com os dados sensíveis mascarados. Isso já vale por atribuição, não por empresa: um externo com tarefas de três clientes vê só essas tarefas.
- **Portal do cliente:** o responsável só conta como "da sua empresa" (selo "Com a sua empresa", nome e cargo no "Precisa de vocês") quando é pessoa envolvida do cliente do projeto, ou externo ligado a uma pessoa envolvida desse cliente. Um prestador não seria "da empresa".

## 3. Opções de modelo

| | Como | A favor | Contra |
|---|---|---|---|
| **A** | **Cadastro de prestadores.** Tabela `prestadores` (nome, CNPJ opcional, ativo) e coluna `usuarios.prestadorId`. O externo é **de um cliente** (pessoa envolvida, como hoje) **ou de um prestador**, nunca dos dois. O de prestador recebe tarefas de qualquer cliente. | A coluna Empresa da lista diz "Laboratório Alfa". Vários funcionários do mesmo laboratório ficam agrupados. Não mexe na regra do externo de cliente. | Tabela e tela novas. |
| B | **Prestador sem cadastro.** Só uma marca `usuarios.prestador` (sim ou não) e o nome da empresa em texto livre. | Menor. | O mesmo laboratório escrito de dois jeitos vira duas empresas. Sem lugar para desativar o prestador inteiro. |
| C | **Externo de vários clientes.** Um vínculo por cliente (várias pessoas envolvidas para um usuário). | Restringe o prestador aos clientes escolhidos. | Muda o ADR-007 (um usuário, uma pessoa envolvida), a troca de empresa, a ficha e o portal. É a mais cara e a mais arriscada. |

A recomendação é a **A** (decisão 1).

## 4. Proposta (com a opção A)

### 4.1 Dados

- Tabela `prestadores`: `id`, `nome`, `cnpj` (opcional, validado e único quando informado), `ativo`, `criadoEm`. Sem `DELETE` (RF-039).
- Coluna `usuarios.prestadorId`, opcional. Uma restrição no banco garante que só o externo tem prestador e que ninguém tem prestador **e** pessoa envolvida ao mesmo tempo.
- **RLS de `prestadores`:** a administração lê e grava; o interno lê (para ver a empresa do externo nas telas dele); o externo lê só o próprio prestador; o cliente não lê.

### 4.2 Cadastro e edição do usuário

- O passo 1 ganha o grupo **"Prestadores de serviço"** abaixo dos clientes, com os prestadores ativos e **"+ Novo prestador"** (nome e CNPJ opcional), criado na mesma tela (decisão 3).
- Prestador escolhido: o passo 2 só oferece "Colaborador externo", e o passo 3 lista as tarefas ativas de **todos** os clientes ativos. Não cria pessoa envolvida.
- Troca de empresa (decisão 5a da Fase 4 estendida):
  - de cliente para prestador: a pessoa envolvida antiga fica sem acesso, como hoje, e as atribuições continuam valendo;
  - de prestador para cliente: saem as atribuições de outros clientes, com a mesma recusa enquanto ele for responsável por item de outro cliente.
- O externo antigo "Sem empresa" pode passar a prestador na edição, e assim volta a receber itens novos.

### 4.3 Regra de atribuição

- **Externo de cliente:** nada muda, continua só com tarefas do próprio cliente.
- **Externo de prestador:** recebe tarefa de qualquer cliente. O banco já aceita, porque ele não tem pessoa envolvida. O servidor passa a tratar "tem prestador" como empresa válida, no lugar da recusa de "Sem empresa".
- **Prestador desativado:** os externos dele não recebem item novo, e as atribuições atuais continuam, como no externo antigo sem empresa. Desativar o prestador não desativa as contas: cada usuário continua sendo desativado na tela de usuários (decisão 4).

### 4.4 Telas

- Lista e ficha do usuário: a coluna e o campo Empresa mostram o nome do prestador com a etiqueta "Prestador".
- Prestadores (decisão 3a): lista simples em **Configurações → Prestadores de serviço**, com editar nome e CNPJ, desativar e reativar, e a contagem de usuários de cada um.
- Telas do externo (Minhas tarefas, Instruções, comprovantes e mensagens): o texto não fala em "sua empresa", e nada muda.

### 4.5 Portal do cliente

O item com prestador responsável segue com o selo "Com a Múltiplus" e sem nome, porque o prestador não é da empresa do cliente (decisão 5a). É o comportamento de hoje para o externo sem pessoa envolvida desse cliente.

## 5. Riscos

- **O prestador vê dados de vários clientes.** Ele vê só as tarefas atribuídas a ele e a linha básica do cliente de cada uma, já mascarada, como qualquer externo. A atribuição continua sendo o controle: quem atribui é a administração e, no caminho dele, o interno.
- **O interno atribuindo prestador.** Pelo caminho do interno, o externo precisa já ter atribuição no projeto para virar responsável (`responsavel_valido_no_projeto`). Isso continua valendo, então o interno não leva um prestador a um projeto novo sozinho.
- **Duas formas de empresa no externo.** Mitigado pela restrição no banco: ou pessoa envolvida, ou prestador.

## 6. Critérios de aceite e verificação

- **Integração (RLS e permissão)**, com perfil permitido e negado:
  - só a administração cria e altera prestador;
  - o interno lê, e o cliente não;
  - o externo lê só o próprio prestador;
  - a restrição recusa usuário com prestador e pessoa envolvida juntos, e prestador em perfil que não é externo;
  - o externo de prestador recebe tarefas de dois clientes diferentes;
  - o externo de cliente continua recusado em outro cliente;
  - prestador desativado bloqueia item novo e mantém os atuais;
  - troca de cliente para prestador e de prestador para cliente.
- **Unitários:** perfis permitidos para prestador e leitura da escolha de empresa.
- **Navegador:** cadastro de externo com "+ Novo prestador" e atribuição em dois clientes; lista com a etiqueta "Prestador"; tela de prestadores em Configurações; 375 px e desktop.
- **Portal:** um item com prestador responsável aparece "Com a Múltiplus", sem nome.
- Atualizar `docs/funcionalidades/usuarios.md`, as decisões e o planejamento.

## 7. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Modelo** | **1a.** Cadastro de prestadores (opção A): o externo é de um cliente ou de um prestador. | **1b.** Só a marca e o nome em texto (opção B). **1c.** Externo de vários clientes (opção C). |
| **2. Clientes do prestador** | **2a.** O prestador pode receber tarefa de qualquer cliente; quem controla é a atribuição. | **2b.** Lista de clientes autorizados por prestador. Mais controle, mais uma tela e mais uma regra no banco. |
| **3. Onde cadastrar o prestador** | **3a.** "+ Novo prestador" no cadastro do usuário e uma lista em Configurações para editar, desativar e reativar. | **3b.** Só em Configurações, antes de cadastrar o usuário. |
| **4. Prestador desativado** | **4a.** Os externos dele não recebem item novo; as contas continuam e são desativadas uma a uma. | **4b.** Desativar o prestador desativa todas as contas dele em cascata. |
| **5. Portal do cliente** | **5a.** Item com prestador responsável fica "Com a Múltiplus", sem nome. | **5b.** Selo novo "Com o laboratório/prestador", com o nome do prestador. Muda os quadros da situação geral. |

**Perguntas à Talita (não bloqueiam a recomendação):**
1. Quem contrata o laboratório ou o prestador: a Múltiplus ou o cliente? Se for o cliente, ele talvez prefira ver o item "Com a sua empresa" ou com o nome do prestador (decisão 5).
2. Algum prestador só pode ver tarefas de clientes específicos (decisão 2)?
3. Quantos prestadores e quantas pessoas por prestador existem hoje, mais ou menos?

## 8. Implementação (05/12/2026)

**Banco** (`20261205010000_prestadores`):
- tabela `prestadores` (`nome`, `cnpj` opcional, normalizado e único, `ativo`, `criadoEm`), sem `DELETE`;
- coluna `usuarios.prestadorId`, com o `CHECK` `usuarios_prestador_so_externo`: só o externo tem prestador, e nunca junto de pessoa envolvida;
- RLS: ADMIN e ADMIN_INTERNO leem todos, o externo lê só o próprio, o cliente não lê; só ADMIN insere e altera.
- Os gatilhos da Fase 4 não mudaram: o externo de prestador não tem pessoa envolvida, então `externo_de_outra_empresa` já o deixa passar.

**Aplicação:**
- `src/lib/empresa-usuario.ts`: escolhas `PRESTADOR` (valor `PRESTADOR:<id>`) e `NOVO_PRESTADOR`, só com o perfil Colaborador externo; `situacaoDoExterno` recebe o prestador e devolve `prestador_inativo` quando ele está desativado.
- `src/lib/prestadores-regras.ts` (validação de nome e CNPJ e chave do nome) e `src/lib/prestadores.ts` (listar, cadastrar, editar, desativar e reativar, e conferir duplicidade).
- `src/lib/usuarios.ts`: cadastro e edição com prestador, inclusive o "+ Novo prestador" gravado na mesma transação da conta; troca de cliente para prestador (a pessoa envolvida fica sem acesso e as atribuições continuam) e de prestador para cliente (vale a regra da troca de cliente); lista com a empresa do prestador e a marca `prestador`; atribuição avulsa com a regra do prestador.
- `src/lib/projetos-tarefas.ts`: o responsável de tarefa e subtarefa segue a mesma regra.
- Telas: grupo "Prestadores de serviço" e "+ Novo prestador" no campo Empresa, passo 3 com as tarefas de todos os clientes, etiqueta "Prestador" na lista e na ficha, aviso de prestador desativado na ficha e a aba Configurações → Prestadores de serviço.

**Portal (decisão 5a):** o item com prestador responsável fica "Com a Múltiplus". Como acontece com qualquer responsável da equipe, a trilha mostra o nome dele ("com Lia"). A proposta dizia "sem nome"; em 05/12/2026 o André decidiu manter o nome aparecendo, sem mudar a função `etapas_portal`.

**Testes:**
- `prestadores-regras.unit.test.ts` e `empresa-usuario.unit.test.ts`: validação, chave do nome, leitura da escolha, perfis do prestador e situação do externo.
- `prestadores.integration.test.ts`, com 16 casos: permissão pela aplicação e pelo banco, leitura por perfil, duplicidade, restrição de `usuarios`, cadastro com prestador e "+ Novo prestador", tarefas de dois clientes, prestador desativado, as trocas de empresa e o portal.
- `tests/browser/prestador-de-servico.spec.ts`: cadastro com "+ Novo prestador" e tarefas de dois clientes, lista e ficha em 375 px; aba de Configurações no desktop e em 375 px.
