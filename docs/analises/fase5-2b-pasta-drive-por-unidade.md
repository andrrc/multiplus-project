# Análise da etapa 5.2b — Pasta do Drive por unidade

- **Data** — 04/12/2026.
- **Status** — André aprovou as recomendações 1a a 5a em 04/12/2026. Implementada em 05/12/2026 (seção 8).
- **Origem** — Resposta da Talita de 04/12/2026: os clientes com várias unidades usam **uma pasta do Drive por unidade** ([decisões](../decisoes-desenvolvimento.md)). Isso faz valer a alternativa 4b da [5.2](fase5-2-pasta-do-drive.md): pasta opcional por unidade, com a da empresa como padrão.
- **Referências:**
  - Análise da 5.2 ([fase5-2-pasta-do-drive.md](fase5-2-pasta-do-drive.md)), decisão 4.
  - Análise da 5.1 ([fase5-1-unidades-do-cliente.md](fase5-1-unidades-do-cliente.md)): unidades por CNPJ e seletor de unidade no portal.

## 1. Escopo

Cada unidade de uma empresa pessoa jurídica pode ter o **próprio link de pasta do Drive**. A pasta da empresa continua existindo e vale para a unidade que não tiver pasta própria.

Entra:
1. Na ficha do cliente, na seção de unidades, a administração cadastra, troca ou remove o link de cada unidade.
2. No portal, o cliente abre a pasta certa:
   - **Painel com uma unidade escolhida**: o cartão "Documentos" abre a pasta da unidade, ou a da empresa se a unidade não tiver.
   - **Painel com todas as unidades**: o cartão lista as pastas, a da empresa e as de cada unidade que tiver uma.
   - **Meu perfil**: a mesma lista.
   - **Menu "Documentos ↗"**: abre direto a pasta quando só existe uma; quando há mais de uma, leva ao cartão "Documentos" do Painel, que lista todas (decisão 3).
3. O "Ver como o cliente" mostra o mesmo, porque usa o conteúdo do portal.

Fica fora:
- Integração com a API do Google: o sistema continua guardando só o link, e o acesso é liberado no próprio Drive.
- Pessoa física, que não tem unidades: nada muda.
- Pasta por projeto: os links de documento por projeto (RF-013) já cobrem isso.

## 2. O que existe no sistema

- **Pasta da empresa** (5.2): tabela `pastas_drive_cliente`, com um link por cliente, gravado só pela administração. O banco carimba quem trocou e quando, e "remover" esvazia o link sem `DELETE` (RF-039). Leem a administração, o próprio cliente e o interno que enxerga o cliente; o externo nunca lê. A validação do link fica em `normalizarLinkPastaDrive` (`src/lib/pasta-drive-regras.ts`).
- **Onde aparece:** menu "Documentos ↗" (`layout.tsx`), cartão "Documentos" do Painel (`conteudo-painel.tsx`), Meu perfil do cliente, ficha da administração e ficha do interno (`/meus-clientes/[id]`). As três telas do cliente usam `buscarPastaDriveDoCliente`.
- **Unidades** (5.1): tabela `unidades_cliente`, com o RLS lido pela administração e pelo cliente da própria empresa (só as unidades ativas). O interno não lê unidades. O portal escolhe a unidade pelo parâmetro `unidade` do endereço.
- **Situação dos dados:** a Talita ainda não tem o levantamento das unidades de cada cliente (resposta 1 de 04/12/2026). Até ele existir, quase nenhuma empresa terá mais de uma unidade cadastrada, e a pasta por unidade fica pronta, mas sem uso.

## 3. Modelo proposto

Tabela nova **`pastas_drive_unidade`**, no mesmo molde da pasta da empresa:

| Coluna | Tipo | Regra |
|---|---|---|
| `unidadeId` | texto, chave | Uma pasta por unidade; referência a `unidades_cliente`. |
| `clienteId` | texto | Gravado junto, para o RLS e para conferir que a unidade é desse cliente (chave composta `clienteId, unidadeId`, que já existe em `unidades_cliente`). |
| `url` | texto, opcional | Mesma validação do banco da 5.2. `NULL` quando removido. |
| `atualizadoEm`, `atualizadoPorId` | | Carimbados pelo banco a partir da sessão. |

Por que uma tabela e não uma coluna em `unidades_cliente`: mantém o carimbo de quem trocou o link, o mesmo padrão e a mesma validação da pasta da empresa, e não mexe no gatilho que protege a identidade da unidade.

**RLS:**
- `SELECT`: administração; cliente só das unidades **ativas** da própria empresa ativa (a mesma condição da política de `unidades_cliente`). O interno não lê (decisão 4). O externo nunca lê.
- `INSERT` e `UPDATE`: só administração, com cliente e unidade ativos. Sem `DELETE`.
- Gatilho: carimbo de quem e quando; recusa trocar a unidade ou o cliente da linha.

## 4. Fluxos

**Administração (ficha do cliente, seção de unidades):** cada unidade ganha a linha "Pasta do Drive", com "Cadastrar", "Trocar" e "Remover", a mesma validação e as mesmas mensagens da pasta da empresa. Unidade sem pasta mostra "Usa a pasta da empresa" (ou "Sem pasta", se a empresa também não tiver).

