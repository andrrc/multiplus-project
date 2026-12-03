-- Fase 7: situação "A iniciar" da subtarefa (docs/analises/fase7-subtarefa-a-iniciar.md).
-- O valor do enum foi criado na migration anterior: o Postgres não deixa usá-lo na mesma transação.
-- Cada função parte do corpo da migration mais recente que a define; CREATE OR REPLACE mantém os GRANTs.

ALTER TABLE "subtarefas" ALTER COLUMN "status" SET DEFAULT 'A_INICIAR';

-- 1. RN-004 (corpo de 20261202140000_interno_edita_itens), com a passagem de começar.
CREATE OR REPLACE FUNCTION subtarefas_enforce_rn004() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_current_perfil() IS NULL OR app_current_perfil() = 'ADMIN' THEN RETURN NEW; END IF;
  -- Fase 7: começar a subtarefa (botão, comprovante ou pedido de conclusão) só muda "A iniciar" para "Em andamento".
  IF current_user = pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = TG_RELID))
    AND current_setting('app.comecar_subtarefa', true) = OLD."id"
  THEN
    IF OLD."status"::text = 'A_INICIAR' AND NEW."status"::text = 'EM_ANDAMENTO'
      AND (to_jsonb(NEW) - 'status' - 'atualizadoEm') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'status' - 'atualizadoEm')
    THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'Começar a subtarefa só muda a situação de A iniciar para Em andamento.';
  END IF;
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

-- 2. Começa a subtarefa sem checar permissão: quem chama já checou. Não faz nada se ela não estiver "A iniciar".
CREATE FUNCTION iniciar_subtarefa_pelo_sistema(p_subtarefa_id TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "subtarefas" WHERE "id" = p_subtarefa_id AND "status"::text = 'A_INICIAR') THEN RETURN false; END IF;
  PERFORM set_config('app.comecar_subtarefa', p_subtarefa_id, true);
  UPDATE "subtarefas" SET "status" = 'EM_ANDAMENTO'::"StatusSubtarefa", "atualizadoEm" = CURRENT_TIMESTAMP
  WHERE "id" = p_subtarefa_id AND "status"::text = 'A_INICIAR';
  PERFORM set_config('app.comecar_subtarefa', '', true);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION iniciar_subtarefa_pelo_sistema(TEXT) FROM PUBLIC;

-- 3. Botão "Começar" (decisão 1a): o responsável pela subtarefa, o interno do projeto ou a administração.
CREATE FUNCTION comecar_subtarefa(p_subtarefa_id TEXT) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  perfil_atual TEXT := app_current_perfil();
  usuario_atual TEXT := app_current_usuario_id();
  pessoa_atual TEXT;
  s "subtarefas"%ROWTYPE;
  t "tarefas"%ROWTYPE;
BEGIN
  IF perfil_atual IS NULL OR perfil_atual NOT IN ('ADMIN', 'ADMIN_INTERNO', 'ADMIN_EXTERNO') OR usuario_atual IS NULL THEN
    RAISE EXCEPTION 'Sem permissão para começar esta subtarefa.';
  END IF;
  SELECT "pessoaEnvolvidaId" INTO pessoa_atual FROM "usuarios" WHERE "id" = usuario_atual AND "ativo";
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para começar esta subtarefa.'; END IF;
  SELECT * INTO s FROM "subtarefas" WHERE "id" = p_subtarefa_id AND "ativo";
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para começar esta subtarefa.'; END IF;
  -- COALESCE: sem responsável, as comparações dão NULL, e IF NOT NULL não barraria ninguém.
  IF NOT COALESCE(
    perfil_atual = 'ADMIN'
    OR s."atribuidoAUsuarioId" = usuario_atual
    OR (s."atribuidoAId" IS NOT NULL AND pessoa_atual IS NOT NULL AND s."atribuidoAId" = pessoa_atual)
    OR (perfil_atual = 'ADMIN_INTERNO' AND interno_atribuido_ao_item_do_comprovante(NULL, p_subtarefa_id)),
    false
  ) THEN
    RAISE EXCEPTION 'Sem permissão para começar esta subtarefa.';
  END IF;
  -- Trava a tarefa antes da subtarefa, na mesma ordem das outras escritas do item.
  SELECT * INTO t FROM "tarefas" WHERE "id" = s."tarefaId" FOR UPDATE;
  SELECT * INTO s FROM "subtarefas" WHERE "id" = p_subtarefa_id FOR UPDATE;
  IF NOT t."ativo" OR t."status"::text IN ('Concluído', 'Cancelado') OR NOT cliente_da_tarefa_esta_ativo(s."tarefaId") THEN
    RAISE EXCEPTION 'A tarefa desta subtarefa está fechada.';
  END IF;
  IF s."status"::text <> 'A_INICIAR' THEN RAISE EXCEPTION 'Esta subtarefa já começou ou está fechada.'; END IF;
  PERFORM iniciar_subtarefa_pelo_sistema(p_subtarefa_id);
