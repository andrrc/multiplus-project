# TAREFA etapa4c-mensagens — Mensagens com a Múltiplus (etapa 4c)

> Campo sem resposta fica como **pendente de validação**, nunca como suposição. Escopo aprovado pelo usuário em 2026-11-24: a
> [análise da etapa 4](../analises/comprovantes-etapa4-instrucoes-foto-mensagens.md) foi aprovada com todas as recomendações. **A análise é a
> especificação**: em caso de dúvida, vale a análise; se ela não responde, pare e pergunte. Esta tarefa é a parte **4c**. **Só começa depois de
> `etapa4b-instrucoes` integrada** (as três reservam o schema e as migrations).

| Campo | Valor |
|---|---|
| **ID** | `etapa4c-mensagens` |
| **Agente responsável** | claude |
| **Branch** | `claude/etapa4c-mensagens` (criada a partir de `origin/staging`, depois da integração da 4b) |
| **Worktree** | `~/multiplus-worktrees/claude-etapa4c-mensagens` |
| **Estado** | em revisão (implementada; falta a revisão cruzada) |
| **Quem aprovou o escopo** | o usuário, em 2026-11-24 (análise aprovada com as recomendações) |
| **Revisor** | codex |
| **Criada em** | 2026-11-24 |

## 1. Objetivo

O colaborador externo conversa com a Múltiplus dentro do item dele, numa conversa **só dele**, separada dos comentários internos da equipe. A
equipe responde, e os dois lados recebem aviso por e-mail e no sistema. O externo deixa de ler os comentários internos.

## 2. Contexto da funcionalidade

- **Especificação:** [a análise](../analises/comprovantes-etapa4-instrucoes-foto-mensagens.md), parte **4c**, e as respostas 1, 2, 7 e 8 da seção 10. Protótipo: bloco "Mensagens com a Múltiplus" de `telas-novas/sistema-gestao-multiplus-colaborador-externo/01-minhas-tarefas.html` e a seção 3.1 da especificação. Os dados dos protótipos são ilustrativos.
- **Módulos:** [../funcionalidades/comentarios-mencoes.md](../funcionalidades/comentarios-mencoes.md) e `notificacoes.md`.
- **Esta tarefa muda dado, permissão e RLS?** **Sim**, e a análise aprovada cobre os três: tabela nova com RLS própria e **mudança na leitura de comentários pelo externo**.

**Decisões que valem aqui (resumo da análise):**

1. Tabela `mensagens_item`: `id`, `tarefaId` ou `subtarefaId` (exatamente um), `externoId` (de quem é a conversa), `autorId`, `autorNome`, `texto` (1 a 2000, texto simples), `criadoEm` (do banco). **Imutável** e escrita **só** pela função `enviar_mensagem_item(tipo, id, externoId, texto)`; a role da aplicação só tem `SELECT`. Sem anexo.
2. Leitura (RLS): ADMIN tudo; interno atribuído ao projeto as do projeto; externo as com `externoId` dele **e** enquanto for o responsável do item (`colaborador_responsavel_pelo_item`).
3. Escrita: o externo só no item dele, aberto, enquanto responsável; a equipe (administração e interno atribuído) responde ao externo responsável atual, inclusive em item fechado; o externo **não** escreve em item fechado.
4. Evento novo `MENSAGEM_ITEM` (enum + linhas em `preferencias_notificacao` para os quatro perfis, como na etapa 3): vai ao externo quando a equipe escreve, e à administração e aos internos atribuídos quando o externo escreve. O aviso leva o link e **não** o texto da mensagem. Chave de idempotência por mensagem e por destinatário.
5. **Fechar os comentários ao externo:** `comentarios_select` e `comentario_alvo_acessivel` deixam de abrir `ADMIN_EXTERNO`; a regra dos outros perfis fica igual. Some o bloco de comentários da tela do externo.
6. O cartão de pedido de prazo da etapa 3 **continua separado**; não repita o pedido na conversa.

## 3. Escopo

**Arquivos e módulos permitidos:**

