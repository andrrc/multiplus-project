# Análise: permissões do colaborador interno (Fase 3)

- **Data:** 2026-12-01
- **Pedido original:** abrir a Fase 3 do [planejamento](planejamento-diferencas-prototipos.md): aba "Da equipe", Exportar PDF do colaborador, "Novo" com mais opções e comentários no nível da tarefa. O "Concluir" na linha já foi feito em 23/11/2026.
- **Status:** aprovada em 2026-12-01, com todas as recomendações. Implementação em três entregas, nesta ordem: A (comentários), B (aba "Da equipe") e C (PDF).
- **Referências:** `telas-novas/colaborador-interno/00-especificacao-colaborador-interno.md` (seções 3, 5.2, 5.4 e 5.5), respostas da Talita de 23/11/2026 (item 4 do planejamento) e [restricao-externo-e-agenda-interno.md](restricao-externo-e-agenda-interno.md).

## 1. Escopo previsto

| Item | Muda permissão? | Proposta |
|---|---|---|
| **A. Comentários no nível da tarefa** (e do projeto) | Não | Só tela: o banco já permite. |
| **B. Aba "Da equipe"** | Leitura: sim, em um ponto (nome do responsável) | Entra na Fase 3, com uma função nova no banco. |
| **C. Exportar PDF do colaborador** | Sim (a rota é só da administração) | Entra na Fase 3, com consultas próprias do escopo dele. |
| **D. "Novo" com mais opções** | **Sim, e grande** | **Fica fora desta análise** e vira a Fase 3b, depois da resposta da Talita (pergunta 1). |
| "Cobrar" na aba "Da equipe" | Sim (cria aviso de um colaborador para outro) | Fica para a Fase 4, junto do "Cobrar" da administração (pergunta 2). |

## 2. O que existe hoje (levantado no código e nas migrations)

- **Leitura de itens da equipe já é permitida pelo banco.** As políticas `tarefas_select` e `subtarefas_select` liberam ao `ADMIN_INTERNO` todas as tarefas e subtarefas ativas dos projetos em que ele tem atribuição, de qualquer responsável, com o cliente ativo. O detalhe `/minhas-tarefas/[id]` (`buscarTarefaParaColaborador`) usa só essa RLS, sem filtrar por responsável, então ele já abre a tarefa de outra pessoa do projeto.
- **A lista "Minhas tarefas" só traz o que é dele** (`listarTarefasAtribuidas`: atribuído à tarefa, responsável direto ou dono de subtarefa).
- **Quem lê o nome dos outros.** A política `usuarios_select` deixa o interno ler só a própria linha. O nome do responsável que é um usuário (e não uma pessoa envolvida do cliente) não chega a ele por consulta direta. A aba "Da equipe" precisa de uma fonte controlada (seção 4).
- **Conferir comprovante já existe** para o interno do projeto, em `/minhas-tarefas/[id]` (confirma ou devolve com motivo). A aba só precisa levar até lá.
- **"Cobrar" não existe no código.** Só aparece nos documentos, na Fase 4.
- **Escrita do interno hoje:** `tarefas_insert` é só `ADMIN`; `tarefas_update` é `ADMIN` ou a decisão delegada (pedido de prazo e conferência); `subtarefas_insert` permite ao interno criar subtarefa **só na tarefa em que é o responsável e se a administração marcou `colaboradorPodeCriarSubtarefas`**. O botão "Novo" da barra superior é só da administração (`Novo projeto`, `Novo cliente`, `Novo usuário`).
- **Comentários.** A função `comentario_alvo_acessivel` já libera ao interno atribuído ao projeto ler e escrever nos três níveis (projeto, tarefa e subtarefa). A tela mostra ao interno só os de subtarefa (`/minhas-tarefas/[id]`). `/meus-projetos/[id]` não mostra comentários, e `/tarefas/[id]` (que mostra os de tarefa) é da administração.
- **PDF.** A rota `/api/exportacao-pdf/[listagem]` recusa quem não é `ADMIN`, e o gerador (`exportacao-pdf-tarefas.ts`) usa consultas exclusivas da administração (`listarPrazos`, `listarProjetos`, `buscarProjeto`). Nenhuma tela do colaborador tem o botão.
- **A especificação do perfil (seção 3.2)** diz que o interno cria e edita tarefas e subtarefas nos projetos dele, duplica tarefa, troca status intermediários e cancela tarefa com motivo. Isso **diverge do sistema atual** (tabela acima) e é a origem da pergunta 1.

