# Análise da etapa 5.2 — Pasta do Drive do cliente

- **Data** — 04/12/2026.
- **Status** — André aprovou as recomendações 1a a 5a em 04/12/2026. Implementada e publicada em 04/12/2026 (`63a62d2`, seção 8).
- **Referências** — Especificação do cliente, seções 3.4, 4, 5.1 (bloco 8) e 5.4 (`telas-novas/cliente/00-especificacao-cliente.md`). Protótipos `cliente/01-painel.html` (menu "Documentos ↗" e cartão "Documentos"), `sistema-gestao-multiplus/06-clientes.html` e `colaborador-interno/06-clientes.html` (item "Pasta do cliente" na ficha).

## 1. Escopo

A Múltiplus guarda licenças, protocolos, relatórios e laudos entregues numa pasta do Google Drive por empresa, organizada à mão. O sistema não sobe nem lista arquivos: guarda **o link dessa pasta** e o mostra:

- no menu do cliente, como **Documentos ↗**, que abre a pasta em nova aba;
- no Painel do portal, no cartão **Documentos** com o botão **Abrir pasta no Google Drive**;
- em **Meu perfil → O que você acessa**, para o cliente;
- na ficha do cliente, como **Pasta do cliente**, para a administração e para o interno com acesso ao cliente.

**Fora do escopo.** Integração com a API do Google (listar, enviar ou compartilhar arquivos), controle de acesso à pasta e pasta por unidade (seção 7, decisão 4). Os links de documentos avulsos (RF-013) continuam como estão.

## 2. O que existe no sistema

- **Links de documento (RF-013).** A tabela `documentos` guarda links do Drive por cliente e, opcionalmente, por projeto. A ficha tem "+ Adicionar link do Drive". O portal mostra, no detalhe do projeto, os links do projeto e os gerais do cliente. Não existe a noção de "pasta principal".
- **Visibilidade da linha do cliente.** A política `clientes_select` libera a linha inteira do cliente ao cliente, ao interno atribuído e ao **externo** com tarefa ou subtarefa na empresa. O RLS do Postgres é por linha: uma coluna nova em `clientes` seria legível por esses perfis numa consulta direta, mesmo que a tela não a mostre.
- **Menu.** `src/lib/navegacao.ts` é uma lista fixa por perfil, sem item externo nem item que dependa de dado do cliente.
- **Validação de link.** As instruções (Fase 2, etapa 4b) já validam links do Drive para vídeo em `src/lib/instrucoes-regras.ts`.

## 3. Modelo proposto

Tabela própria, uma linha por cliente:

| Campo | Regra |
|---|---|
| `clienteId` | Chave primária e FK para `clientes`. Só pessoa jurídica ou física ativa. |
| `url` | Link HTTPS de pasta do Google Drive, normalizado no servidor (seção 7, decisão 2). Vazio quando removido. |
| `atualizadoEm`, `atualizadoPorId` | Quem cadastrou ou trocou o link por último, para a ficha mostrar "Atualizado por … em …". |

- **Trocar** é sobrescrever. **Remover** só esvazia o campo `url`: a linha não é apagada e a role da aplicação não recebe `DELETE`, como manda o RF-039. A desativação do cliente já esconde tudo pela herança do RLS.
- **RLS própria** (seção 7, decisão 3): administração lê e escreve; cliente lê a da própria empresa ativa; interno lê a dos clientes que já enxerga pela política de `clientes`; externo não lê.
- O histórico de alterações (`historico_itens`) cobre só projeto, tarefa e subtarefa. Para o link basta o "atualizado por" acima.

## 4. Fluxos e acesso

| Fluxo | Comportamento |
|---|---|
| Cadastrar ou trocar (administração) | Na ficha do cliente, bloco **Pasta do Drive**: campo do link, **Salvar** e **Remover**. Abaixo, o aviso fixo: "Compartilhe a pasta no Drive só com os e-mails da diretoria do cliente, nunca com 'qualquer pessoa com o link'. O sistema não controla quem abre a pasta." |
| Ficha (interno com acesso) | "Pasta do cliente ↗" no topo da lista de documentos, só leitura. Sem link cadastrado, o item não aparece. |
| Portal (cliente) | Menu **Documentos ↗** e cartão **Documentos** no Painel, ambos com `target="_blank"` e `rel="noopener noreferrer"`. O seletor de unidade não muda o link. |
| Sem link cadastrado | O menu não mostra "Documentos". O cartão do Painel diz "A pasta de documentos da sua empresa ainda não foi cadastrada. Fale com a Múltiplus." |
| Bloquear o acesso de um usuário cliente | Se houver pasta cadastrada, a confirmação lembra: "Retire também o acesso desta pessoa à pasta no Google Drive." (seção 7, decisão 5). |
| Externo | Não vê o link em nenhuma tela nem por consulta direta. |

## 5. Migração e implantação

- Uma migration cria a tabela, a política e os `GRANT`s. Não há preenchimento automático: os links atuais da tabela `documentos` são documentos avulsos, não a pasta da empresa. A Talita cadastra a pasta de cada cliente na ficha depois do deploy.
- Compatível com a versão anterior do app durante o deploy (só acrescenta).
- O item do menu deixa de ser fixo para o cliente: o layout do painel consulta a pasta do cliente logado e passa o item ao menu. `navegacao.ts` ganha o tipo de item externo.

