-- Fase 3b-2: o colaborador interno edita tarefa e subtarefa (nome, descrição, prazo e responsável) e troca o status da
-- tarefa entre os sete intermediários, nos projetos atribuídos a ele. Análise: docs/analises/fase3b-escrita-do-colaborador-interno.md.
--
-- Diferente do que a análise previa (política de UPDATE e gatilho por coluna), nenhuma política de UPDATE é aberta ao
-- interno: a escrita acontece só dentro das três funções abaixo, que conferem tudo e gravam o histórico. Os gatilhos
-- RN-007 e RN-004 ganham uma passagem exclusiva para essas funções (a sessão marca o item e quem escreve é a dona das tabelas),
-- então uma atualização direta do interno continua barrada.

BEGIN;

-- Histórico: a hora do evento é a do relógio (não a do início da transação) e o id começa por ela, para que vários eventos
-- gravados juntos fiquem na ordem em que aconteceram, inclusive no desempate por id. Corpo da migration 20261202120000.
CREATE OR REPLACE FUNCTION inserir_historico_item(p_tipo TEXT, p_id TEXT, p_evento TEXT, p_antes TEXT, p_depois TEXT, p_motivo TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  autor_nome TEXT;
  instante TIMESTAMP(3) := clock_timestamp();
BEGIN
  SELECT "nome" INTO autor_nome FROM "usuarios" WHERE "id" = app_current_usuario_id();
  IF autor_nome IS NULL THEN RAISE EXCEPTION 'Sem permissão para registrar o histórico.'; END IF;
  INSERT INTO "historico_itens" ("id", "tarefaId", "subtarefaId", "evento", "autorId", "autorNome", "antes", "depois", "motivo", "criadoEm")
  VALUES (
    to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS') || '-' || gen_random_uuid()::text,
    CASE WHEN p_tipo = 'TAREFA' THEN p_id END,
    CASE WHEN p_tipo = 'SUBTAREFA' THEN p_id END,
    p_evento, app_current_usuario_id(), autor_nome,
    left(p_antes, 500), left(p_depois, 500), left(p_motivo, 1000), instante
  );
END;
$$;

-- Nome de quem responde pelo item, para o histórico (uso interno, sem GRANT).
CREATE FUNCTION nome_do_responsavel(p_usuario_id TEXT, p_pessoa_id TEXT) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT "nome" FROM "usuarios" WHERE "id" = p_usuario_id),
    (SELECT "nome" FROM "pessoas_envolvidas" WHERE "id" = p_pessoa_id),
    'sem responsável'
  )
$$;
REVOKE ALL ON FUNCTION nome_do_responsavel(TEXT, TEXT) FROM PUBLIC;

-- Gatilhos RN-007 (tarefa) e RN-004 (subtarefa): corpo da migration 20261124130000_pedidos_prazo, mais a passagem da edição do interno.
CREATE OR REPLACE FUNCTION tarefas_enforce_rn007() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_current_perfil() IS NULL OR app_current_perfil() = 'ADMIN' THEN RETURN NEW; END IF;
  IF app_current_perfil() = 'ADMIN_INTERNO'
    AND current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = TG_RELID))
    AND current_setting('app.pedido_prazo_item', true) = 'TAREFA:' || OLD."id"
  THEN
    IF (to_jsonb(NEW) - 'prazo') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'prazo') THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'A decisão do pedido só permite alterar o prazo.';
  END IF;
  -- Edição do interno: só dentro de editar_tarefa_pelo_interno / alterar_status_da_tarefa_pelo_interno, que rodam como a dona.
  IF app_current_perfil() = 'ADMIN_INTERNO'
    AND current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = TG_RELID))
    AND current_setting('app.edicao_interno', true) = 'TAREFA:' || OLD."id"
  THEN RETURN NEW; END IF;
  IF decisao_delegada_tarefa(OLD."id") THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'RN-007: colaboradores precisam solicitar conclusão; somente o Administrador confirma o status';
END;
$$;

