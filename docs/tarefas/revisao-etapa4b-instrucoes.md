# REVISÃO da tarefa etapa4b-instrucoes — Página de Instruções de uso do externo (etapa 4b)

> O revisor **não edita** a branch revisada. Este relatório vai para a pessoa responsável; a correção fica com o autor (Codex).

| Campo | Valor |
|---|---|
| **Tarefa** | `etapa4b-instrucoes` (arquivo `docs/tarefas/etapa4b-instrucoes.md`) |
| **Branch revisada** | `codex/etapa4b-instrucoes`, no commit `34f2b87` (cinco commits sobre `origin/staging` em `493f02f`) |
| **Revisor** | claude (revisão pedida pelo Codex pelo correio do Orca; é o papel de revisor da tarefa) |
| **Data** | 2026-11-30 |
| **Veredito** | **pedir mudanças**: RLS, permissões, CSP e rota estão certos, mas há um problema que **quebra o CI** (achado 1) e dois defeitos de conteúdo que aparecem para o externo (achados 2 e 3) |

## 1. O que foi conferido

- [x] **Escopo.** Só arquivos permitidos: schema e uma migration, `navegacao.ts`, `csp.ts`, `storage.ts` (só acréscimo), `src/lib/instrucoes*.ts`, a página `/instrucoes`, a aba em `/configuracoes`, a rota de modelos, os testes novos e a documentação. O único teste existente alterado é o do menu do externo (`administracao-acesso.unit.test.ts`), que ganhou `/instrucoes` na ordem certa. Nenhuma regra de prazo, `src/ui/**`, `globals.css`, `package*.json` ou configuração de testes. Não editou planejamento nem decisões. Timestamp `20261130160000` é posterior ao da última migration.
- [x] **Migration e RLS.** Configuração (linha única, `CHECK id = 1`): leitura ADMIN e externo; só ADMIN atualiza; sem `INSERT` nem `DELETE`. Modelos: leitura ADMIN (todos) e externo (só ativos); `INSERT` só ADMIN, com `criadoPorId` da própria sessão; a única coluna atualizável é `ativo`, e a política só deixa **desativar** (`USING ativo` e `WITH CHECK NOT ativo`), então ninguém reativa nem edita; sem `DELETE` nem `TRUNCATE`. Conferi num banco descartável (apagado depois): a função `contatos_do_externo()` é executável pela role da aplicação e **não** pelo `PUBLIC`.
- [x] **Limite de 10 modelos ativos com concorrência.** O gatilho atualiza a linha única da configuração antes de contar, o que serializa cadastros concorrentes (em `READ COMMITTED` a contagem seguinte já enxerga o que o outro gravou). Há teste de duas disputando a última vaga.
- [x] **`contatos_do_externo()`.** `SECURITY DEFINER`, devolve vazio a qualquer perfil que não seja `ADMIN_EXTERNO` (a CTE `externo` fica vazia), usa o mesmo critério de "item do externo" de `colaborador_responsavel_pelo_item` (responsável, pessoa envolvida ou atribuição de tarefa; subtarefa só pela atribuição própria) e o coordenador é o interno ativo atribuído ao **projeto**. Expõe só `nome`, `telefone` e `id`/`nome` dos itens. A comparação `responsavelId = pessoaEnvolvidaId` com `NULL` cai em "falso", como deve.
- [x] **CSP.** Só a diretiva `frame-src https://www.youtube-nocookie.com https://drive.google.com` foi acrescentada; as demais ficaram iguais (e há teste que compara). Procurei iframes e objetos no código: o único é o do vídeo, então tirar o `'self'` do `frame-src` (que vinha do `default-src`) não quebra nada.
- [x] **Vídeo.** A URL de incorporação é reconstruída no servidor só a partir do identificador (11 caracteres no YouTube, `/file/d/<id>` no Drive), `https` obrigatório, sem usuário, senha ou porta, só os hosts da lista.
- [x] **Rota de modelos.** ADMIN e externo; interno, cliente e sem sessão recebem o mesmo 404; modelo desativado dá 404; só lê objeto com chave no padrão `modelos/<uuid>.<ext>`; confere tamanho e tipo pelos bytes antes de entregar; só imagem e PDF abrem no navegador; `no-store`, `nosniff` e CSP restritiva.
- [x] **Telas.** Link do WhatsApp só com número válido (`wa.me/55...`), `rel="noopener noreferrer"`; `mailto` com o e-mail codificado; nenhuma chave do bucket chega ao navegador; Server Actions montam os campos um a um e exigem administrador no servidor (`exigirAdmin` e de novo na função de `src/lib`) e no RLS.
- [x] **Texto do protótipo.** Saíram as duas afirmações sobre a diretoria, como combinado, e os trechos que prometiam mensagens (4c) e aviso a cada três dias (Fase 6).
- [x] **Verificações que eu rodei**, com a trava de banco só para mim e sem alterar a branch (o worktree continuou limpo): `npm run test:unit` (430 passam), `instrucoes.integration.test.ts` mais `seguranca-funcoes-definer.integration.test.ts` (8 passam) e as 64 migrations aplicadas do zero em banco descartável. **Não rodei** as jornadas de navegador (precisam de MinIO local; o motivo do achado 1) nem a integração inteira (o Codex relatou 386 de integração e smoke).