## 6. Critérios de aceite e verificação

| Cenário | Esperado |
|---|---|
| Administração cadastra um link de pasta válido | Salva normalizado; ficha mostra "Atualizado por … em …"; portal do cliente mostra menu e cartão. |
| Link de arquivo, de outro domínio, `http` ou com texto | Recusado no servidor com mensagem clara; nada é gravado. |
| Cliente da empresa A | Vê a pasta de A; não lê a de B, nem por consulta direta (RLS). |
| Interno atribuído / não atribuído | Lê a pasta só do cliente que já enxerga. |
| Externo com tarefa na empresa | Não lê a pasta (RLS), mesmo enxergando a linha do cliente. |
| Interno, externo ou cliente tentando gravar | Recusado no servidor e no RLS. |
| Cliente desativado | Pasta some para quem não é administração (herança do RLS). |
| Sem pasta | Menu sem "Documentos"; cartão com o texto de ausência. |
| 375 px e desktop | Menu, cartão e bloco da ficha sem rolagem horizontal; o link longo é truncado. |

**Cobertura prevista.** Unitário da validação e normalização do link. Integração de RLS por perfil (permitido e negado), escrita só da administração e herança da desativação. Smoke do cadastro e da leitura no portal. Jornada de navegador: administração cadastra no desktop; cliente abre o menu e o cartão em 375 px.

## 7. Decisões para aprovação

| Decisão | Recomendada | Alternativa |
|---|---|---|
| **1. Onde guardar** | **1a.** Tabela própria `pastas_drive_cliente`, com RLS própria. Evita que o externo leia o link pela linha do cliente. | **1b.** Coluna em `clientes`: mais simples, mas legível pelo externo que enxerga a linha. **1c.** Marcar um registro de `documentos` como pasta principal: mistura dois conceitos e herda a regra de leitura dos documentos. |
| **2. Links aceitos** | **2a.** Só HTTPS em `drive.google.com`, no formato de pasta (`/drive/folders/<id>` e `/drive/u/<n>/folders/<id>`), gravado na forma canônica `https://drive.google.com/drive/folders/<id>`. | **2b.** Qualquer link HTTPS. Aceita Shared Drive de outro serviço, mas abre espaço para link errado ou malicioso no portal. |
| **3. Quem vê** | **3a.** Administração edita. Cliente vê a da própria empresa. Interno vê na ficha dos clientes que já enxerga (o protótipo do interno mostra a pasta). Externo não vê. | **3b.** Só administração e cliente. |
| **4. Unidades** | **4a.** Uma pasta por empresa, a mesma para todas as unidades, como na especificação. | **4b.** Pasta opcional por unidade, com a da empresa como padrão. Pode vir depois sem refazer a 4a. |
| **5. Bloqueio de acesso** | **5a.** Aviso fixo na ficha e lembrete na confirmação de bloqueio do usuário cliente, quando há pasta. | **5b.** Só o aviso fixo na ficha. |

**Atualização de 04/12/2026:** a Talita respondeu "uma por unidade", e a 4b foi feita na [5.2b](fase5-2b-pasta-drive-por-unidade.md).

**Pergunta à Talita (não bloqueia):** os clientes com várias unidades usam uma pasta só ou uma por unidade? A resposta define se a 4b vale a pena depois.

## 8. Implementação de 04/12/2026

- **Banco.** A migration `20261204150000_pasta_drive_cliente` cria `pastas_drive_cliente` com as políticas da decisão 3a, `GRANT` sem `DELETE`, `CHECK` da forma canônica e o gatilho que carimba quem e quando pela sessão e impede trocar o cliente da linha.
- **Regra do link.** `normalizarLinkPastaDrive` aceita `/drive/folders/<id>` e `/drive/u/<n>/folders/<id>` em `https://drive.google.com`, descarta os parâmetros menos a `resourcekey` e dá mensagem própria para link de arquivo.
- **Telas.** Ficha da administração (bloco "Pasta do Drive" e lembrete no acesso bloqueado), ficha do interno, menu "Documentos ↗", cartão no Painel e "O que você acessa" em Meu perfil do cliente. **Desvio do texto da seção 5:** o item do menu não entrou em `navegacao.ts`, que guarda rotas e permissões; o layout passa o link a `NavegacaoPainel`, que monta o item externo. **Decisão 5a:** o bloqueio de acesso não tem diálogo de confirmação; o lembrete aparece fixo no bloco "Portal do cliente" enquanto o acesso estiver bloqueado e houver pasta.
- **Mudança de comportamento.** Antes, o cliente não tinha o cartão "O que você acessa" em Meu perfil; agora tem, sem a lista de atribuições dos colaboradores. A jornada `colaborador.spec.ts` foi atualizada para isso.
- **Testes.** Unitário do link (16 casos), integração do acesso por perfil permitido e negado, cliente desativado e remoção (11 casos), smoke do cadastro à leitura no portal e jornada de navegador (administração no desktop, cliente em 375 px).