CREATE OR REPLACE FUNCTION subtarefas_enforce_rn004() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_current_perfil() IS NULL OR app_current_perfil() = 'ADMIN' THEN RETURN NEW; END IF;
  IF app_current_perfil() = 'ADMIN_INTERNO'
    AND current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = TG_RELID))
    AND current_setting('app.pedido_prazo_item', true) = 'SUBTAREFA:' || OLD."id"
  THEN
    IF (to_jsonb(NEW) - 'prazo') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'prazo') THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'A decisão do pedido só permite alterar o prazo.';
  END IF;
  IF app_current_perfil() = 'ADMIN_INTERNO'
    AND current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = TG_RELID))
    AND current_setting('app.edicao_interno', true) = 'SUBTAREFA:' || OLD."id"
  THEN RETURN NEW; END IF;
  IF decisao_delegada_subtarefa(OLD."id") THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'RN-004: colaboradores precisam solicitar conclusão; somente o Administrador confirma o status';
END;
$$;

-- Edita nome, descrição, prazo e responsável de uma tarefa aberta. Devolve as contas que passaram a responder pela tarefa
-- (vazio se o responsável não mudou), para a aplicação avisar. O responsável antigo perde o acesso TAREFA, como na edição
-- da administração; quem tem subtarefa na tarefa continua vendo-a por ela.
CREATE FUNCTION editar_tarefa_pelo_interno(
  p_tarefa_id TEXT, p_nome TEXT, p_descricao TEXT, p_prazo TIMESTAMP(3), p_responsavel_usuario_id TEXT, p_responsavel_pessoa_id TEXT
) RETURNS TABLE (usuario_id TEXT) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  atual "tarefas"%ROWTYPE;
  nome_novo TEXT := btrim(COALESCE(p_nome, ''));
  descricao_nova TEXT := NULLIF(btrim(COALESCE(p_descricao, '')), '');
  mudou_responsavel BOOLEAN;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO' OR NOT interno_atribuido_ao_item_do_comprovante(p_tarefa_id, NULL) THEN
    RAISE EXCEPTION 'Sem permissão para editar esta tarefa.';
  END IF;
  SELECT * INTO atual FROM "tarefas" WHERE "id" = p_tarefa_id AND "ativo" FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para editar esta tarefa.'; END IF;
  IF atual."status"::text IN ('Concluído', 'Cancelado') THEN RAISE EXCEPTION 'Tarefa concluída ou cancelada não pode ser editada.'; END IF;
  IF char_length(nome_novo) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Informe o nome da tarefa, com até 200 caracteres.'; END IF;
  IF p_prazo IS NULL THEN RAISE EXCEPTION 'Informe um prazo válido.'; END IF;
  mudou_responsavel := p_responsavel_usuario_id IS DISTINCT FROM atual."responsavelUsuarioId"
    OR p_responsavel_pessoa_id IS DISTINCT FROM atual."responsavelId";
  -- Quem já era o responsável pode ser mantido (a administração pode ter escolhido alguém de fora da lista do interno).
  IF mudou_responsavel AND NOT responsavel_valido_no_projeto(atual."projetoId", p_responsavel_usuario_id, p_responsavel_pessoa_id) THEN
    RAISE EXCEPTION 'O responsável precisa ser alguém deste projeto.';
  END IF;
  IF p_prazo IS DISTINCT FROM atual."prazo" THEN
    IF atual."periodicidade" IS NOT NULL OR atual."serieId" IS NOT NULL THEN
      RAISE EXCEPTION 'O prazo de tarefa recorrente só pode ser alterado pela administração.';
    END IF;
    IF EXISTS (SELECT 1 FROM "solicitacoes_conclusao" s WHERE s."tarefaId" = p_tarefa_id AND s."status" = 'PENDENTE') THEN
      RAISE EXCEPTION 'Há um pedido de conclusão aguardando decisão: decida antes de alterar o prazo.';
    END IF;
  END IF;

  PERFORM set_config('app.edicao_interno', 'TAREFA:' || p_tarefa_id, true);
  UPDATE "tarefas" SET "nome" = nome_novo, "descricao" = descricao_nova, "prazo" = p_prazo,
    "responsavelUsuarioId" = p_responsavel_usuario_id, "responsavelId" = p_responsavel_pessoa_id, "atualizadoEm" = CURRENT_TIMESTAMP
  WHERE "id" = p_tarefa_id;
  PERFORM set_config('app.edicao_interno', '', true);

  IF nome_novo IS DISTINCT FROM atual."nome" THEN
    PERFORM inserir_historico_item('TAREFA', p_tarefa_id, 'EDITADO', 'Nome: ' || atual."nome", 'Nome: ' || nome_novo, NULL);
  END IF;
  IF descricao_nova IS DISTINCT FROM atual."descricao" THEN
    PERFORM inserir_historico_item('TAREFA', p_tarefa_id, 'EDITADO',
      'Descrição: ' || COALESCE(left(atual."descricao", 200), 'vazia'), 'Descrição: ' || COALESCE(left(descricao_nova, 200), 'vazia'), NULL);
  END IF;
  IF p_prazo IS DISTINCT FROM atual."prazo" THEN
    PERFORM inserir_historico_item('TAREFA', p_tarefa_id, 'PRAZO',
      COALESCE(to_char(atual."prazo", 'DD/MM/YYYY'), 'sem prazo'), to_char(p_prazo, 'DD/MM/YYYY'), NULL);
  END IF;
  IF mudou_responsavel THEN
    PERFORM inserir_historico_item('TAREFA', p_tarefa_id, 'RESPONSAVEL',
      nome_do_responsavel(atual."responsavelUsuarioId", atual."responsavelId"),
      nome_do_responsavel(p_responsavel_usuario_id, p_responsavel_pessoa_id), NULL);
    -- Remove o acesso do responsável antigo (a conta da pessoa envolvida, quando houver, ou o usuário) e dá o do novo.
    IF atual."responsavelId" IS NOT NULL AND atual."responsavelId" IS DISTINCT FROM p_responsavel_pessoa_id THEN
      DELETE FROM "atribuicoes" a WHERE a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = p_tarefa_id
        AND a."usuarioId" IN (SELECT u."id" FROM "usuarios" u WHERE u."pessoaEnvolvidaId" = atual."responsavelId");
    END IF;
    IF atual."responsavelUsuarioId" IS NOT NULL AND atual."responsavelUsuarioId" IS DISTINCT FROM p_responsavel_usuario_id THEN
      DELETE FROM "atribuicoes" a WHERE a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = p_tarefa_id AND a."usuarioId" = atual."responsavelUsuarioId";
    END IF;
    RETURN QUERY SELECT x."usuario_id" FROM aplicar_atribuicoes_da_tarefa(p_tarefa_id) x;
  ELSE
    PERFORM * FROM aplicar_atribuicoes_da_tarefa(p_tarefa_id);
  END IF;