## 3. Permissões propostas

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Ler e escrever comentário da **tarefa** | Sim (já existe) | **Sim, nas tarefas dos projetos atribuídos (proposta)** | Não (fechado na 4c) | Não |
| Ler e escrever comentário do **projeto** | Sim (já existe) | **Sim, nos projetos atribuídos (proposta)** | Não | Não |
| Aba "Da equipe": itens abertos de **todos os responsáveis** dos projetos atribuídos | Não se aplica | **Sim, só leitura (proposta)** | Não | Não |
| Nome do responsável de cada item na aba | Sim | **Só o nome e se é externo ou equipe (proposta)**; nunca e-mail, telefone ou documento | Não | Não |
| "Conferir" um comprovante de externo | Sim | Sim (já existe, pela página do item) | Não | Não |
| "Cobrar" o responsável | Fase 4 | Fase 4 | Não | Não |
| Exportar PDF das **próprias** listas e do projeto atribuído | Sim (já existe) | **Sim, só com o que a tela dele mostra (proposta)** | Não | Não |
| Valor contratado, parcelas, proposta, laudo e portal no PDF ou na aba | Sim | **Nunca** | Não | Não |

Toda checagem fica no servidor (função de `src/lib` ou server action) e na RLS. Esconder o botão nunca é a barreira.

## 4. Dados

- **A (comentários):** sem migration e sem RLS nova. Só incluir o componente nas páginas.
- **B (Da equipe):** uma migration pequena com a função `responsaveis_da_equipe()` (`SECURITY DEFINER`, `STABLE`, `SET search_path = public`, `REVOKE ... FROM PUBLIC`, `GRANT EXECUTE` à role da aplicação). Devolve `id`, `nome` e se é externo, só de usuários **ativos** que são responsáveis por tarefa ativa ou dono de subtarefa ativa em projetos em que quem chama tem atribuição. Quem não é `ADMIN` nem `ADMIN_INTERNO` recebe zero linhas. A alternativa de abrir `usuarios_select` exporia e-mail, telefone e perfil de todos, e **não é recomendada**. As consultas da aba selecionam colunas explícitas: nenhum campo financeiro do projeto entra. (A consulta atual do detalhe lê o nome pela relação com `usuarios`; a implementação confere se o nome chega e, se não chegar, usa a função também ali.)
- **C (PDF):** sem migration. Consultas novas do escopo do colaborador, na mesma RLS, reaproveitando o desenho do PDF existente (colunas e visual) sem as consultas da administração.
- **Sem exclusão definitiva** (RF-039): tudo filtra `ativo`, e o RLS esconde o desativado.

**Adendo da implementação (01/12/2026).** O teste da entrega A achou um defeito anterior à fase: quando o interno lê um comentário escrito por outra pessoa (a administração ou um colega), a consulta que traz o autor pela relação voltava nula, porque `usuarios_select` só mostra a própria linha, e a tela quebrava. Só não aparecia porque a tela dele mostrava apenas os comentários de subtarefa. A correção é a função `nomes_dos_autores_de_comentarios`, que devolve **só o nome** do autor dos comentários que quem chama já pode ler (a mesma regra da leitura). Não abre `usuarios_select` e não usa a role dona. Nenhuma permissão de leitura ou escrita mudou além do que a análise previa. A aba "Da equipe" também ganhou um filtro por responsável (pelo `usuario:<id>` ou `pessoa:<id>`), que a especificação pede.

## 5. Impacto em telas e funções existentes

- `/minhas-tarefas`: duas abas, "Minhas" (como hoje) e "Da equipe", pelo parâmetro `?aba=equipe`, resolvido no servidor. Na aba da equipe, os itens dele aparecem como "Você" e entra o filtro por responsável.
- `/minhas-tarefas/[id]` e `/meus-projetos/[id]`: o cartão de comentários do nível da tarefa e do projeto (o componente `Comentarios` já existe).
- Botão "Exportar PDF" em `/minhas-tarefas`, `/meus-projetos` e `/meus-projetos/[id]`; a rota `/api/exportacao-pdf/[listagem]` passa a aceitar `ADMIN_INTERNO` **só** para as listagens do colaborador, com consultas próprias; as listagens da administração continuam `ADMIN` apenas.
- `src/lib/navegacao.ts`: sem rota nova.
- Testes a ajustar: nenhum existente deve mudar de resultado; `tests/unit/administracao-acesso.unit.test.ts` ganha a matriz da rota de PDF por perfil.
- Docs: `tarefas.md`, `comentarios-mencoes.md`, `interface.md`, `decisoes-desenvolvimento.md`, planejamento.

## 6. Riscos e segurança

