ALTER TABLE "configuracoes_notificacao" ADD COLUMN "avisosEquipeDisponiveisDesde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

INSERT INTO "preferencias_notificacao" ("id", "perfil", "evento", "email", "inApp", "atualizadoEm")
VALUES ('aviso-atraso-na-equipe-interno', 'ADMIN_INTERNO', 'ATRASO_NA_EQUIPE', false, true, CURRENT_TIMESTAMP)
ON CONFLICT ("perfil", "evento") DO NOTHING;

-- A caixa e a abertura usam a atribuição atual para contextualizar o aviso genérico.
CREATE FUNCTION resolver_avisos_atraso_na_equipe(p_ids TEXT[])
RETURNS TABLE (aviso_id TEXT, tarefa_id TEXT, subtarefa_id TEXT, titulo TEXT, cobravel BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n."id", t."id", s."id", COALESCE(s."titulo", t."nome"),
    COALESCE(NOT i.fechado AND NOT i.conferencia
      AND i.prazo::date < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date
      AND n."dedupeKey" = 'equipe:' || n."alvoTipo"::text || ':' || n."alvoId" || ':' ||
        to_char(i.prazo, 'YYYY-MM-DD') || ':' || n."usuarioId"
      AND EXISTS (
        SELECT 1 FROM responsaveis_da_equipe(ARRAY[t."id"]) r
        WHERE r.tipo = n."alvoTipo"::text AND r.item_id = n."alvoId" AND r.usuario_id <> n."usuarioId"
      )
      AND NOT EXISTS (
        SELECT 1 FROM responsaveis_da_equipe(ARRAY[t."id"]) r
        WHERE r.tipo = n."alvoTipo"::text AND r.item_id = n."alvoId" AND r.usuario_id = n."usuarioId"
      ), false)
  FROM "notificacoes" n
  JOIN "usuarios" u ON u."id" = n."usuarioId" AND u."perfil" = 'ADMIN_INTERNO' AND u."ativo"
  LEFT JOIN "subtarefas" s ON n."alvoTipo" = 'SUBTAREFA' AND s."id" = n."alvoId" AND s."ativo"
  JOIN "tarefas" t ON t."id" = CASE WHEN n."alvoTipo" = 'TAREFA' THEN n."alvoId" ELSE s."tarefaId" END AND t."ativo"
  LEFT JOIN LATERAL item_do_pedido_prazo(n."alvoTipo"::text, n."alvoId", false) i ON true
  WHERE n."id" = ANY(p_ids) AND n."evento" = 'ATRASO_NA_EQUIPE'
    AND n."usuarioId" = app_current_usuario_id() AND interno_atribuido_ao_projeto(t."projetoId")
$$;

-- Registra a cobrança e marca a leitura na mesma transação. O item é validado após a trava.
CREATE FUNCTION cobrar_responsavel_por_aviso(p_aviso_id TEXT)
RETURNS TABLE (
  destinatario_id TEXT, destinatario_nome TEXT, destinatario_perfil TEXT,
  titulo_do_item TEXT, tarefa_id TEXT, subtarefa_id TEXT, prazo_do_item TIMESTAMP, autor_nome TEXT
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  alvo RECORD;
  tipo TEXT;
  item_id TEXT;
BEGIN
  SELECT * INTO alvo FROM resolver_avisos_atraso_na_equipe(ARRAY[p_aviso_id]);
  IF NOT FOUND THEN RAISE EXCEPTION 'Este aviso não permite cobrar o responsável.'; END IF;
  tipo := CASE WHEN alvo.subtarefa_id IS NULL THEN 'TAREFA' ELSE 'SUBTAREFA' END;
  item_id := COALESCE(alvo.subtarefa_id, alvo.tarefa_id);
  PERFORM 1 FROM item_do_pedido_prazo(tipo, item_id, true);
  IF NOT EXISTS (SELECT 1 FROM resolver_avisos_atraso_na_equipe(ARRAY[p_aviso_id]) r WHERE r.cobravel) THEN
    RAISE EXCEPTION 'Este aviso não permite cobrar o responsável.';
  END IF;
  RETURN QUERY SELECT * FROM cobrar_responsavel(tipo, item_id);
  UPDATE "notificacoes" SET "lida" = true WHERE "id" = p_aviso_id AND "usuarioId" = app_current_usuario_id();
END;
$$;

REVOKE EXECUTE ON FUNCTION resolver_avisos_atraso_na_equipe(TEXT[]), cobrar_responsavel_por_aviso(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolver_avisos_atraso_na_equipe(TEXT[]), cobrar_responsavel_por_aviso(TEXT) TO multiplus_app;