END;
$$;

-- Troca o status de uma tarefa aberta entre os sete intermediários (nomes do enum da aplicação). Concluído e Cancelado têm
-- fluxo próprio. Com pedido de conclusão aguardando decisão, a decisão vem primeiro.
CREATE FUNCTION alterar_status_da_tarefa_pelo_interno(p_tarefa_id TEXT, p_status TEXT) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  atual "tarefas"%ROWTYPE;
  novo TEXT := CASE p_status
    WHEN 'A_INICIAR' THEN 'A iniciar'
    WHEN 'EM_ANDAMENTO' THEN 'Em andamento'
    WHEN 'AGUARDANDO_DOCUMENTO_CLIENTE' THEN 'Aguardando documento do cliente'
    WHEN 'VISITA_REUNIAO_AGENDADA' THEN 'Visita/reunião agendada'
    WHEN 'PROTOCOLADO' THEN 'Protocolado'
    WHEN 'SOB_ANALISE_ORGAO_AMBIENTAL' THEN 'Sob análise do órgão ambiental'
    WHEN 'COM_EXIGENCIA_A_CUMPRIR' THEN 'Com exigência a cumprir'
  END;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO' OR NOT interno_atribuido_ao_item_do_comprovante(p_tarefa_id, NULL) THEN
    RAISE EXCEPTION 'Sem permissão para alterar o status desta tarefa.';
  END IF;
  SELECT * INTO atual FROM "tarefas" WHERE "id" = p_tarefa_id AND "ativo" FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para alterar o status desta tarefa.'; END IF;
  IF novo IS NULL THEN RAISE EXCEPTION 'Escolha um status válido para a tarefa.'; END IF;
  IF atual."status"::text IN ('Concluído', 'Cancelado') THEN RAISE EXCEPTION 'Tarefa concluída ou cancelada não pode mudar de status.'; END IF;
  IF atual."status"::text = novo THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM "solicitacoes_conclusao" s WHERE s."tarefaId" = p_tarefa_id AND s."status" = 'PENDENTE') THEN
    RAISE EXCEPTION 'Há um pedido de conclusão aguardando decisão: decida antes de alterar o status.';
  END IF;

  PERFORM set_config('app.edicao_interno', 'TAREFA:' || p_tarefa_id, true);
  UPDATE "tarefas" SET "status" = novo::"StatusTarefa", "atualizadoEm" = CURRENT_TIMESTAMP WHERE "id" = p_tarefa_id;
  PERFORM set_config('app.edicao_interno', '', true);
  PERFORM inserir_historico_item('TAREFA', p_tarefa_id, 'STATUS', atual."status"::text, novo, NULL);
