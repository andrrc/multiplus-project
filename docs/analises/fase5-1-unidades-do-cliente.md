# Análise da etapa 5.1 — Unidades do cliente

- **Data** — 03/12/2026.
- **Status** — André aprovou as opções 1a a 5a em 03/12/2026. Publicada em `staging` em 03/12/2026 (`c505c3f`); a exigência no banco saiu em 04/12/2026.
- **Decisão da Talita em 23/11/2026** — Cada unidade corresponde a um CNPJ, e cada projeto pertence a um CNPJ do próprio cliente. A lista de empresas com múltiplas unidades e a distribuição dos projetos existentes ainda precisam ser confirmadas. [Decisões de desenvolvimento](../decisoes-desenvolvimento.md)

## 1. Escopo

A administração cadastra os estabelecimentos na ficha do cliente e escolhe a unidade na criação, edição ou duplicação do projeto. O cliente filtra os projetos no portal e vê o progresso, os totais e a última movimentação da seleção. O seletor inicia em **Todas as unidades**. Os nomes e valores dos protótipos são ilustrativos. [Protótipo do painel](../../telas-novas/cliente/01-painel.html#fUnid) · [Protótipo dos projetos](../../telas-novas/cliente/02-projetos.html#fUnid)

As demais entregas da Fase 5 são Drive (5.2), trilha e atualizações visíveis (5.3), Relatórios e PDF (5.4) e **Ver como cliente** (5.5). A 5.1 entrega o vínculo e o filtro que essas etapas podem reaproveitar. [Planejamento da Fase 5](planejamento-diferencas-prototipos.md#fase-5-portal-do-cliente)

## 2. O que existe no sistema

| Área | O que existe e por que importa |
|---|---|
| Clientes e contas | `Cliente` pode ser PF ou PJ e guarda um documento cadastral. `Usuario.clienteId` delimita a conta do portal. O fluxo de edição já protege CNPJ e CPF contra alteração. |
| Projetos | `Projeto.clienteId` é obrigatório. A criação recebe o cliente, a edição recebe o projeto e a duplicação cria a cópia no mesmo cliente. A numeração local é por cliente. |
| Portal | `/portal` reúne resumo e lista. A lista tem filtro de situação na URL, e o resumo agrega todos os projetos ativos do cliente. `/portal/[id]` verifica o vínculo do projeto também na abertura direta. |
| Dados associados | Tarefas e documentos de projeto seguem o projeto. Documentos gerais, pessoas envolvidas, acesso ao portal e resumos mensais da 6.2 se vinculam ao cliente. O histórico de e-mails da 6.2 tem um registro por empresa e mês. |

[Cadastro de clientes](../funcionalidades/clientes.md) · [Projetos](../funcionalidades/projetos.md) · [Área exclusiva do cliente](../funcionalidades/area-exclusiva-cliente.md) · [Resumo mensal](fase6-avisos-e-preferencias.md#62-resumo-mensal-por-e-mail-03122026) · [Schema](../../prisma/schema.prisma) · [Consultas do portal](../../src/lib/portal-cliente.ts)

## 3. Modelo proposto

```mermaid
erDiagram
    CLIENTE ||--o{ UNIDADE_CLIENTE : possui
    CLIENTE ||--o{ PROJETO : possui
    UNIDADE_CLIENTE o|--o{ PROJETO : classifica
    CLIENTE o|--o{ USUARIO : vincula_acesso
```

- **Unidade** — Novo registro `UnidadeCliente` com id próprio, cliente, nome de exibição, CNPJ completo normalizado e situação ativa ou desativada. O id identifica a unidade nos vínculos e no seletor. O vínculo da unidade com o cadastro de origem é fixo. A administração cadastra nomes que distinguem as unidades da mesma empresa.
- **Unidade principal da PJ** — O CNPJ do cadastro atual origina uma unidade principal. O cadastro geral usa `Cliente.cnpj` como documento cadastral. O banco mantém a correspondência com a unidade principal, inclusive na criação de uma nova PJ. Recomendo criar os dois registros na mesma transação, reservar todos os CNPJs na tabela de unidades e proteger contra divergência ou mais de uma unidade principal. A principal fica vinculada ao documento do cadastro. Unidades adicionais têm CNPJ próprio.
- **Projeto** — O cliente, o id e a numeração local identificam o projeto. A coluna `unidadeId` é opcional na estrutura para suportar PF e o período de regularização do legado. Projetos novos de PJ exigem unidade ativa do mesmo cliente. Projetos PF se vinculam diretamente ao cadastro, que aparece no portal sem seletor de unidade.
- **Integridade** — CNPJ completo único entre unidades, inclusive as desativadas. Chave estrangeira composta de `Projeto (clienteId, unidadeId)` para `UnidadeCliente (clienteId, id)`, com unicidade no par referenciado e índice para listar projetos por cliente e unidade. A FK aceita `unidadeId` vazio nos casos previstos e recusa vínculo com unidade de outro cliente. Validação transacional no servidor e no banco cobre unidade ativa, desativação e reativação. [Restrições do PostgreSQL 16](https://www.postgresql.org/docs/16/ddl-constraints.html#DDL-CONSTRAINTS-FK)

**CNPJ alfanumérico.** O validador atual, em `src/lib/cnpj.ts`, elimina caracteres que não são dígitos. A Receita Federal informou que a primeira inscrição alfanumérica foi atribuída a uma filial em 31/07/2026. Recomendo preparar a validação compartilhada antes de abrir o cadastro de unidades para uso real, com suporte aos dois formatos no armazenamento, na máscara e na validação. O CNPJ deve ser guardado como texto, sem pontuação e com as letras preservadas. Os fluxos que consultam CNPJ por integração precisam de teste de compatibilidade. O cadastro de unidades pode usar preenchimento manual. [Receita Federal](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/julho/receita-federal-gera-o-primeiro-cnpj-em-formato-alfanumerico)

## 4. Fluxos e acesso

| Onde | Comportamento proposto |
|---|---|
| Ficha do cliente | A administração gerencia as unidades da PJ, com nome, CNPJ e situação. A unidade adicional pode ser desativada quando estiver sem projetos ativos. Se houver vínculos ativos, o sistema informa quantos precisam ser resolvidos. |
| Criar ou editar projeto | A administração escolhe entre as unidades ativas daquele cliente. Se houver uma só, ela vem selecionada e visível antes de salvar. A edição permite trocar a unidade dentro do mesmo cliente, com registro da mudança no histórico administrativo. Um projeto legado pode ser editado enquanto o vínculo estiver pendente. |
| Duplicar projeto | A cópia sugere a unidade ativa do original, com opção de escolher outra do mesmo cliente. Se a origem de uma PJ estiver sem unidade, a administração escolhe uma antes de duplicar. A cópia recebe id e numeração próprios. |
| Portal | Selecionar uma unidade filtra no servidor a lista, o progresso, os totais e a última movimentação. O filtro de situação combina com a unidade e se aplica à lista. **Todas as unidades** inclui projetos legados ainda sem vínculo. A unidade aparece no cartão e no detalhe quando conhecida. |
| URL e estados | Usar `?unidade=<id>` em conjunto com `?situacao=`, preservando os filtros ao voltar do detalhe. Um id inexistente, desativado ou de outra empresa recebe a mesma resposta, com acesso explícito à seleção **Todas as unidades**. Uma unidade própria sem projetos exibe estado vazio. O seletor cabe em 375 px e pode ser usado por teclado. |

**Permissões propostas.** A administração lê e gerencia unidades no ambiente administrativo. O perfil Cliente lê as unidades ativas do próprio cadastro ativo, sob RLS, e o portal envia ao navegador apenas o id e o nome necessários ao filtro. A seleção da unidade filtra a consulta. A autorização de cada projeto decorre da conta autenticada, do cliente do projeto, do estado ativo e do RLS, inclusive em links diretos. As telas dos colaboradores usam suas atribuições de projeto ou tarefa. A gestão de unidades é administrativa.

**Limites de dados.** Usar as projeções explícitas de `portal-cliente.ts` e os limites de RF-046 e RN-016. Valores, comentários internos, conteúdo de subtarefas e comprovantes ficam fora do retorno ao cliente. A seleção de unidade se aplica a registros de projeto. Documentos gerais e os e-mails da 6.2 têm escopo de empresa. O histórico de e-mails já enviado guarda a referência original por empresa e mês. [SRS](../SRS_Multiplus_Software_v1.0.md) · [Resumo mensal da 6.2](fase6-avisos-e-preferencias.md#62-resumo-mensal-por-e-mail-03122026)

## 5. Migração e implantação

1. Levantar clientes PF/PJ, CNPJs cadastrados, projetos e possíveis filiais já registradas como clientes separados. A Talita confirma a composição de cada empresa e o projeto de cada unidade. Usar esse mapa aprovado para agrupar, em vez de deduzir pelo nome ou pela raiz do CNPJ.
2. Adicionar a tabela de unidades e a coluna opcional no projeto. Criar a unidade principal para cada PJ com CNPJ válido no cadastro e sinalizar inconsistências para revisão. Preservar projetos e contas nos clientes de origem. O preenchimento de unidades e vínculos deve poder ser retomado sem duplicar estabelecimentos.
3. Associar automaticamente apenas os projetos de clientes **confirmados como unidade única**. Para clientes com várias unidades, aplicar o mapa de projeto para CNPJ aprovado. Projetos sem correspondência ficam sinalizados para a administração e disponíveis no portal em **Todas as unidades**. CNPJs já usados por outro cadastro entram na revisão manual, com os vínculos originais preservados.
4. Validar o preenchimento por quantidade e por amostra. Conferir os ids dos projetos, o total visto pelo cliente em **Todas as unidades**, os casos PF e as pendências. Fazer primeiro em `staging` com backup e conferência. Se a migration rodar antes de o pipeline substituir a versão anterior do app, separar a adição compatível da ativação do bloqueio no banco de projetos novos sem unidade.

**Ordem de trabalho.** Aprovar o modelo e o tratamento do legado. Implementar o contrato de unidade, a integridade e os fluxos administrativos. Ligar o seletor e as leituras do portal. Conferir e importar as associações confirmadas. A análise do Drive e das atualizações pode avançar enquanto o schema e as migrations estiverem reservados para a 5.1. A 5.4 pode preparar formatos e usa o contrato de unidade e as regras de visibilidade aprovadas. [Protocolo de colaboração](../colaboracao-multiagente.md#7-arquivos-compartilhados)

O modelo usa a instância atual de PostgreSQL. O esforço operacional adicional se concentra em validar o mapa da Talita e conferir a importação.

## 6. Critérios de aceite e verificação

| Cenário | Resultado verificável |
|---|---|
| Uma PJ tem duas unidades e projetos nas duas | Em **Todas as unidades**, aparecem os projetos ativos que a conta já via. Ao selecionar uma unidade, só os projetos dela entram na lista, na contagem e no progresso. Alterar a situação preserva a unidade na URL. |
| A administração cria ou duplica projeto de PJ, ou altera sua unidade | O fluxo exige unidade ativa do cliente certo. O banco recusa vínculo com unidade de outro cliente mesmo em escrita direta. |
| Cliente A tenta acessar uma unidade ou projeto de B | Portal, consulta direta com RLS e contagens limitam a resposta ao escopo autorizado. A resposta para uma unidade de B é igual à de um id inexistente. |
| Cliente PF ou projeto antigo sem correspondência | O acesso aos projetos atuais continua disponível. Um projeto PJ sem unidade aparece em **Todas as unidades** e fica identificado para regularização administrativa. |
| Unidade adicional tem projeto ativo | A desativação é recusada. Depois de resolver os vínculos ativos, a unidade pode ser desativada e sai dos seletores. Projetos desativados preservam seu vínculo histórico. Para reativar um projeto vinculado a ela, a administração reativa a unidade primeiro. |
| Submissões concorrentes usam o mesmo CNPJ | Uma única unidade é gravada. A outra submissão recebe uma mensagem clara. CNPJs válidos numéricos e alfanuméricos mantêm sua identidade da entrada à exibição. |
| Fluxo do portal em 375 px e no desktop | Seletor, filtros e progresso cabem na tela e funcionam por teclado. Um link direto ao projeto autorizado abre seus dados e mostra a unidade correta. |

**Cobertura prevista.** Unitários para CNPJ, seleção e composição de filtros. Integração com RLS em empresa própria e alheia, perfis de colaboração, vínculo inválido, desativação, concorrência e migração dos cenários PF, PJ e legado. Smoke de cadastro de unidade, projeto e consulta no portal. Jornada de navegador na interface administrativa e no portal em 375 px e desktop. Incluir regressões da duplicação, acesso do externo pela empresa e resumo mensal.

## 7. Decisões para aprovação

| Decisão | Recomendação | Alternativa |
|---|---|---|
| **1. Modelo** | **1a.** Manter o cadastro do cliente como empresa e criar unidades por CNPJ. Usar o CNPJ atual como unidade principal de PJ e preservar o fluxo próprio de PF. | **1b.** Tornar a unidade a única fonte do CNPJ desde a primeira entrega, com migração simultânea dos fluxos atuais de cadastro, busca e integração. |
| **2. Projetos existentes** | **2a.** Preencher os vínculos confirmados e dar visibilidade administrativa aos pendentes. Preservar o acesso pelo painel agregado. | **2b.** Ativar o seletor após mapear toda a base. A publicação passa a depender do mapa completo. |
| **3. Visibilidade** | **3a.** Manter o acesso por empresa. O seletor permite navegar entre as unidades da empresa já autorizada. | **3b.** Criar contas com acesso limitado a unidades específicas, com regras próprias para acessos, documentos, relatórios e avisos. A decisão exige validação adicional da Talita. |
| **4. Ciclo da unidade** | **4a.** Permitir reatribuição dentro do mesmo cliente, com registro administrativo, e liberar a desativação após resolver os vínculos ativos. Reservar o CNPJ desativado para eventual reativação. | **4b.** Fixar a unidade do projeto após a criação e tratar mudanças como correções assistidas. |
| **5. Formato de CNPJ** | **5a.** Tratar a compatibilidade alfanumérica como primeira entrega técnica da 5.1 antes de abrir o cadastro de unidades para uso real. | **5b.** Publicar as unidades com CNPJ numérico para um piloto delimitado e preparar a compatibilidade em uma entrega anterior à abertura geral. |

**Informação pendente com a Talita.** Para cada cliente com mais de uma unidade, levantar a unidade principal, os nomes e CNPJs das unidades, a unidade de cada projeto existente e os casos em que uma filial já tem cadastro próprio. A resposta orienta o preenchimento da base real. O desenvolvimento e os testes usam cadastros fictícios.

## 8. Implementação de 03/12/2026

- A migration `20261204100000_unidades_do_cliente` cria a unidade principal para PJs com CNPJ válido e sem colisão. PJs novas ganham a principal na mesma transação do cadastro. As origens dos cadastros, os CNPJs reservados e os vínculos históricos são protegidos no banco.
- A administração gerencia unidades na ficha da PJ. Criação e duplicação de projeto exigem uma unidade ativa. A edição permite vincular um projeto pendente ou trocar a unidade, com o nome anterior e o novo no histórico. Na criação, a única unidade disponível já vem selecionada.
- `/portal?unidade=<id>` recorta os indicadores e a lista da empresa. O filtro de situação compõe a URL e se aplica à lista. O detalhe informa a unidade, quando vinculada. O CNPJ é validado com a regra de dígitos verificadores publicada pela Receita. O cadastro pode ser preenchido manualmente quando o serviço de consulta não reconhecer um CNPJ alfanumérico. [Manual da Receita Federal](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj)
- A FK composta e os gatilhos recusam unidade alheia ou inativa, remoção do vínculo e desativação com projetos ativos. A primeira migration mantém a inserção legada sem unidade compatível com a imagem anterior, porque o deploy migra antes de trocar o app. Ativar a exigência de preenchimento também para inserção SQL de PJ em uma migration posterior à primeira publicação.
- **04/12/2026, exigência no banco.** A migration `20261204120000_exigir_unidade_projeto_pj` faz o gatilho recusar projeto sem unidade quando o cliente tem unidade ativa, na inserção (inclusive SQL direto, com a role dona) e na troca de cliente. PF e PJ sem nenhuma unidade (CNPJ antigo inválido ou repetido) seguem sem vínculo, porque não há unidade a escolher; a tela já recusa projeto novo para essa PJ. O projeto legado sem vínculo continua editável até a regularização. A verificação usa `cliente_tem_unidade_ativa` (SECURITY DEFINER), para não depender do RLS de leitura de unidades. Como o gatilho roda antes do RLS, perfis sem permissão recebem a mensagem da unidade, e não a da política, quando o cliente tem unidade.
- O vínculo dos projetos existentes permanece pendente do mapa da Talita. A ficha indica os projetos que precisam ser regularizados e sinaliza CNPJ de origem sem unidade principal. O painel agregado inclui esses projetos.