- `prisma/schema.prisma` e migrations novas em `prisma/migrations/` (**reservados**). O timestamp precisa ser posterior ao da última de `origin/staging`. **Ao redefinir `comentario_alvo_acessivel`, parta do corpo mais recente:** `grep -l "FUNCTION comentario_alvo_acessivel" prisma/migrations/*/migration.sql` (hoje `20261008120000_restringir_execucao_funcoes_definer` e `20261002100000_area_exclusiva_cliente_sprint6` a citam); preserve as regras dos outros perfis e os `GRANT`.
- Arquivos novos em `src/lib/` (`mensagens-item.ts` para o acesso a dados e `mensagens-item-regras.ts` para as regras puras).
- Server Actions novas junto das telas, com os dados montados campo a campo.
- Telas: `src/app/(painel)/minhas-tarefas/[id]/page.tsx` (bloco de mensagens do externo, e o do interno quando houver), `src/app/(painel)/tarefas/[id]/page.tsx` (conversa na administração) e os componentes novos dentro das pastas das rotas.
- Notificações: `src/lib/notificacoes.ts`, `src/lib/email-templates.ts`, `src/lib/notificacoes-toasts.ts` e `src/app/(painel)/notificacoes/lista-avisos.tsx`, só para registrar o evento novo.
- Testes: `tests/unit/mensagens-item*.test.ts`, `tests/integration/mensagens-item.integration.test.ts`, uma jornada nova em `tests/browser/` e os ajustes estritamente necessários nos testes de comentários (`comentarios-mencoes`) e de notificações.
- Documentação: `docs/funcionalidades/comentarios-mencoes.md`, `notificacoes.md`, `tarefas.md` e `interface.md`.

**Arquivos e módulos proibidos:**

- As regras de prazo: `src/lib/prazo-em-conferencia.ts`, `src/lib/situacao-prazo.ts`, `src/lib/semaforo.ts`, `src/lib/agenda-itens.ts` e `src/lib/regras-projetos-tarefas.ts`.
- `src/ui/**`, `src/lib/navegacao.ts`, `src/app/globals.css`, `package.json`, `package-lock.json`, `src/lib/csp.ts`, `src/lib/prisma-app.ts` e `src/server/auth/**`.
- Configuração de testes, CI, `ops/`, Docker.
- As partes 4a (foto de exemplo) e 4b (Instruções).
- `docs/analises/planejamento-diferencas-prototipos.md` e `docs/decisoes-desenvolvimento.md` (as notas vão na seção 8).
- Os arquivos de qualquer outra tarefa.

**Arquivos compartilhados reservados por esta tarefa:**

- `prisma/schema.prisma`
- `prisma/migrations/**`

## 4. Dependências

- Tarefas que precisam estar integradas antes: `etapa4a-foto-exemplo` e `etapa4b-instrucoes` (só para liberar a reserva do schema e das migrations; não há dependência de código).
- Tarefas que dependem desta: nenhuma.

## 5. Contratos e interfaces relevantes

- **Padrão a seguir (etapa 3):** `pedidos_prazo`, `solicitar_pedido_prazo`, `estado_pedido_prazo` e a RLS por `colaborador_responsavel_pelo_item` e `interno_atribuido_ao_item_do_comprovante`; funções `SECURITY DEFINER` com `SET search_path = public`, `REVOKE ALL ... FROM PUBLIC` e `GRANT EXECUTE` à role `multiplus_app`; avisos disparados **depois** da transação (`after`), com chave de idempotência por destinatário em `RegistroEnvioPrazo` (veja `notificacoes.ts`).
- **Comentários:** `listarComentarios`, `Comentarios` (`src/app/(painel)/projetos/comentarios.tsx`) e as menções não podem mudar de comportamento para ADMIN, interno e cliente.
- **Dado sensível:** o corpo da mensagem não vai no e-mail nem no aviso.
- **Acesso:** `comContextoDeUsuario`; nunca o cliente "dono" (`src/lib/prisma.ts`) para o que já tem sessão.

## 6. Critérios de aceite

- [ ] O externo escreve e lê a conversa dele no item dele; a equipe responde; o externo de **outro** item, o interno de outro projeto e o cliente não leem nada.
- [ ] O externo **não** lê mais os comentários da equipe, no banco e na tela; ADMIN, interno e cliente leem como antes.
- [ ] Troca de responsável: o novo responsável não vê a conversa do anterior; o anterior perde o acesso; a equipe vê tudo.
- [ ] Item fechado: o externo lê e não escreve; a equipe escreve.
- [ ] Mensagem imutável (sem edição nem exclusão); texto vazio ou acima de 2000 caracteres é recusado.
- [ ] Aviso por e-mail e no sistema para os dois lados, respeitando as preferências por perfil, sem o corpo da mensagem e sem duplicar.
- [ ] Funciona em 375 px e no desktop, sem rolagem horizontal, só com tokens de `globals.css`.

