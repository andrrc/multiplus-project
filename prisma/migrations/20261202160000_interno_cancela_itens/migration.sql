-- Fase 3b-3: o colaborador interno cancela tarefa e subtarefa dos projetos dele, com motivo obrigatório. Análise:
-- docs/analises/fase3b-escrita-do-colaborador-interno.md. Como na 3b-2, nenhuma política de UPDATE é aberta: o cancelamento é uma
-- função do banco, a única via do interno até "Cancelado", e usa a mesma passagem dos gatilhos RN-007 e RN-004.

BEGIN;
ALTER TYPE "EventoNotificacao" ADD VALUE IF NOT EXISTS 'TAREFA_CANCELADA';
COMMIT;

BEGIN;

-- Aviso de cancelamento: e-mail e aviso no sistema ligados para todos os perfis (quem recebe é decidido na aplicação: a
-- administração e quem respondia pelo item; o cliente nunca).
INSERT INTO "preferencias_notificacao" ("id", "perfil", "evento", "email", "inApp", "atualizadoEm")
SELECT gen_random_uuid()::text, perfil, 'TAREFA_CANCELADA'::"EventoNotificacao", TRUE, TRUE, CURRENT_TIMESTAMP
FROM unnest(enum_range(NULL::"Perfil")) AS perfil
ON CONFLICT ("perfil", "evento") DO NOTHING;

-- Conta que responde pelo item, para avisar: o usuário responsável ou a conta da pessoa envolvida, quando ela tem acesso.
CREATE FUNCTION contas_do_responsavel(p_usuario_id TEXT, p_pessoa_id TEXT) RETURNS SETOF TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_usuario_id WHERE p_usuario_id IS NOT NULL
  UNION
  SELECT u."id" FROM "pessoas_envolvidas" pe JOIN "usuarios" u ON u."pessoaEnvolvidaId" = pe."id"
  WHERE pe."id" = p_pessoa_id AND pe."temAcesso" AND u."ativo"
$$;
REVOKE ALL ON FUNCTION contas_do_responsavel(TEXT, TEXT) FROM PUBLIC;

-- Cancela uma tarefa (e as subtarefas em andamento dela, com o mesmo motivo) ou uma subtarefa. Devolve as contas que
-- respondiam pelos itens cancelados, para a aplicação avisar. Regras: motivo de 5 a 1.000 caracteres; item aberto; sem pedido de
-- conclusão aguardando decisão no item (nem, na tarefa, em subtarefa dela); tarefa recorrente só a administração cancela.
-- Os pedidos de prazo pendentes são cancelados pelo gatilho que já existe.
CREATE FUNCTION cancelar_item_pelo_interno(p_tipo TEXT, p_id TEXT, p_motivo TEXT)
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

    FOR filha IN SELECT x."id", x."atribuidoAUsuarioId" AS usuario, x."atribuidoAId" AS pessoa FROM "subtarefas" x
      WHERE x."tarefaId" = p_id AND x."ativo" AND x."status"::text = 'EM_ANDAMENTO' ORDER BY x."numeroLocal"
    LOOP
      PERFORM set_config('app.edicao_interno', 'SUBTAREFA:' || filha."id", true);
      UPDATE "subtarefas" SET "status" = 'CANCELADO'::"StatusSubtarefa", "atualizadoEm" = CURRENT_TIMESTAMP WHERE "id" = filha."id";
      PERFORM set_config('app.edicao_interno', '', true);
      PERFORM inserir_historico_item('SUBTAREFA', filha."id", 'CANCELADO', 'Em andamento', 'Cancelado', motivo);
      RETURN QUERY SELECT c FROM contas_do_responsavel(filha.usuario, filha.pessoa) c;
    END LOOP;
  ELSE
    SELECT * INTO s FROM "subtarefas" WHERE "id" = p_id AND "ativo";
    IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para cancelar este item.'; END IF;
    -- Trava a tarefa antes da subtarefa, na mesma ordem das outras escritas do item.
    SELECT * INTO t FROM "tarefas" WHERE "id" = s."tarefaId" FOR UPDATE;
    SELECT * INTO s FROM "subtarefas" WHERE "id" = p_id FOR UPDATE;
    IF s."status"::text <> 'EM_ANDAMENTO' OR t."status"::text IN ('Concluído', 'Cancelado') THEN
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
    PERFORM inserir_historico_item('SUBTAREFA', p_id, 'CANCELADO', 'Em andamento', 'Cancelado', motivo);
    RETURN QUERY SELECT c FROM contas_do_responsavel(s."atribuidoAUsuarioId", s."atribuidoAId") c;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION cancelar_item_pelo_interno(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cancelar_item_pelo_interno(TEXT, TEXT, TEXT) TO multiplus_app;

COMMIT;
