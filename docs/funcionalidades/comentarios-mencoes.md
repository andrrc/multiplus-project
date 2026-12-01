# Comentários e menções

- **Última revisão:** 2026-10-20.
- **Requisitos:** RF-016, RF-017, RF-047.
- **Módulos relacionados:** Projetos, Tarefas, Subtarefas, Notificações.

## Visão geral

Projetos, tarefas e subtarefas têm uma área de **comentários**. Cada comentário pode ter
um link e uma imagem. Comentários **não podem ser editados nem apagados** (RF-047). Ao
escrever `@` é possível **mencionar** alguém que tenha acesso ao registro, e a pessoa
mencionada recebe aviso pelos canais configurados para o perfil dela.

## Quem pode fazer o quê

| Ação | ADMIN | ADMIN_INTERNO | ADMIN_EXTERNO | CLIENTE |
|---|---|---|---|---|
| Ler e publicar comentários | Em qualquer registro | Nos projetos a que está atribuído, **nos três níveis**: projeto (em `/meus-projetos/[id]`), tarefa e subtarefa (em `/minhas-tarefas/[id]`), desde 2026-12-01 | **Não** (desde 2026-11-30; a conversa dele são as [mensagens do item](tarefas.md)) | Não |
| Editar ou apagar comentário | Não (ninguém) | Não | Não | Não |
| Mencionar | Pessoas com acesso ao registro (administração e internos atribuídos; o externo não é mencionável) | Idem | Não | Não |

---

## Funcionalidades

### M1. Publicar comentário com link e imagem (RF-016, RF-017)

**Como funciona.**
- **Conteúdo:** texto obrigatório, com link e imagem opcionais. O link, quando informado, deve ser uma URL absoluta `http` ou `https`; a regra é validada no servidor.
- **Imagem:** WebP, JPEG ou PNG, até 10 MB. Aparece como prévia, pode ser ampliada e
  pode ser salva.
- **Links:** aparecem destacados.

**Detalhes técnicos.**
- **Componentes:** `src/app/(painel)/projetos/comentarios.tsx` e
  `formulario-comentario.tsx`.
- **Função:** `criarComentario` (`src/lib/comentarios.ts`).
- **Imagem:**
  - o tipo é conferido pelos bytes do arquivo, não pela extensão (`detectarTipoImagem`);
  - o arquivo fica em bucket MinIO **privado** (`src/lib/storage.ts`);
  - a imagem é servida por `GET /api/comentarios/imagem/[id]`, com checagem de acesso.
- **Imutabilidade:** garantida pelo RLS, que não tem policy de `UPDATE` nem de `DELETE`.

### M2. Menções (@)

**Como funciona.**
- **Sugestões:** ao digitar `@`, o sistema sugere as pessoas que podem ver aquele
  registro, e a menção aparece em azul.
- **Avisos:** a pessoa mencionada recebe o aviso pelos canais configurados em “Novo
  comentário” para o perfil dela. Quem mencionou também recebe a confirmação, seguindo os
  canais configurados para o próprio perfil.
- **Demais pessoas com acesso:** recebem o aviso de novo comentário se estiverem ativas e a preferência do perfil permitir. O cliente vinculado pode receber somente um aviso sem o texto do comentário, com link para o próprio portal; CLIENTE não é sugerido como pessoa mencionável. O autor não recebe aviso geral duplicado.

**Detalhes técnicos.**
- **Funções:** `listarUsuariosMencionaveis` e `dispararNotificacoesMencaoComentario`.
- **Validações:** o servidor recusa mencionar quem não tem acesso ao registro, e exige
  que o nome `@Fulano` continue no texto.
- **Preferências:** a menção e a confirmação do autor usam as preferências de
  `NOVO_COMENTARIO`; cada canal (e-mail e App) é aplicado separadamente.

---

### M3. Horário dos comentários

**Como funciona.** A data e a hora dos comentários de projetos, tarefas e subtarefas aparecem em Brasília para todos os usuários com acesso, independentemente do fuso do servidor.

**Detalhes técnicos.** O componente compartilhado `Comentarios` utiliza `formatarDataHoraBrasilia`, em `src/lib/datas.ts`. A gravação UTC e as permissões permanecem iguais. Cobertura da conversão e independência de fuso em `datas.unit.test.ts`.

## Limitações e pendências conhecidas

| # | Situação | Efeito |
|---|---|---|
| L2 | A cobertura automatizada de comentários continua parcial. | Há integração cobrindo os canais das menções e a lista explícita de destinatários em `notificacoes-rf022.integration.test.ts`; imutabilidade, validação de acesso da menção e acesso à imagem ainda não têm cobertura. |

## Histórico de alterações

**2026-12-01 (Fase 3):** o colaborador interno passou a ver e a escrever os comentários do **projeto** e da **tarefa** nas telas dele, não só os da subtarefa (o banco já permitia). A leitura de comentário de outra pessoa quebrava a tela do interno, porque o nome do autor vinha da tabela `usuarios`, que ele só lê na própria linha. A função `nomes_dos_autores_de_comentarios` devolve só o nome do autor dos comentários que quem chama já pode ler (mesma regra da leitura, sem abrir `usuarios_select`); `listarComentarios` usa essa função. O externo segue sem ler nem escrever comentário (etapa 4c).

**2026-11-30:** o colaborador externo deixou de ler e de escrever comentários nos três níveis (projeto, tarefa e subtarefa) e de ser mencionável. Antes, quem tinha uma tarefa atribuída lia todos os comentários do projeto, inclusive os da equipe, o que a especificação do perfil externo proíbe. A função `comentario_alvo_acessivel` e a lista de menções foram ajustadas; a conversa do externo com a equipe é a das mensagens por item (etapa 4c dos comprovantes). A administração, o interno atribuído e o cliente seguem como antes.

| Data | Commit | Alteração |
|---|---|---|
| 2026-10-27 | este commit | Explicar validações, armazenamento privado, menções e efeitos de notificação no código ([guia](../codigo/README.md), [análise](../analises/documentacao-codigo-portugues.md)) |
| 2026-10-01 | `9e20f9c` | Links de comentário limitados a URLs HTTP/HTTPS no servidor ([análise](../analises/validacao-esquema-links.md)) |
| 2026-10-01 | 83f7524 | Avisos de comentário limitados a usuários ativos com acesso ao registro ([análise](../analises/notificacao-comentario-com-acesso.md)) |
| 2026-09-30 | ce3b73f | Menções e confirmação do autor respeitam as preferências de canal ([análise](../analises/controle-total-notificacoes.md)) |
| 2026-09-17 | `df1f2dc`, `c4d87e6` | Bucket privado e upload autenticado de imagens |
| 2026-09-17 | `e974425` | Comentários imutáveis em projeto, tarefa e subtarefa (Sprint 4B) |
| 2026-09-18 | `d57f65d`, `ac9eb34`, `92eaf1f` | Prévia, ampliação e download da imagem |
| 2026-09-18 | `76587cf` | Links destacados |
| 2026-09-28 | `5c69415`, `bf5f696`, `38c36e5` | Menções com `@`, sugestões e e-mail, com destaque em azul |
| 2026-10-20 | este commit | Padronizar horários e referência de dia em Brasília ([análise](../analises/padronizacao-horarios-brasilia.md)) |