## 7. Testes obrigatórios

- **Unitário em `tests/unit/`:** regras do texto (vazio, 2000, espaços) e o rótulo do evento.
- **Integração em `tests/integration/mensagens-item.integration.test.ts` (perfil permitido e negado, pela role RLS-restrita):** escrita e leitura por perfil; externo alheio; interno de outro projeto; cliente; item fechado; troca de responsável; imutabilidade; `comentarios` fechado ao externo sem mudar o acesso dos outros perfis; os dois sentidos do aviso, as preferências por perfil e a idempotência.
- **Jornada em `tests/browser/` (arquivo novo):** o externo escreve, a administração responde, o externo vê a resposta; a 375 px e no desktop, sem rolagem lateral. Teste que apaga usuário precisa apagar `mensagens_item` antes, se a chave estrangeira pedir.
- **Regressão:** `comentarios-mencoes` e as suítes de notificações continuam verdes, ajustadas só no que a decisão 5 muda.
- **Verificação final:** `bash scripts/agentes/verificar.sh --completo` (Git Bash) sem falhas novas.
- **Ordem sugerida, um commit por etapa:** (1) migration, funções, RLS e testes; (2) regras e acesso a dados; (3) Server Actions e telas; (4) avisos; (5) jornada e documentação.

## 8. Notas para o planejamento e as decisões

Para quem integra, após a entrega, registrar a conclusão da etapa 4 no planejamento da Fase 2 e consolidar as decisões tomadas aqui.

## 9. Resumo da implementação (preenchido ao terminar)