END;
$$;
REVOKE ALL ON FUNCTION comecar_subtarefa(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION comecar_subtarefa(TEXT) TO multiplus_app;

-- 4. Pedido de conclusão (corpo de 20261117120000_comprovantes_etapa1).
CREATE OR REPLACE FUNCTION solicitar_conclusao(p_tipo TEXT, p_item_id TEXT, p_observacao TEXT DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  perfil_atual TEXT := app_current_perfil();
  usuario_atual TEXT := app_current_usuario_id();
  pessoa_atual TEXT;
  nome_atual TEXT;
  item_tarefa "tarefas"%ROWTYPE;
  item_subtarefa "subtarefas"%ROWTYPE;
  autorizado BOOLEAN := false;
  novo_id TEXT;
  exige_comprovante BOOLEAN := false;
  quantidade_exigida INTEGER;
  arquivos_anexados INTEGER;
BEGIN
  IF perfil_atual NOT IN ('ADMIN_INTERNO', 'ADMIN_EXTERNO') OR usuario_atual IS NULL THEN
    RAISE EXCEPTION 'Ação restrita a colaboradores autenticados.';
  END IF;
  SELECT "nome", "pessoaEnvolvidaId" INTO nome_atual, pessoa_atual FROM "usuarios" WHERE "id" = usuario_atual AND "ativo";
  IF nome_atual IS NULL THEN RAISE EXCEPTION 'Usuário inativo ou não encontrado.'; END IF;

  IF p_tipo = 'TAREFA' THEN
    SELECT * INTO item_tarefa FROM "tarefas" WHERE "id" = p_item_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Tarefa não encontrada.'; END IF;
    IF NOT item_tarefa."ativo" OR NOT cliente_do_projeto_esta_ativo(item_tarefa."projetoId")
       OR item_tarefa."status" IN ('Concluído', 'Cancelado') THEN
      RAISE EXCEPTION 'RN-007: tarefa inativa, cancelada ou concluída não aceita solicitação.';
    END IF;
    autorizado := (
      (perfil_atual = 'ADMIN_INTERNO' AND EXISTS (SELECT 1 FROM "atribuicoes" a WHERE a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = item_tarefa."projetoId" AND a."usuarioId" = usuario_atual))
      OR (perfil_atual = 'ADMIN_EXTERNO' AND EXISTS (SELECT 1 FROM "atribuicoes" a WHERE a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = item_tarefa."id" AND a."usuarioId" = usuario_atual))
      OR item_tarefa."responsavelUsuarioId" = usuario_atual
      OR (item_tarefa."responsavelId" IS NOT NULL AND pessoa_atual IS NOT NULL AND item_tarefa."responsavelId" = pessoa_atual)
    );
  ELSIF p_tipo = 'SUBTAREFA' THEN
    SELECT * INTO item_subtarefa FROM "subtarefas" WHERE "id" = p_item_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Subtarefa não encontrada.'; END IF;
    IF NOT item_subtarefa."ativo" OR item_subtarefa."status"::text NOT IN ('A_INICIAR', 'EM_ANDAMENTO')
       OR NOT cliente_da_tarefa_esta_ativo(item_subtarefa."tarefaId") THEN
      RAISE EXCEPTION 'RN-004: subtarefa inativa, cancelada ou concluída não aceita solicitação.';
    END IF;
    autorizado := item_subtarefa."atribuidoAUsuarioId" = usuario_atual
      OR (item_subtarefa."atribuidoAId" IS NOT NULL AND pessoa_atual IS NOT NULL AND item_subtarefa."atribuidoAId" = pessoa_atual);
  ELSE
    RAISE EXCEPTION 'Tipo de item inválido.';
  END IF;

  IF autorizado IS NOT TRUE THEN RAISE EXCEPTION 'RN-007: sem permissão para solicitar a conclusão deste item.'; END IF;
  -- Fase 7: pedir a conclusão de uma subtarefa "A iniciar" a faz começar; a devolução volta para "Em andamento".
  IF p_tipo = 'SUBTAREFA' AND item_subtarefa."status"::text = 'A_INICIAR' THEN
    PERFORM iniciar_subtarefa_pelo_sistema(p_item_id);
    SELECT * INTO item_subtarefa FROM "subtarefas" WHERE "id" = p_item_id;
  END IF;

  -- Comprovantes: os arquivos anexados antes (sem pedido) entram neste envio; se o item exige, a quantidade é conferida aqui.
  IF p_observacao IS NOT NULL AND char_length(p_observacao) > 2000 THEN
    RAISE EXCEPTION 'RN-009: a observação do envio deve ter no máximo 2000 caracteres.';
  END IF;
  IF p_tipo = 'TAREFA' THEN
    exige_comprovante := item_tarefa."comprovanteExigido";
    quantidade_exigida := item_tarefa."comprovanteQuantidade";
  ELSE
    exige_comprovante := item_subtarefa."comprovanteExigido";
    quantidade_exigida := item_subtarefa."comprovanteQuantidade";
  END IF;
  SELECT count(*) INTO arquivos_anexados FROM "arquivos_comprovante" ac
  WHERE ac."solicitacaoId" IS NULL AND ac."enviadoPorId" = usuario_atual
    AND ((p_tipo = 'TAREFA' AND ac."tarefaId" = p_item_id) OR (p_tipo = 'SUBTAREFA' AND ac."subtarefaId" = p_item_id));
  IF exige_comprovante AND arquivos_anexados < COALESCE(quantidade_exigida, 1) THEN
    RAISE EXCEPTION 'RN-009: anexe pelo menos % comprovante(s) antes de pedir a conclusão deste item.', COALESCE(quantidade_exigida, 1);
  END IF;

  novo_id := md5(random()::text || clock_timestamp()::text || p_item_id);
  INSERT INTO "solicitacoes_conclusao" ("id", "tarefaId", "subtarefaId", "solicitadoPorId", "solicitadoPorNome", "statusAnterior", "status", "observacaoEnvio")
  VALUES (novo_id, CASE WHEN p_tipo = 'TAREFA' THEN p_item_id END, CASE WHEN p_tipo = 'SUBTAREFA' THEN p_item_id END, usuario_atual, nome_atual,
    CASE WHEN p_tipo = 'TAREFA' THEN
      CASE item_tarefa."status"::text
        WHEN 'A iniciar' THEN 'A_INICIAR'
        WHEN 'Em andamento' THEN 'EM_ANDAMENTO'
        WHEN 'Aguardando documento do cliente' THEN 'AGUARDANDO_DOCUMENTO_CLIENTE'
        WHEN 'Visita/reunião agendada' THEN 'VISITA_REUNIAO_AGENDADA'
        WHEN 'Protocolado' THEN 'PROTOCOLADO'
        WHEN 'Sob análise do órgão ambiental' THEN 'SOB_ANALISE_ORGAO_AMBIENTAL'
        WHEN 'Com exigência a cumprir' THEN 'COM_EXIGENCIA_A_CUMPRIR'
        WHEN 'Concluído' THEN 'CONCLUIDO'
        WHEN 'Cancelado' THEN 'CANCELADO'
      END
    ELSE item_subtarefa."status"::text END, 'PENDENTE', NULLIF(btrim(p_observacao), ''));
  UPDATE "arquivos_comprovante" ac SET "solicitacaoId" = novo_id
  WHERE ac."solicitacaoId" IS NULL AND ac."enviadoPorId" = usuario_atual
    AND ((p_tipo = 'TAREFA' AND ac."tarefaId" = p_item_id) OR (p_tipo = 'SUBTAREFA' AND ac."subtarefaId" = p_item_id));
  RETURN novo_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'RN-007: já existe uma solicitação de conclusão pendente para este item.';
END;
$$;

-- 5. Comprovante (corpo de 20261117120000_comprovantes_etapa1).
CREATE OR REPLACE FUNCTION registrar_arquivo_comprovante(
  p_tipo TEXT, p_item_id TEXT, p_chave TEXT, p_nome TEXT, p_mime TEXT, p_tamanho INTEGER
) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  usuario_atual TEXT := app_current_usuario_id();
  nome_atual TEXT;
  exigido BOOLEAN;
  novo_id TEXT;
BEGIN
  IF app_current_perfil() NOT IN ('ADMIN_INTERNO', 'ADMIN_EXTERNO') OR usuario_atual IS NULL THEN
    RAISE EXCEPTION 'RN-009: ação restrita a colaboradores autenticados.';
  END IF;
  SELECT "nome" INTO nome_atual FROM "usuarios" WHERE "id" = usuario_atual AND "ativo";
  IF nome_atual IS NULL THEN RAISE EXCEPTION 'Usuário inativo ou não encontrado.'; END IF;
  IF NOT colaborador_responsavel_pelo_item(p_tipo, p_item_id) THEN
    RAISE EXCEPTION 'RN-009: sem permissão para enviar comprovante neste item.';
  END IF;

  IF p_tipo = 'TAREFA' THEN
    SELECT t."comprovanteExigido" INTO exigido FROM "tarefas" t
    WHERE t."id" = p_item_id AND t."ativo" AND t."status" NOT IN ('Concluído', 'Cancelado') AND cliente_do_projeto_esta_ativo(t."projetoId");
  ELSE
    SELECT s."comprovanteExigido" INTO exigido FROM "subtarefas" s
    WHERE s."id" = p_item_id AND s."ativo" AND s."status"::text IN ('A_INICIAR', 'EM_ANDAMENTO') AND cliente_da_tarefa_esta_ativo(s."tarefaId");
  END IF;
  IF exigido IS NULL THEN RAISE EXCEPTION 'RN-009: item inativo, cancelado ou concluído não aceita comprovante.'; END IF;
  IF NOT exigido THEN RAISE EXCEPTION 'RN-009: este item não exige comprovante.'; END IF;
  IF EXISTS (
    SELECT 1 FROM "solicitacoes_conclusao" sc
    WHERE sc."status" = 'PENDENTE' AND ((p_tipo = 'TAREFA' AND sc."tarefaId" = p_item_id) OR (p_tipo = 'SUBTAREFA' AND sc."subtarefaId" = p_item_id))
  ) THEN
    RAISE EXCEPTION 'RN-009: este item já tem um envio aguardando conferência.';
  END IF;
  IF (
    SELECT count(*) FROM "arquivos_comprovante" ac
    WHERE ac."solicitacaoId" IS NULL AND ac."enviadoPorId" = usuario_atual
      AND ((p_tipo = 'TAREFA' AND ac."tarefaId" = p_item_id) OR (p_tipo = 'SUBTAREFA' AND ac."subtarefaId" = p_item_id))
  ) >= 20 THEN
    RAISE EXCEPTION 'RN-009: o envio aceita no máximo 20 arquivos.';
  END IF;

  novo_id := md5(random()::text || clock_timestamp()::text || p_item_id);
  INSERT INTO "arquivos_comprovante" ("id", "tarefaId", "subtarefaId", "chave", "nomeOriginal", "tipo", "tamanhoBytes", "enviadoPorId", "enviadoPorNome")
  VALUES (novo_id, CASE WHEN p_tipo = 'TAREFA' THEN p_item_id END, CASE WHEN p_tipo = 'SUBTAREFA' THEN p_item_id END,
    p_chave, p_nome, p_mime, p_tamanho, usuario_atual, nome_atual);
  -- Fase 7: o primeiro comprovante de uma subtarefa "A iniciar" a faz começar.
  IF p_tipo = 'SUBTAREFA' THEN PERFORM iniciar_subtarefa_pelo_sistema(p_item_id); END IF;
  RETURN novo_id;
END;
$$;

-- 6. Edição pelo interno (corpo de 20261202140000_interno_edita_itens).
CREATE OR REPLACE FUNCTION editar_subtarefa_pelo_interno(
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
  IF atual."status"::text NOT IN ('A_INICIAR', 'EM_ANDAMENTO') OR tarefa."status"::text IN ('Concluído', 'Cancelado') THEN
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

-- 7. Cancelamento pelo interno (corpo de 20261202160000_interno_cancela_itens); a cascata cancela também as "A iniciar".
CREATE OR REPLACE FUNCTION cancelar_item_pelo_interno(p_tipo TEXT, p_id TEXT, p_motivo TEXT)
RETURNS TABLE (usuario_id TEXT) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  motivo TEXT := btrim(COALESCE(p_motivo, ''));
  t "tarefas"%ROWTYPE;
  s "subtarefas"%ROWTYPE;
  filha RECORD;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO' OR p_tipo NOT IN ('TAREFA', 'SUBTAREFA') THEN
    RAISE EXCEPTION 'Sem permissão para cancelar este item.';
  END IF;
  IF p_tipo = 'TAREFA' AND NOT interno_atribuido_ao_item_do_comprovante(p_id, NULL) THEN RAISE EXCEPTION 'Sem permissão para cancelar este item.'; END IF;
  IF p_tipo = 'SUBTAREFA' AND NOT interno_atribuido_ao_item_do_comprovante(NULL, p_id) THEN RAISE EXCEPTION 'Sem permissão para cancelar este item.'; END IF;
  IF char_length(motivo) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Informe o motivo do cancelamento, com 5 a 1.000 caracteres.'; END IF;

  IF p_tipo = 'TAREFA' THEN
    SELECT * INTO t FROM "tarefas" WHERE "id" = p_id AND "ativo" FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para cancelar este item.'; END IF;
    IF t."status"::text IN ('Concluído', 'Cancelado') THEN RAISE EXCEPTION 'Tarefa concluída ou cancelada não pode ser cancelada.'; END IF;
    IF t."periodicidade" IS NOT NULL OR t."serieId" IS NOT NULL THEN
      RAISE EXCEPTION 'Tarefa recorrente só pode ser cancelada pela administração.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM "solicitacoes_conclusao" c
      WHERE c."status" = 'PENDENTE' AND (c."tarefaId" = p_id OR c."subtarefaId" IN (SELECT x."id" FROM "subtarefas" x WHERE x."tarefaId" = p_id))
    ) THEN
      RAISE EXCEPTION 'Há um pedido de conclusão aguardando decisão neste item ou em uma subtarefa: decida antes de cancelar.';
    END IF;

    PERFORM set_config('app.edicao_interno', 'TAREFA:' || p_id, true);
    UPDATE "tarefas" SET "status" = 'Cancelado'::"StatusTarefa", "atualizadoEm" = CURRENT_TIMESTAMP WHERE "id" = p_id;
    PERFORM set_config('app.edicao_interno', '', true);
    PERFORM inserir_historico_item('TAREFA', p_id, 'CANCELADO', t."status"::text, 'Cancelado', motivo);
    RETURN QUERY SELECT c FROM contas_do_responsavel(t."responsavelUsuarioId", t."responsavelId") c;

    FOR filha IN SELECT x."id", x."atribuidoAUsuarioId" AS usuario, x."atribuidoAId" AS pessoa, x."status"::text AS situacao FROM "subtarefas" x
      WHERE x."tarefaId" = p_id AND x."ativo" AND x."status"::text IN ('A_INICIAR', 'EM_ANDAMENTO') ORDER BY x."numeroLocal"
    LOOP
      PERFORM set_config('app.edicao_interno', 'SUBTAREFA:' || filha."id", true);
      UPDATE "subtarefas" SET "status" = 'CANCELADO'::"StatusSubtarefa", "atualizadoEm" = CURRENT_TIMESTAMP WHERE "id" = filha."id";
      PERFORM set_config('app.edicao_interno', '', true);
      PERFORM inserir_historico_item('SUBTAREFA', filha."id", 'CANCELADO', rotulo_do_status_do_historico(filha.situacao), 'Cancelado', motivo);
      RETURN QUERY SELECT c FROM contas_do_responsavel(filha.usuario, filha.pessoa) c;
    END LOOP;
  ELSE
    SELECT * INTO s FROM "subtarefas" WHERE "id" = p_id AND "ativo";
    IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para cancelar este item.'; END IF;
    -- Trava a tarefa antes da subtarefa, na mesma ordem das outras escritas do item.
    SELECT * INTO t FROM "tarefas" WHERE "id" = s."tarefaId" FOR UPDATE;
    SELECT * INTO s FROM "subtarefas" WHERE "id" = p_id FOR UPDATE;
    IF s."status"::text NOT IN ('A_INICIAR', 'EM_ANDAMENTO') OR t."status"::text IN ('Concluído', 'Cancelado') THEN
      RAISE EXCEPTION 'Subtarefa concluída ou cancelada, ou de tarefa fechada, não pode ser cancelada.';
    END IF;
    IF t."periodicidade" IS NOT NULL OR t."serieId" IS NOT NULL THEN
      RAISE EXCEPTION 'Item de tarefa recorrente só pode ser cancelado pela administração.';
    END IF;
    IF EXISTS (SELECT 1 FROM "solicitacoes_conclusao" c WHERE c."subtarefaId" = p_id AND c."status" = 'PENDENTE') THEN
      RAISE EXCEPTION 'Há um pedido de conclusão aguardando decisão neste item: decida antes de cancelar.';
    END IF;
    PERFORM set_config('app.edicao_interno', 'SUBTAREFA:' || p_id, true);
    UPDATE "subtarefas" SET "status" = 'CANCELADO'::"StatusSubtarefa", "atualizadoEm" = CURRENT_TIMESTAMP WHERE "id" = p_id;
    PERFORM set_config('app.edicao_interno', '', true);
    PERFORM inserir_historico_item('SUBTAREFA', p_id, 'CANCELADO', rotulo_do_status_do_historico(s."status"::text), 'Cancelado', motivo);
    RETURN QUERY SELECT c FROM contas_do_responsavel(s."atribuidoAUsuarioId", s."atribuidoAId") c;
  END IF;
END;
$$;

-- 8. Duplicar tarefa pelo interno (corpo de 20261202120000_interno_cria_itens).
CREATE OR REPLACE FUNCTION duplicar_tarefa_pelo_interno(
  p_tarefa_id TEXT, p_nome TEXT, p_prazo TIMESTAMP(3), p_responsavel_usuario_id TEXT, p_responsavel_pessoa_id TEXT
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  origem "tarefas"%ROWTYPE;
  nome_novo TEXT := btrim(COALESCE(p_nome, ''));
  nova_id TEXT := gen_random_uuid()::text;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO' OR NOT interno_atribuido_ao_item_do_comprovante(p_tarefa_id, NULL) THEN
    RAISE EXCEPTION 'Sem permissão para duplicar esta tarefa.';
  END IF;
  SELECT * INTO origem FROM "tarefas" WHERE "id" = p_tarefa_id AND "ativo";
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para duplicar esta tarefa.'; END IF;
  IF char_length(nome_novo) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Informe o nome da tarefa, com até 200 caracteres.'; END IF;
  IF p_prazo IS NULL THEN RAISE EXCEPTION 'Informe um prazo válido.'; END IF;
  IF NOT responsavel_valido_no_projeto(origem."projetoId", p_responsavel_usuario_id, p_responsavel_pessoa_id) THEN
    RAISE EXCEPTION 'O responsável precisa ser alguém deste projeto.';
  END IF;

  INSERT INTO "tarefas" (
    "id", "projetoId", "nome", "descricao", "prazo", "prazoOriginal", "status", "colaboradorPodeCriarSubtarefas",
    "comprovanteExigido", "comprovanteQuantidade", "comprovanteInstrucoes", "comprovanteExemploChave",
    "responsavelId", "responsavelUsuarioId", "atualizadoEm"
  ) VALUES (
    nova_id, origem."projetoId", nome_novo, origem."descricao", p_prazo, p_prazo, 'A iniciar', origem."colaboradorPodeCriarSubtarefas",
    origem."comprovanteExigido", origem."comprovanteQuantidade", origem."comprovanteInstrucoes", origem."comprovanteExemploChave",
    p_responsavel_pessoa_id, p_responsavel_usuario_id, CURRENT_TIMESTAMP
  );

  INSERT INTO "subtarefas" (
    "id", "tarefaId", "titulo", "descricao", "etiquetas", "status",
    "comprovanteExigido", "comprovanteQuantidade", "comprovanteInstrucoes", "comprovanteExemploChave", "atualizadoEm"
  )
  SELECT gen_random_uuid()::text, nova_id, s."titulo", s."descricao", s."etiquetas", 'A_INICIAR'::"StatusSubtarefa",
    s."comprovanteExigido", s."comprovanteQuantidade", s."comprovanteInstrucoes", s."comprovanteExemploChave", CURRENT_TIMESTAMP
  FROM "subtarefas" s
  WHERE s."tarefaId" = p_tarefa_id AND s."ativo" AND s."status" <> 'CANCELADO'
  ORDER BY s."numeroLocal";

  PERFORM * FROM aplicar_atribuicoes_da_tarefa(nova_id);
  PERFORM inserir_historico_item('TAREFA', nova_id, 'DUPLICADO', origem."nome", nome_novo, NULL);
  RETURN nova_id;
END;
$$;

-- 9. Próxima ocorrência da recorrência (corpo de 20261124160000_foto_exemplo_comprovante).
CREATE OR REPLACE FUNCTION concluir_tarefa(
  p_tarefa_id TEXT,
  p_proximo_prazo TIMESTAMP(3) DEFAULT NULL,
  p_prazo_serie TIMESTAMP(3) DEFAULT NULL
) RETURNS TABLE (tarefa_id TEXT, proxima_id TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  atual "tarefas"%ROWTYPE;
  id_proxima TEXT;
BEGIN
  IF app_current_perfil() IS NULL THEN RAISE EXCEPTION 'Sessão de usuário ausente'; END IF;
  IF app_current_perfil() <> 'ADMIN' AND NOT decisao_delegada_tarefa(p_tarefa_id) THEN RAISE EXCEPTION 'RN-007: conclusão de colaborador requer confirmação do Administrador'; END IF;

  SELECT * INTO atual FROM "tarefas" WHERE "id" = p_tarefa_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tarefa não encontrada'; END IF;
  IF NOT atual."ativo" OR NOT cliente_do_projeto_esta_ativo(atual."projetoId") OR atual."status" = 'Cancelado' THEN
    RAISE EXCEPTION 'RN-007: tarefa inativa ou cancelada não pode ser concluída';
  END IF;
  IF atual."status" = 'Concluído' THEN tarefa_id := atual."id"; proxima_id := NULL; RETURN NEXT; RETURN; END IF;

  UPDATE "tarefas" SET "status" = 'Concluído', "atualizadoEm" = CURRENT_TIMESTAMP WHERE "id" = atual."id";
  IF atual."periodicidade" IS NOT NULL AND atual."ativo" AND atual."serieEncerradaEm" IS NULL AND p_proximo_prazo IS NOT NULL THEN
    SELECT "id" INTO id_proxima FROM "tarefas" WHERE "serieId" = COALESCE(atual."serieId", atual."id") AND "prazo" = p_proximo_prazo LIMIT 1;
    IF id_proxima IS NULL THEN
      id_proxima := md5(random()::text || clock_timestamp()::text || atual."id");
      INSERT INTO "tarefas" (
        "id", "projetoId", "nome", "descricao", "prazo", "status", "periodicidade", "diaSemana", "serieId", "prazoOriginal", "serieEncerradaEm", "diasAntecedencia", "responsavelId", "responsavelUsuarioId", "comprovanteExigido", "comprovanteQuantidade", "comprovanteInstrucoes", "comprovanteExemploChave", "ativo", "criadoEm", "atualizadoEm"
      ) VALUES (
        id_proxima, atual."projetoId", atual."nome", atual."descricao", p_proximo_prazo, 'A iniciar', atual."periodicidade", atual."diaSemana", COALESCE(atual."serieId", atual."id"), COALESCE(atual."prazoOriginal", atual."prazo"), NULL, atual."diasAntecedencia", atual."responsavelId", atual."responsavelUsuarioId", atual."comprovanteExigido", atual."comprovanteQuantidade", atual."comprovanteInstrucoes", atual."comprovanteExemploChave", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      );
      INSERT INTO "atribuicoes" ("id", "usuarioId", "entidadeTipo", "entidadeId", "criadoEm")
      SELECT md5(random()::text || clock_timestamp()::text || id_proxima), u."id", 'TAREFA', id_proxima, CURRENT_TIMESTAMP
      FROM "pessoas_envolvidas" pe JOIN "usuarios" u ON u."pessoaEnvolvidaId" = pe."id"
      WHERE pe."id" = atual."responsavelId" AND pe."temAcesso" = true
      ON CONFLICT ("usuarioId", "entidadeTipo", "entidadeId") DO NOTHING;
      INSERT INTO "subtarefas" ("id", "tarefaId", "titulo", "descricao", "prazo", "etiquetas", "comprovanteExigido", "comprovanteQuantidade", "comprovanteInstrucoes", "comprovanteExemploChave", "status", "ativo", "criadoEm", "atualizadoEm")
      SELECT md5(random()::text || clock_timestamp()::text || s."id" || id_proxima), id_proxima, s."titulo", s."descricao",
        CASE WHEN s."prazo" IS NULL OR atual."prazo" IS NULL THEN s."prazo" ELSE p_proximo_prazo + (s."prazo" - COALESCE(p_prazo_serie, atual."prazo")) END,
        s."etiquetas", s."comprovanteExigido", s."comprovanteQuantidade", s."comprovanteInstrucoes", s."comprovanteExemploChave", 'A_INICIAR', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      FROM "subtarefas" s WHERE s."tarefaId" = atual."id" AND s."ativo" AND s."status" <> 'CANCELADO';
    END IF;
  END IF;
  tarefa_id := atual."id"; proxima_id := id_proxima; RETURN NEXT;
END;
$$;

-- 10. Rótulo do histórico (corpo de 20261202180000_historico_automatico).
CREATE OR REPLACE FUNCTION rotulo_do_status_do_historico(p_status TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_status
    WHEN 'A_INICIAR' THEN 'A iniciar'
    WHEN 'EM_ANDAMENTO' THEN 'Em andamento'
    WHEN 'CONCLUIDO' THEN 'Concluído'
    WHEN 'CANCELADO' THEN 'Cancelado'
    ELSE p_status
  END
$$;

-- 11. Política de inserção (de 20261202120000_interno_cria_itens): o interno cria a subtarefa "A iniciar".
DROP POLICY subtarefas_insert ON "subtarefas";
CREATE POLICY subtarefas_insert ON "subtarefas" FOR INSERT WITH CHECK (
  "criadoPorId" = app_current_usuario_id()
  AND cliente_da_tarefa_esta_ativo("tarefaId")
  AND (
    app_current_perfil() = 'ADMIN'
    OR (
      app_current_perfil() IN ('ADMIN_INTERNO', 'ADMIN_EXTERNO')
      AND EXISTS (
        SELECT 1
        FROM "tarefas" t
        LEFT JOIN "usuarios" u ON u."id" = app_current_usuario_id()
        WHERE t."id" = "subtarefas"."tarefaId"
          AND t."ativo"
          AND t."colaboradorPodeCriarSubtarefas"
          AND (
            t."responsavelUsuarioId" = app_current_usuario_id()
            OR (t."responsavelId" IS NOT NULL AND t."responsavelId" = u."pessoaEnvolvidaId")
          )
      )
    )
    OR (
      app_current_perfil() = 'ADMIN_INTERNO'
      AND interno_atribuido_ao_item_do_comprovante("tarefaId", NULL)
      AND EXISTS (
        SELECT 1 FROM "tarefas" t
        WHERE t."id" = "subtarefas"."tarefaId" AND t."ativo" AND t."status"::text NOT IN ('Concluído', 'Cancelado')
          AND responsavel_valido_no_projeto(t."projetoId", "subtarefas"."atribuidoAUsuarioId", "subtarefas"."atribuidoAId")
      )
      AND ("atribuidoAUsuarioId" IS NOT NULL OR "atribuidoAId" IS NOT NULL)
      AND "ativo"
      AND "status"::text = 'A_INICIAR'
      AND NOT "comprovanteExigido" AND "comprovanteQuantidade" IS NULL AND cardinality("comprovanteInstrucoes") = 0 AND "comprovanteExemploChave" IS NULL
    )
  )
);
