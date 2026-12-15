CREATE TABLE "anexos_apoio_conclusao" (
  "id" TEXT PRIMARY KEY,
  "tarefaId" TEXT REFERENCES "tarefas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "subtarefaId" TEXT REFERENCES "subtarefas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "solicitacaoId" TEXT REFERENCES "solicitacoes_conclusao"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "chave" TEXT NOT NULL UNIQUE,
  "nomeOriginal" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "tamanhoBytes" INTEGER NOT NULL CHECK ("tamanhoBytes" BETWEEN 1 AND 10485760),
  "enviadoPorId" TEXT REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "enviadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls("tarefaId", "subtarefaId") = 1)
);

CREATE INDEX "anexos_apoio_conclusao_tarefaId_idx" ON "anexos_apoio_conclusao"("tarefaId");
CREATE INDEX "anexos_apoio_conclusao_subtarefaId_idx" ON "anexos_apoio_conclusao"("subtarefaId");
CREATE INDEX "anexos_apoio_conclusao_solicitacaoId_idx" ON "anexos_apoio_conclusao"("solicitacaoId");
CREATE INDEX "anexos_apoio_conclusao_enviadoPorId_enviadoEm_idx" ON "anexos_apoio_conclusao"("enviadoPorId", "enviadoEm");

ALTER TABLE "anexos_apoio_conclusao" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON "anexos_apoio_conclusao" TO multiplus_app;
CREATE POLICY anexos_apoio_select ON "anexos_apoio_conclusao" FOR SELECT TO multiplus_app USING (
  (app_current_perfil() = 'ADMIN' AND "solicitacaoId" IS NOT NULL)
  OR (
    app_current_perfil() = 'ADMIN_INTERNO' AND "enviadoPorId" = app_current_usuario_id()
    AND EXISTS (SELECT 1 FROM "usuarios" u WHERE u."id" = app_current_usuario_id() AND u."ativo" AND u."perfil" = 'ADMIN_INTERNO')
    AND (
      EXISTS (SELECT 1 FROM "tarefas" t WHERE t."id" = "anexos_apoio_conclusao"."tarefaId")
      OR EXISTS (SELECT 1 FROM "subtarefas" s WHERE s."id" = "anexos_apoio_conclusao"."subtarefaId")
    )
  )
);
CREATE POLICY anexos_apoio_delete ON "anexos_apoio_conclusao" FOR DELETE TO multiplus_app USING (
  app_current_perfil() = 'ADMIN_INTERNO' AND "enviadoPorId" = app_current_usuario_id() AND "solicitacaoId" IS NULL
);