- Commits e arquivos alterados (resumo): três commits locais em `claude/etapa4c-mensagens` (1: migration, funções, RLS, fechamento dos comentários e testes de integração; 2: regras e acesso a dados, e retirada do externo das menções; 3: telas, ação de envio e avisos), mais o da jornada e da documentação. Arquivos: `prisma/migrations/20261201120000_mensagens_item`, `schema.prisma`, `src/lib/mensagens-item*.ts`, `src/lib/comentarios.ts` (só a lista de menções), os registros do evento nos avisos, `src/app/(painel)/minhas-tarefas/[id]/mensagens/**`, as duas telas de detalhe e os testes.
- Decisões tomadas durante o trabalho: (1) a migration fecha `comentario_alvo_acessivel` ao externo nos **três** níveis, não só no da tarefa: hoje quem tinha uma tarefa atribuída lia também os comentários do projeto; (2) o externo sai da lista de menções, porque não leria o comentário e o aviso levaria a uma tela sem acesso; (3) `externo_responsavel_pelo_item(tipo, id, usuario)` repete, para um usuário informado, o critério de `colaborador_responsavel_pelo_item`, para a equipe saber a quem a conversa pertence; (4) `externoId` fica `RESTRICT` (usuário nunca é apagado); (5) a administração e o interno atribuído escrevem ao externo responsável mesmo com o item fechado; (6) na jornada, a resposta da administração é conferida no banco e ao recarregar, porque a atualização automática da tela de tarefa passa dos 5 s no servidor de desenvolvimento (a mensagem é gravada, e a lista aparece sozinha poucos segundos depois). Os trechos das Instruções (4b) que mandam falar com o coordenador **não** foram mexidos, por estarem fora do escopo; ficam para uma revisão depois desta entrega.
- Verificações executadas e resultado (comando e saída resumida): `bash scripts/agentes/verificar.sh --completo` no Git Bash: typecheck e lint passam; 441 unitários; 13 jornadas de navegador (a repetição automática contornou a recusa conhecida do servidor do Next). A primeira rodada falhou em 1 de 405 testes de integração (`notificacoes-rf022`, o aviso geral de comentário): o teste exigia o externo atribuído à tarefa entre os mencionáveis, e a 4c o retira de propósito. O teste foi ajustado ao novo desenho (o externo não é mencionável e não recebe esse aviso; o cliente segue como antes) e a integração inteira passou depois: 49 arquivos, 405 testes. Também conferi: a jornada `mensagens-item.spec.ts` passa a 375 px e no desktop, sem rolagem horizontal.
- **Revisão cruzada (Codex, HEAD `0f79f68`): pedir mudanças, com seis achados.** Corrigidos no mesmo ramo: (1, alta) a política da conversa própria passou a exigir `ADMIN_EXTERNO`, então quem virou interno e manteve o vínculo direto não lê o histórico (teste pela role restrita); (2) `enviar_mensagem_item` lê o estado do item com a trava de tarefa e subtarefa da etapa 3 (`item_do_pedido_prazo(..., true)`), e o fechamento e a troca de responsável concorrentes esperam o envio; (4) o nome do dono da conversa fica na própria mensagem (`externoNome`), e a tela não consulta mais usuários pela role dona; (5) item inexistente e item sem acesso dão o mesmo erro ("Sem permissão para enviar mensagem neste item."); (6) títulos e nomes longos quebram dentro do cartão. **O achado 3 (item desativado) aguarda a decisão do usuário**: hoje a tela do colaborador esconde itens desativados e o interno atribuído exige tarefa e cliente ativos, só a administração alcança um item desativado; é o padrão do produto (RF-039), e a análise da etapa 4 dizia que o externo leria a conversa de um item desativado. Verificação depois das correções: 441 unitários, integração e smoke 407 (banco de teste recriado), 13 jornadas (banco das jornadas recriado). **Atenção:** a migration ainda não foi publicada e foi editada no lugar, então quem já a aplicou localmente precisa recriar `multiplus_test` e `multiplus_test_e2e` (`DROP DATABASE`; o `globalSetup` refaz); sem isso, as telas que carregam mensagens quebram por falta da coluna `externoNome`.
- **Reconferência do Codex (HEAD `54a4307`):** confirmou os achados 1, 4 e 6; apontou dois resíduos, tratados no commit seguinte. (a) A função travava o item antes de autorizar o chamador, e o texto era conferido antes do acesso: a ordem agora é **acesso (sem travar) → texto → trava do item → revalidação do vínculo e das regras de estado → inserção**; quem não tem acesso recebe sempre o mesmo erro, antes de qualquer outra resposta, e não segura a trava de item alheio. A administração, que tem acesso a todos os itens, recebe o erro do texto antes da checagem de existência (sem vazamento). Teste novo cobre texto vazio, em branco e acima de 2.000 caracteres por perfil. (b) A remoção de atribuição manual (`removerAtribuicao`, `src/lib/usuarios.ts`) **não foi alterada**, de propósito: a revalidação depois da trava lê o vínculo com instantâneo novo (READ COMMITTED), então enxerga qualquer remoção já gravada; uma remoção que grave depois do envio apenas ordena a mensagem antes dela, o que é válido (a pessoa era responsável naquele instante), e a política de leitura volta a exigir o vínculo atual, então a mensagem some para o externo de imediato. Travar a tarefa na remoção seria mudança em outra regra, fora do escopo e sem ganho de segurança. Verificação: 441 unitários, integração e smoke 408, 13 jornadas.
- **Terceira rodada (Codex, `7528515`):** achados 2 e 5 e a autorização antes da trava confirmados. **Ressalva aceita (a confirmar com o usuário):** um envio em andamento pode concluir se a remoção manual de atribuição confirmar entre a última leitura autorizada e o commit da mensagem (as transações não compartilham trava); para a resposta da equipe, o destinatário ainda pode receber o aviso. Efeito prático: uma mensagem enviada no mesmo instante da remoção, que some da leitura do externo logo depois. Sem vazamento de leitura. Fechar essa janela exigiria travar a tarefa em `removerAtribuicao`, mudança de outra regra.
- Falhas preexistentes encontradas (com o comando que as reproduz em `origin/staging`): a recusa conhecida do servidor do Next na primeira subida das jornadas (o script repete uma vez).
- Pendências e riscos: o texto "Esta tarefa não é minha" e "Enviei a foto errada" das Instruções ainda remetem ao coordenador pelo contato, e a régua de avisos fica na Fase 6.
- Pergunta em aberto para a pessoa responsável: nenhuma.