END;
$$;

-- Edita título, descrição, prazo e responsável de uma subtarefa em andamento. Devolve a conta que passou a responder por ela
-- (vazio se o responsável não mudou ou se a pessoa envolvida não tem conta com acesso).
CREATE FUNCTION editar_subtarefa_pelo_interno(
  p_subtarefa_id TEXT, p_titulo TEXT, p_descricao TEXT, p_prazo TIMESTAMP(3), p_responsavel_usuario_id TEXT, p_responsavel_pessoa_id TEXT
) RETURNS TABLE (usuario_id TEXT) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  atual "subtarefas"%ROWTYPE;
  tarefa "tarefas"%ROWTYPE;
  titulo_novo TEXT := btrim(COALESCE(p_titulo, ''));
  descricao_nova TEXT := NULLIF(btrim(COALESCE(p_descricao, '')), '');
  mudou_responsavel BOOLEAN;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO' OR NOT interno_atribuido_ao_item_do_comprovante(NULL, p_subtarefa_id) THEN
    RAISE EXCEPTION 'Sem permissão para editar esta subtarefa.';
  END IF;
  SELECT * INTO atual FROM "subtarefas" WHERE "id" = p_subtarefa_id AND "ativo";
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para editar esta subtarefa.'; END IF;
  -- Trava a tarefa antes da subtarefa, na mesma ordem das outras escritas do item.
  SELECT * INTO tarefa FROM "tarefas" WHERE "id" = atual."tarefaId" FOR UPDATE;
  SELECT * INTO atual FROM "subtarefas" WHERE "id" = p_subtarefa_id FOR UPDATE;
  IF atual."status"::text <> 'EM_ANDAMENTO' OR tarefa."status"::text IN ('Concluído', 'Cancelado') THEN
    RAISE EXCEPTION 'Subtarefa concluída ou cancelada, ou de tarefa fechada, não pode ser editada.';
  END IF;
  IF char_length(titulo_novo) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Informe o título da subtarefa, com até 200 caracteres.'; END IF;
  mudou_responsavel := p_responsavel_usuario_id IS DISTINCT FROM atual."atribuidoAUsuarioId"
    OR p_responsavel_pessoa_id IS DISTINCT FROM atual."atribuidoAId";
  IF mudou_responsavel THEN
    IF p_responsavel_usuario_id IS NULL AND p_responsavel_pessoa_id IS NULL THEN RAISE EXCEPTION 'Selecione o responsável pela subtarefa.'; END IF;
    IF NOT responsavel_valido_no_projeto(tarefa."projetoId", p_responsavel_usuario_id, p_responsavel_pessoa_id) THEN
      RAISE EXCEPTION 'O responsável precisa ser alguém deste projeto.';
    END IF;
  END IF;
  IF p_prazo IS DISTINCT FROM atual."prazo" THEN
    IF tarefa."periodicidade" IS NOT NULL OR tarefa."serieId" IS NOT NULL THEN
      RAISE EXCEPTION 'O prazo de item de tarefa recorrente só pode ser alterado pela administração.';
    END IF;
    IF EXISTS (SELECT 1 FROM "solicitacoes_conclusao" s WHERE s."subtarefaId" = p_subtarefa_id AND s."status" = 'PENDENTE') THEN
      RAISE EXCEPTION 'Há um pedido de conclusão aguardando decisão: decida antes de alterar o prazo.';
    END IF;
  END IF;

  PERFORM set_config('app.edicao_interno', 'SUBTAREFA:' || p_subtarefa_id, true);
  UPDATE "subtarefas" SET "titulo" = titulo_novo, "descricao" = descricao_nova, "prazo" = p_prazo,
    "atribuidoAUsuarioId" = p_responsavel_usuario_id, "atribuidoAId" = p_responsavel_pessoa_id, "atualizadoEm" = CURRENT_TIMESTAMP
  WHERE "id" = p_subtarefa_id;
  PERFORM set_config('app.edicao_interno', '', true);

  IF titulo_novo IS DISTINCT FROM atual."titulo" THEN
    PERFORM inserir_historico_item('SUBTAREFA', p_subtarefa_id, 'EDITADO', 'Título: ' || atual."titulo", 'Título: ' || titulo_novo, NULL);
  END IF;
  IF descricao_nova IS DISTINCT FROM atual."descricao" THEN
    PERFORM inserir_historico_item('SUBTAREFA', p_subtarefa_id, 'EDITADO',
      'Descrição: ' || COALESCE(left(atual."descricao", 200), 'vazia'), 'Descrição: ' || COALESCE(left(descricao_nova, 200), 'vazia'), NULL);
  END IF;
  IF p_prazo IS DISTINCT FROM atual."prazo" THEN
    PERFORM inserir_historico_item('SUBTAREFA', p_subtarefa_id, 'PRAZO',
      COALESCE(to_char(atual."prazo", 'DD/MM/YYYY'), 'sem prazo'), COALESCE(to_char(p_prazo, 'DD/MM/YYYY'), 'sem prazo'), NULL);
  END IF;
  IF mudou_responsavel THEN
    PERFORM inserir_historico_item('SUBTAREFA', p_subtarefa_id, 'RESPONSAVEL',
      nome_do_responsavel(atual."atribuidoAUsuarioId", atual."atribuidoAId"),
      nome_do_responsavel(p_responsavel_usuario_id, p_responsavel_pessoa_id), NULL);
    -- A conta a avisar: o usuário escolhido ou a conta da pessoa envolvida, quando ela tem acesso.
    RETURN QUERY
      SELECT p_responsavel_usuario_id WHERE p_responsavel_usuario_id IS NOT NULL
      UNION
      SELECT u."id" FROM "pessoas_envolvidas" pe JOIN "usuarios" u ON u."pessoaEnvolvidaId" = pe."id"
      WHERE pe."id" = p_responsavel_pessoa_id AND pe."temAcesso" AND u."ativo";
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION editar_tarefa_pelo_interno(TEXT, TEXT, TEXT, TIMESTAMP, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION alterar_status_da_tarefa_pelo_interno(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION editar_subtarefa_pelo_interno(TEXT, TEXT, TEXT, TIMESTAMP, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION editar_tarefa_pelo_interno(TEXT, TEXT, TEXT, TIMESTAMP, TEXT, TEXT) TO multiplus_app;
GRANT EXECUTE ON FUNCTION alterar_status_da_tarefa_pelo_interno(TEXT, TEXT) TO multiplus_app;
GRANT EXECUTE ON FUNCTION editar_subtarefa_pelo_interno(TEXT, TEXT, TEXT, TIMESTAMP, TEXT, TEXT) TO multiplus_app;

COMMIT;