## 2. Achados

| # | Severidade | Arquivo:linha | O que está errado | Cenário em que falha | Sugestão |
|---|---|---|---|---|---|
| 1 | **alta** | `tests/browser/instrucoes.spec.ts:89-106` (e, já em `staging`, `tests/browser/foto-exemplo.spec.ts:59-66`, da 4a) | A jornada cadastra um modelo **pela tela**, o que grava no MinIO de verdade. O CI (`.github/workflows/ci.yml`) só sobe o Postgres e roda `npm run test:browser`. O próprio `comprovantes.spec.ts` explica que evita o storage justamente porque "o CI não tem". | **Já acontece:** o CI da `staging` está vermelho desde que a 4a entrou (execução do commit `493f02f`), com `foto-exemplo.spec.ts` falhando por `connect ECONNREFUSED 127.0.0.1:9000`. Esta jornada repete o padrão e deixaria o CI vermelho de novo. | **Decisão do usuário** (pergunta 1): subir um MinIO no CI (recomendo; mexe em `ci.yml`, arquivo reservado, em tarefa própria) ou trocar as jornadas de upload por semeadura direta no banco, deixando o envio real só na integração. Até lá, esta tarefa não deve entrar. |
| 2 | média | `prisma/migrations/20261130160000_instrucoes_externo/migration.sql:78-94` e `src/app/(painel)/instrucoes/page.tsx:178` | A lista "Coordena: ..." junta **todos os itens ativos** do externo, sem olhar o status. Tarefa recorrente gera uma linha nova por ocorrência (`concluir_tarefa` copia o responsável), e cada ocorrência concluída continua ativa. | Uma tarefa mensal, depois de um ano, aparece como "Coordena: Conferir armazenamento, Conferir armazenamento, ... (12 vezes)", além de itens já concluídos ou cancelados. | Na função, considerar só itens em aberto (tarefa fora de `Concluído` e `Cancelado`, subtarefa fora de `CONCLUIDO` e `CANCELADO`) e, na página, agrupar nomes repetidos. Teste de integração com uma série recorrente e itens fechados. Como a migration ainda não foi publicada, pode ser ajustada nela. |
| 3 | média | `src/app/(painel)/instrucoes/page.tsx:154` | O aviso de privacidade diz que guardamos "seu nome, e-mail, telefone e **setor**". O sistema **não tem campo de setor** (conferi o schema). E falta o **último acesso**, que o sistema guarda (`ultimoAcessoEm`) e que `docs/pendencias-antes-producao.md` já manda informar no aviso de privacidade. | O externo lê uma lista de dados que não corresponde ao que o sistema registra, em texto de LGPD. | Trocar por "seus dados de cadastro (nome, e-mail e telefone), os arquivos que você envia, a data e a hora de cada envio e o momento do seu último acesso", e registrar a revisão jurídica do texto como pendência com a Talita (já está em `pendencias-antes-producao.md`). |
| 4 | baixa | `src/lib/instrucoes.ts:74-75` | `contatoGeralNome` e `contatoGeralTelefone` são gravados sem limite de tamanho nem formato (o e-mail e as URLs são validados). Só a administração grava, então o risco é baixo, mas o telefone é exibido na página e usado no WhatsApp. | Um nome de milhares de caracteres quebra o layout da página do externo. | Limitar o nome a 120 caracteres e validar o telefone com o mesmo critério de `linkWhatsApp` (ou avisar quando o botão não será gerado). |
| 5 | baixa | `src/app/(painel)/instrucoes/page.tsx:95` | O `<iframe>` do vídeo não tem o atributo `sandbox`. A CSP já limita o destino, mas o conteúdo incorporado fica com os privilégios padrão. | Hoje nenhum, só reduzir a superfície se o YouTube ou o Drive mudarem. | Acrescentar `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"` e conferir que o player ainda toca. Pode ficar para depois. |