| Risco | Mitigação | Teste que cobre |
|---|---|---|
| A aba "Da equipe" mostrar item de projeto que ele não tem | Consulta pela RLS do contexto dele, sem a role dona | Integração: interno A não vê item do projeto de B |
| Nome do responsável vazar e-mail, telefone ou perfil de gente de fora do projeto | Função limitada ao escopo e a três colunas; sem grant público | Integração: a função devolve só o escopo; externo, cliente e sem sessão recebem zero linhas |
| Valor, proposta ou laudo chegarem ao navegador ou ao PDF | `select` explícito; nenhuma consulta da administração no caminho do colaborador | Integração: a resposta e as linhas do PDF não trazem os campos; unitário de `linhasDo...` |
| Interno exportar o PDF de projeto alheio por URL | A consulta passa pela RLS; id fora do escopo dá 404, não 403 que revela existência | Integração e navegador |
| Externo ou cliente chamarem a rota de PDF do colaborador | Checagem de perfil no servidor | Integração: 403 por perfil |
| Interno conferir ou concluir item da equipe pela lista | A aba é só leitura; "Conferir" abre a página do item, que mantém as regras atuais | Navegador: a linha da equipe não tem "Concluir" |
| Comentário de tarefa chegar ao cliente | O cliente já não lê comentário interno (função da 4c); testado no perfil negado | Integração: cliente e externo não leem |

## 7. Casos-limite e estados

- Interno sem projeto atribuído: a aba "Da equipe" mostra o estado vazio, sem erro.
- Projeto ou cliente desativado: o item sai das duas abas (RF-039).
- Responsável é pessoa envolvida do cliente, sem conta: aparece só o nome, sem "Cobrar" (e sem ação de aviso).
- Responsável desativado: a função não o devolve; o item mostra "Sem responsável ativo".
- Item concluído ou cancelado: escondido por padrão, com "Mostrar concluídas e canceladas".
- Item em conferência: segue a regra da etapa 2 (não conta atraso, mostra "Enviado em dd/mm").
- PDF com a aba "Da equipe" ativa: exporta o que a tela mostra, com os mesmos filtros, e o rodapé informa os filtros usados.

## 8. Interface

Aba como controle segmentado no topo da lista, com contagem; a 375 px a tabela vira lista de cartões, como em `/subtarefas`. Cores só pelos tokens de `globals.css`. Botão "Exportar PDF" com o mesmo estilo do da administração. Conferir 375 px e desktop, sem rolagem horizontal.

## 9. Plano de testes

- **Integração (RLS e permissão, perfil permitido e negado):** a aba só traz itens dos projetos atribuídos; a função de nomes respeita o escopo e as três colunas; comentários de tarefa e de projeto para interno atribuído, interno de outro projeto, externo e cliente; PDF por perfil (ADMIN_INTERNO permitido, ADMIN_EXTERNO e CLIENTE negados, projeto alheio indistinto).
- **Unitário:** a matriz de rota de PDF por perfil; as linhas do PDF do colaborador sem valor.
- **Navegador:** o interno alterna as abas a 375 px e no desktop, abre "Conferir" a partir da aba, exporta o PDF; sem rolagem lateral.

## 10. Perguntas em aberto

1. **"Novo" e a escrita do interno (item D).** A especificação diz que o interno cria e edita tarefas e subtarefas nos projetos dele, duplica tarefa e cancela com motivo. Hoje ele só cria subtarefa na tarefa em que é responsável, quando a administração permite. Liberar o que a especificação descreve muda as políticas de inserção e edição, os gatilhos de status e os avisos à administração, e merece análise própria. **Recomendação:** tratar como **Fase 3b**, depois de a Talita confirmar a seção 3.2, e **não mostrar o "Novo" ao interno até lá**. A Fase 3 entrega A, B e C, que não mudam o que ele escreve nas tarefas. — **Resposta:** em 2026-12-01, aprovada a recomendação.
2. **"Cobrar" na aba "Da equipe".** Recomendação: **deixar para a Fase 4**, que define o "Cobrar" uma vez para a administração e para o interno (quem avisa quem, repetição e texto do aviso). A aba entrega leitura e "Conferir". — **Resposta:** em 2026-12-01, aprovada a recomendação.
3. **Nome do responsável.** Recomendação: a função devolve **só o nome e se é externo**, e a tela mostra o nome. Não abrir `usuarios_select`. — **Resposta:** em 2026-12-01, aprovada a recomendação.
4. **Quais PDFs.** Recomendação: **Minhas tarefas** (com a aba e os filtros ativos), **Meus projetos** e **o projeto** (`/meus-projetos/[id]`). A agenda do interno fica de fora por não ter PDF hoje. — **Resposta:** em 2026-12-01, aprovada a recomendação.
5. **Comentários também no nível do projeto.** O planejamento fala só da tarefa, mas a especificação (5.4) mantém os comentários na página do projeto do interno, e o banco já permite. Recomendação: **incluir os dois níveis**, sem custo de regra. — **Resposta:** em 2026-12-01, aprovada a recomendação.