-- Trava o mesmo item que solicitar_conclusao, inclusive durante uploads simultâneos.
CREATE FUNCTION validar_item_do_anexo_apoio(p_tipo TEXT, p_item_id TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  autor TEXT := app_current_usuario_id();
  pessoa TEXT;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO' THEN
    RAISE EXCEPTION 'ANEXO: Sem permissão para anexar arquivos a este item.';
  END IF;
  SELECT u."pessoaEnvolvidaId" INTO pessoa FROM "usuarios" u
  WHERE u."id" = autor AND u."ativo" AND u."perfil" = 'ADMIN_INTERNO';
  IF NOT FOUND THEN RAISE EXCEPTION 'ANEXO: Sem permissão para anexar arquivos a este item.'; END IF;
  IF p_tipo = 'TAREFA' THEN
    PERFORM 1 FROM "tarefas" t
    WHERE t."id" = p_item_id AND t."ativo" AND t."status" NOT IN ('Concluído', 'Cancelado')
      AND NOT t."comprovanteExigido" AND cliente_do_projeto_esta_ativo(t."projetoId")
      AND (interno_atribuido_ao_projeto(t."projetoId") OR colaborador_tem_subtarefa_na_tarefa(t."id"))
      AND (t."responsavelUsuarioId" = autor OR t."responsavelId" = pessoa)
    FOR UPDATE OF t;
  ELSIF p_tipo = 'SUBTAREFA' THEN
    PERFORM 1 FROM "subtarefas" s JOIN "tarefas" t ON t."id" = s."tarefaId"
    WHERE s."id" = p_item_id AND s."ativo" AND s."status" IN ('A_INICIAR', 'EM_ANDAMENTO')
      AND t."ativo"
      AND NOT s."comprovanteExigido" AND cliente_do_projeto_esta_ativo(t."projetoId")
      AND (s."atribuidoAUsuarioId" = autor OR s."atribuidoAId" = pessoa)
    FOR UPDATE OF s;
  ELSE
    RAISE EXCEPTION 'ANEXO: Tipo de item inválido.';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'ANEXO: Sem permissão para anexar arquivos a este item.'; END IF;
END;
$$;

CREATE FUNCTION registrar_anexo_apoio(p_tipo TEXT, p_item_id TEXT, p_chave TEXT, p_nome TEXT, p_mime TEXT, p_tamanho INTEGER)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  novo_id TEXT := 'apoio-' || gen_random_uuid()::text;
  tarefa_id TEXT := CASE WHEN p_tipo = 'TAREFA' THEN p_item_id END;
  subtarefa_id TEXT := CASE WHEN p_tipo = 'SUBTAREFA' THEN p_item_id END;
BEGIN
  PERFORM validar_item_do_anexo_apoio(p_tipo, p_item_id);
  IF EXISTS (SELECT 1 FROM "solicitacoes_conclusao" s WHERE s."status" = 'PENDENTE'
             AND (s."tarefaId" = tarefa_id OR s."subtarefaId" = subtarefa_id)) THEN
    RAISE EXCEPTION 'ANEXO: Este item já tem um pedido aguardando confirmação.';
  END IF;
  IF (SELECT count(*) FROM "anexos_apoio_conclusao" a WHERE a."solicitacaoId" IS NULL
      AND a."enviadoPorId" = app_current_usuario_id()
      AND (a."tarefaId" = tarefa_id OR a."subtarefaId" = subtarefa_id)) >= 5 THEN
    RAISE EXCEPTION 'ANEXO: O pedido aceita até cinco anexos de apoio.';
  END IF;
  INSERT INTO "anexos_apoio_conclusao" ("id", "tarefaId", "subtarefaId", "chave", "nomeOriginal", "tipo", "tamanhoBytes", "enviadoPorId")
  VALUES (novo_id, tarefa_id, subtarefa_id, p_chave, p_nome, p_mime, p_tamanho, app_current_usuario_id());
  RETURN novo_id;
END;
$$;

CREATE FUNCTION solicitar_conclusao_com_apoio(p_tipo TEXT, p_item_id TEXT, p_observacao TEXT, p_anexos TEXT[])
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  novo_id TEXT;
  vinculados INTEGER;
BEGIN
  IF p_anexos IS NULL OR cardinality(p_anexos) NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'ANEXO: Informe de um a cinco anexos de apoio.';
  END IF;
  PERFORM validar_item_do_anexo_apoio(p_tipo, p_item_id);
  novo_id := solicitar_conclusao(p_tipo, p_item_id, p_observacao);
  UPDATE "anexos_apoio_conclusao" a SET "solicitacaoId" = novo_id
  WHERE a."id" = ANY(p_anexos) AND a."solicitacaoId" IS NULL AND a."enviadoPorId" = app_current_usuario_id()
    AND ((p_tipo = 'TAREFA' AND a."tarefaId" = p_item_id) OR (p_tipo = 'SUBTAREFA' AND a."subtarefaId" = p_item_id));
  GET DIAGNOSTICS vinculados = ROW_COUNT;
  IF vinculados <> cardinality(p_anexos) THEN
    RAISE EXCEPTION 'ANEXO: Um anexo selecionado não está disponível neste item.';
  END IF;
  RETURN novo_id;
END;
$$;

CREATE FUNCTION limpar_rascunhos_anexo_apoio() RETURNS TABLE ("chave" TEXT)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM "anexos_apoio_conclusao" a
  WHERE app_current_perfil() = 'ADMIN_INTERNO'
    AND a."enviadoPorId" = app_current_usuario_id() AND a."solicitacaoId" IS NULL
    AND a."enviadoEm" < CURRENT_TIMESTAMP - INTERVAL '1 day'
  RETURNING a."chave"
$$;

REVOKE EXECUTE ON FUNCTION validar_item_do_anexo_apoio(TEXT, TEXT),
  registrar_anexo_apoio(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER),
  solicitar_conclusao_com_apoio(TEXT, TEXT, TEXT, TEXT[]), limpar_rascunhos_anexo_apoio() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION registrar_anexo_apoio(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER),
  solicitar_conclusao_com_apoio(TEXT, TEXT, TEXT, TEXT[]), limpar_rascunhos_anexo_apoio() TO multiplus_app;
