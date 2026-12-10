-- Detalhe da tarefa como no protótipo 05-tarefa: documentos de apoio da tarefa e "Duplicar tarefa" pela administração.
-- Análise aprovada em 2026-12-10: docs/analises/tarefa-documentos-e-duplicar.md (itens 1 a 3).
--
--  1. documentos ganha tarefaId (opcional, FK para tarefas, ON DELETE SET NULL). O documento da tarefa continua com o
--     clienteId e o projetoId da tarefa, então quem já lê os documentos do cliente continua lendo, e a escrita continua
--     só da administração (documentos_write não muda).
--  2. documentos_select (corpo de 20261002100000_area_exclusiva_cliente_sprint6): só o ramo do CLIENTE muda, para
--     não enxergar documentos de tarefa (tabela de permissões da análise: "Cliente: não lê"). Sem isso, o documento da
--     tarefa, que tem projetoId, apareceria no portal junto dos documentos do projeto.
--  3. concluir_tarefa (corpo de 20261203170000_subtarefa_a_iniciar): a próxima ocorrência da série leva os documentos
--     ativos da tarefa (decisão 2 da análise).
--  4. duplicar_tarefa: a administração duplica qualquer tarefa ativa de cliente ativo; o interno continua só na tarefa
--     de projeto atribuído. Mesmo corpo de duplicar_tarefa_pelo_interno (20261203170000_subtarefa_a_iniciar), que
--     passa a delegar para ela mantendo a recusa a quem não é ADMIN_INTERNO. A duplicação não leva os documentos.

BEGIN;

-- 1. Vínculo do documento com a tarefa.
ALTER TABLE "documentos" ADD COLUMN "tarefaId" TEXT;
ALTER TABLE "documentos"
  ADD CONSTRAINT "documentos_tarefaId_fkey"
  FOREIGN KEY ("tarefaId") REFERENCES "tarefas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "documentos_tarefaId_idx" ON "documentos"("tarefaId");

-- 2. Leitura: o cliente não lê documento de tarefa; os demais ramos ficam como estavam.
DROP POLICY documentos_select ON "documentos";
CREATE POLICY documentos_select ON "documentos" FOR SELECT USING (
  (app_current_perfil() = 'ADMIN' OR ("ativo" AND cliente_esta_ativo("clienteId")))
  AND (
    app_current_perfil() = 'ADMIN'
    OR (
      app_current_perfil() = 'CLIENTE'
      AND "tarefaId" IS NULL
      AND "clienteId" = (SELECT "clienteId" FROM "usuarios" WHERE "id" = app_current_usuario_id())
      AND ("projetoId" IS NULL OR EXISTS (
        SELECT 1 FROM "projetos" p
        WHERE p."id" = "documentos"."projetoId" AND p."ativo"
          AND p."clienteId" = (SELECT "clienteId" FROM "usuarios" WHERE "id" = app_current_usuario_id())
      ))
    )
    OR (
      app_current_perfil() = 'ADMIN_INTERNO'
      AND EXISTS (
        SELECT 1 FROM "projetos" p
        JOIN "atribuicoes" a ON a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p."id"
        WHERE p."clienteId" = "documentos"."clienteId" AND a."usuarioId" = app_current_usuario_id()
      )
    )
    OR (
      app_current_perfil() = 'ADMIN_EXTERNO'
      AND EXISTS (
        SELECT 1 FROM "tarefas" t
        JOIN "projetos" p ON p."id" = t."projetoId"
        JOIN "atribuicoes" a ON a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = t."id"
        WHERE p."clienteId" = "documentos"."clienteId" AND a."usuarioId" = app_current_usuario_id()
      )
    )
  )
);

-- 3. Próxima ocorrência da recorrência leva os documentos da tarefa.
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
      -- Documentos de apoio (o modelo de planilha serve a todos os meses), na ordem em que foram cadastrados.
      INSERT INTO "documentos" ("id", "clienteId", "projetoId", "tarefaId", "nome", "link", "ativo", "criadoEm", "atualizadoEm")
      SELECT md5(random()::text || clock_timestamp()::text || d."id" || id_proxima), d."clienteId", d."projetoId", id_proxima, d."nome", d."link", true, d."criadoEm", CURRENT_TIMESTAMP
      FROM "documentos" d WHERE d."tarefaId" = atual."id" AND d."ativo";
    END IF;
  END IF;
  tarefa_id := atual."id"; proxima_id := id_proxima; RETURN NEXT;