**Severidade:** crítica = vaza dado, fura permissão ou quebra regra de negócio; alta = falha provável em uso normal; média = falha em caso de borda ou teste faltando; baixa = estilo, clareza ou melhoria.

## 3. O que está bom

- O desenho de permissão é o certo e está coberto pelos dois lados do banco: o externo só lê configuração e modelos ativos, não escreve nada, e nenhum perfil consegue reativar, editar ou apagar modelo.
- `contatos_do_externo()` não devolve nada para quem não é externo, e o teste prova isso para administração, interno, cliente e externo sem itens, além de separar os itens de dois externos.
- A rota de modelos confere tamanho e tipo contra o que foi gravado, então um objeto trocado no bucket não é entregue.
- O Codex tratou a regra de "só `frame-src` muda" com um teste que compara o CSP inteiro.
- As decisões da conversa de liberação (retirar as frases não validadas, `politicaPrivacidadeUrl` editável) foram seguidas.

## 4. Falhas preexistentes encontradas

- **O CI da `staging` está vermelho por causa da 4a, e a falha é minha.** Na revisão da 4a eu repeti as jornadas localmente (com MinIO ligado) e dei a falha de tempo por instabilidade de ambiente; não conferi que a jornada nova depende de storage, e o CI não tem. A execução do CI de `493f02f` falha em `foto-exemplo.spec.ts` com `ECONNREFUSED` na porta 9000. Reproduz com `gh run view 46480468058 --log-failed`. Corrijo o relatório da 4a e proponho o conserto na pergunta 1.
- **As jornadas de navegador também oscilam por tempo no CI** (`colaborador.spec.ts:67` falhou na execução de `cfc50a0`, antes da 4a), como já registrado em `docs/pendencias-antes-producao.md`.

## 4.1 Reconferência das correções (2026-11-30, commits `413e3a3` e `712fbc9`; HEAD `712fbc9`)

- **Achados 2, 3 e 4 resolvidos.** A função `contatos_do_externo()` agora só considera tarefa fora de `Concluído` e `Cancelado` e subtarefa fora de `CONCLUIDO` e `CANCELADO`; a página mostra cada nome uma vez (`[...new Set(...)]`); o texto de privacidade passou a dizer "seus dados de cadastro (nome, e-mail e telefone), os arquivos que você envia, a data e a hora de cada envio e o momento do seu último acesso"; o contato geral limita o nome a 120 caracteres e só aceita telefone que gere o link do WhatsApp (mensagem clara). Os testes novos cobrem série recorrente com itens fechados e os limites.
- **Verificações que eu rodei:** 436 unitários passam; as 64 migrations aplicam do zero; e a integração da 4b mais a segurança das funções passa (10 testes) **contra um banco de teste recriado do zero**. Atenção, uma armadilha que quase passou despercebida: na primeira tentativa o teste novo falhou porque o `multiplus_test` ainda tinha a versão **antiga** da função (a migration foi editada no lugar e o `migrate deploy` não a reaplica), a página listou todos os itens, inclusive os fechados. Recriar o banco (`DROP DATABASE multiplus_test`, que o `globalSetup` refaz) resolveu. **Quem já tem o banco de desenvolvimento ou de teste com a migration antiga precisa recriá-lo.** Em produção isso não existe, porque a migration nunca foi publicada.
- **Achado 5** (`sandbox` no iframe) fica como melhoria futura, sem bloquear.
- **Achado 1 (CI) continua aberto** e é o que impede a integração: precisa da tarefa `ci-minio` ([docs/tarefas/ci-minio.md](ci-minio.md), branch `claude/ci-minio`, commit `19e162e`) integrada e do CI verde.

**Veredito final: aprovar a 4b para integração, depois do `ci-minio`.** O código, as permissões, o CSP e os textos estão corretos.

## 5. Perguntas para a pessoa responsável

1. **Como consertar o CI das jornadas que gravam no MinIO (4a e 4b)?** Recomendação: **subir um MinIO no CI** (por exemplo, um passo `docker run` com `minio/minio server`, usuário e senha de teste e as variáveis do storage), numa tarefa própria que reserva `.github/workflows/ci.yml`, e manter as jornadas como estão (cobertura real de ponta a ponta). A alternativa é semear no banco e deixar o upload só na integração com `minio` simulado, o que perde a prova do envio pela tela.
2. **Ordem.** Recomendação: o Codex corrige os achados 2 e 3 na própria migration e na página (ainda não publicadas); em paralelo, uma tarefa de CI resolve o achado 1; e só então integro a 4b (com a 4a já destravada).