**Cliente (portal):**
- Lista de pastas visíveis: a da empresa, se houver, e a de cada unidade ativa que tiver link, com o nome da unidade ("Pasta da unidade Tatuí").
- Painel com unidade escolhida: um botão só, com a pasta da unidade ou, sem ela, a da empresa.
- Painel com todas as unidades e Meu perfil: a lista inteira.
- Menu "Documentos ↗": com uma pasta só, abre o Drive em nova aba, como hoje; com mais de uma, vira "Documentos" sem a seta e leva ao cartão do Painel (`/portal#documentos`).

**Unidade desativada:** a pasta some do portal pelo RLS e volta se a unidade for reativada.

## 5. Migração e implantação

- Migration nova com a tabela, o gatilho, o `GRANT` e as políticas. Nenhum dado é copiado: todas as unidades começam usando a pasta da empresa.
- Depois do deploy, a administração cadastra as pastas das unidades conforme o levantamento da Talita.

## 6. Critérios de aceite e verificação

- **Integração (RLS e permissão)**, com perfis permitidos e negados:
  - a administração grava, troca e remove; cliente, interno e externo não gravam;
  - o cliente lê só as pastas das unidades ativas da própria empresa; de outra empresa, não;
  - pasta de unidade desativada some do cliente;
  - o interno e o externo não leem;
  - o carimbo vem da sessão, e a linha não muda de unidade nem de cliente;
  - unidade de outro cliente na mesma linha é recusada.
- **Unitários:** qual pasta abrir (unidade escolhida com e sem pasta própria, todas as unidades, só a da empresa, nenhuma) e o comportamento do menu com uma ou mais pastas.
- **Navegador:** a administração cadastra a pasta de uma unidade na ficha; o cliente vê a pasta da unidade ao escolhê-la, a lista com todas as unidades e o menu levando ao cartão; em 375 px e no desktop, sem rolagem lateral.
- Atualizar `docs/funcionalidades/clientes.md`, `area-exclusiva-cliente.md`, a análise da 5.2 e o planejamento.

## 7. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Onde guardar** | **1a.** Tabela própria `pastas_drive_unidade`, no molde da pasta da empresa, com carimbo e sem `DELETE`. | **1b.** Coluna `pastaDriveUrl` em `unidades_cliente`. Mais simples, mas sem registro de quem trocou e mexendo no gatilho da unidade. |
| **2. Pasta da empresa** | **2a.** Continua existindo e vale para a unidade sem pasta própria. No Painel com todas as unidades, aparece junto das pastas das unidades. | **2b.** Com pasta própria em alguma unidade, a da empresa some do portal. Esconde a pasta geral, onde ficam os documentos da empresa toda. |
| **3. Menu "Documentos"** | **3a.** Com uma pasta, abre o Drive direto; com mais de uma, leva ao cartão "Documentos" do Painel, que lista todas. | **3b.** O menu abre sempre a pasta da empresa. Quem quiser a da unidade usa o Painel. Fica confuso quando a empresa não tem pasta e as unidades têm. |
| **4. Colaborador interno** | **4a.** Continua vendo só a pasta da empresa na ficha dele, como hoje. A equipe da Múltiplus organiza o Drive e chega às pastas das unidades por ela. | **4b.** O interno também vê as pastas das unidades dos projetos atribuídos a ele. Pede uma política nova, porque hoje ele não lê as unidades. |
| **5. Quando fazer** | **5a.** Implementar agora, para a administração cadastrar as pastas conforme o levantamento das unidades for chegando. | **5b.** Esperar o levantamento da Talita. Evita código sem uso, mas atrasa a entrega quando os dados chegarem. |

## 8. Implementação (05/12/2026)

**Banco** (`20261204230000_pastas_drive_unidade`):
- tabela `pastas_drive_unidade`, com chave composta `(clienteId, unidadeId)` para `unidades_cliente`;
- mesmo `CHECK` da forma canônica e gatilho `carimbar_pasta_drive_unidade`, que carimba quem e quando e recusa trocar a unidade ou o cliente da linha;
- RLS: o cliente lê pelo RLS de `unidades_cliente` (unidades ativas da própria empresa ativa); só ADMIN insere e altera, em cliente e unidade ativos; sem `DELETE`.

**Aplicação:**
- `src/lib/pasta-drive-regras.ts`: `pastasVisiveis`, `pastasDaUnidade` e `linkDoMenuDocumentos`, sem banco.
- `src/lib/pasta-drive.ts`: `buscarPastasDriveDoCliente` e `definirPastaDriveUnidade`. `buscarPastaDriveDoCliente`, da pasta da empresa, continua como estava.
- `listarUnidadesAdministracao` traz a pasta de cada unidade, e `salvarPastaDriveUnidadeAction` grava pela ficha.
- Telas:
  - ficha da administração: linha da pasta em cada unidade ativa, em `unidades-cliente.tsx`;
  - cartão "Documentos" do Painel, com âncora `#documentos`;
  - Meu perfil;
  - menu, com `ItemDocumentos` em dois formatos: Drive ou cartão do Painel.

**Testes:**
- `pasta-drive-regras.unit.test.ts`: pastas visíveis, pasta da unidade escolhida e menu.
- `pasta-drive-unidade.integration.test.ts`:
  - gravação e carimbo;
  - link inválido;
  - unidade de outro cliente;
  - perfis negados pela aplicação e pelo banco;
  - remoção;
  - leitura do cliente;
  - interno e externo sem leitura;
  - unidade desativada.
- `tests/browser/pasta-drive-unidade.spec.ts`: cadastro na ficha e, em 375 px, a lista com todas as unidades, o menu levando ao cartão, a pasta da unidade escolhida, a da empresa na unidade sem pasta e Meu perfil.