END;
$$;

-- 4. Duplicar tarefa: administração em qualquer tarefa ativa, interno só na de projeto atribuído.
CREATE FUNCTION duplicar_tarefa(
  p_tarefa_id TEXT, p_nome TEXT, p_prazo TIMESTAMP(3), p_responsavel_usuario_id TEXT, p_responsavel_pessoa_id TEXT
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  origem "tarefas"%ROWTYPE;
  nome_novo TEXT := btrim(COALESCE(p_nome, ''));
  nova_id TEXT := gen_random_uuid()::text;
  perfil TEXT := app_current_perfil();
BEGIN
  IF perfil IS DISTINCT FROM 'ADMIN'
     AND (perfil IS DISTINCT FROM 'ADMIN_INTERNO' OR NOT interno_atribuido_ao_item_do_comprovante(p_tarefa_id, NULL)) THEN
    RAISE EXCEPTION 'Sem permissão para duplicar esta tarefa.';
  END IF;
  SELECT * INTO origem FROM "tarefas" WHERE "id" = p_tarefa_id AND "ativo";
  IF NOT FOUND OR NOT cliente_do_projeto_esta_ativo(origem."projetoId") THEN
    RAISE EXCEPTION 'Sem permissão para duplicar esta tarefa.';
  END IF;
  IF char_length(nome_novo) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Informe o nome da tarefa, com até 200 caracteres.'; END IF;
  IF p_prazo IS NULL THEN RAISE EXCEPTION 'Informe um prazo válido.'; END IF;
  IF perfil = 'ADMIN' THEN
    -- Mesma regra da criação pela administração: pessoa do cliente do projeto ou conta ativa da equipe, nunca as duas;
    -- o externo de outra empresa é recusado também aqui.
    IF p_responsavel_usuario_id IS NOT NULL AND p_responsavel_pessoa_id IS NOT NULL THEN
      RAISE EXCEPTION 'Informe apenas um tipo de responsável.';
    END IF;
    IF p_responsavel_pessoa_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "pessoas_envolvidas" pe JOIN "projetos" p ON p."clienteId" = pe."clienteId"
      WHERE pe."id" = p_responsavel_pessoa_id AND pe."ativo" AND p."id" = origem."projetoId"
    ) THEN
      RAISE EXCEPTION 'A pessoa envolvida não pertence ao cliente deste projeto.';
    END IF;
    IF p_responsavel_usuario_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "usuarios" u
      WHERE u."id" = p_responsavel_usuario_id AND u."ativo" AND u."perfil" IN ('ADMIN', 'ADMIN_INTERNO', 'ADMIN_EXTERNO')
        AND NOT externo_de_outra_empresa(u."id", origem."projetoId")
    ) THEN
      RAISE EXCEPTION 'O responsável da equipe não está ativo ou não pode receber tarefas deste projeto.';
    END IF;
  ELSIF NOT responsavel_valido_no_projeto(origem."projetoId", p_responsavel_usuario_id, p_responsavel_pessoa_id) THEN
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
REVOKE ALL ON FUNCTION duplicar_tarefa(TEXT, TEXT, TIMESTAMP, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION duplicar_tarefa(TEXT, TEXT, TIMESTAMP, TEXT, TEXT) TO multiplus_app;

-- O caminho do interno continua com a mesma recusa a quem não é ADMIN_INTERNO e passa a usar a função acima.
CREATE OR REPLACE FUNCTION duplicar_tarefa_pelo_interno(
  p_tarefa_id TEXT, p_nome TEXT, p_prazo TIMESTAMP(3), p_responsavel_usuario_id TEXT, p_responsavel_pessoa_id TEXT
) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO' OR NOT interno_atribuido_ao_item_do_comprovante(p_tarefa_id, NULL) THEN
    RAISE EXCEPTION 'Sem permissão para duplicar esta tarefa.';
  END IF;
  RETURN duplicar_tarefa(p_tarefa_id, p_nome, p_prazo, p_responsavel_usuario_id, p_responsavel_pessoa_id);
END;
$$;

COMMIT;
