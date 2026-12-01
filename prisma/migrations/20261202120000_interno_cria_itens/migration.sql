-- Fase 3b-1: o colaborador interno cria tarefa, subtarefa e duplica tarefa nos projetos atribuídos a ele.
-- Análise aprovada em docs/analises/fase3b-escrita-do-colaborador-interno.md. Esta migration abre só a criação:
-- a edição, a troca de status e o cancelamento entram nas entregas 3b-2 e 3b-3.

BEGIN;

-- O interno está atribuído ao projeto (atribuição PROJETO) e o projeto e o cliente estão ativos.
CREATE FUNCTION interno_atribuido_ao_projeto(p_projeto_id TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_current_perfil() = 'ADMIN_INTERNO' AND EXISTS (
    SELECT 1
    FROM "projetos" p
    JOIN "atribuicoes" a ON a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p."id" AND a."usuarioId" = app_current_usuario_id()
    WHERE p."id" = p_projeto_id AND p."ativo" AND cliente_do_projeto_esta_ativo(p."id")
  )
$$;

-- Quem pode ser responsável por um item do projeto: um interno atribuído ao projeto, um externo que já trabalha nele (tem
-- atribuição em tarefa ou subtarefa do projeto) ou uma pessoa envolvida do cliente do projeto. A administração não entra
-- nesta lista. Informe só um dos dois; sem nenhum, o item fica sem responsável (válido).
CREATE FUNCTION responsavel_valido_no_projeto(p_projeto_id TEXT, p_usuario_id TEXT, p_pessoa_id TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_usuario_id IS NOT NULL AND p_pessoa_id IS NOT NULL THEN false
    WHEN p_usuario_id IS NOT NULL THEN EXISTS (
      SELECT 1 FROM "usuarios" u
      WHERE u."id" = p_usuario_id AND u."ativo" AND (
        (u."perfil" = 'ADMIN_INTERNO' AND EXISTS (
          SELECT 1 FROM "atribuicoes" a
          WHERE a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p_projeto_id AND a."usuarioId" = u."id"
        ))
        OR (u."perfil" = 'ADMIN_EXTERNO' AND (
          EXISTS (
            SELECT 1 FROM "atribuicoes" a JOIN "tarefas" t ON t."id" = a."entidadeId"
            WHERE a."entidadeTipo" = 'TAREFA' AND a."usuarioId" = u."id" AND t."projetoId" = p_projeto_id
          )
          OR EXISTS (
            SELECT 1 FROM "subtarefas" s JOIN "tarefas" t ON t."id" = s."tarefaId"
            WHERE s."atribuidoAUsuarioId" = u."id" AND t."projetoId" = p_projeto_id
          )
        ))
      )
    )
    WHEN p_pessoa_id IS NOT NULL THEN EXISTS (
      SELECT 1 FROM "pessoas_envolvidas" pe JOIN "projetos" p ON p."clienteId" = pe."clienteId"
      WHERE pe."id" = p_pessoa_id AND pe."ativo" AND p."id" = p_projeto_id
    )
    ELSE true
  END
$$;

-- A lista que alimenta o seletor de responsável do interno: só nome e se é externo, e só de quem passa na regra acima.
CREATE FUNCTION listar_responsaveis_do_projeto(p_projeto_id TEXT)
RETURNS TABLE (usuario_id TEXT, nome TEXT, externo BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u."id", u."nome", u."perfil" = 'ADMIN_EXTERNO'
  FROM "usuarios" u
  WHERE u."perfil" IN ('ADMIN_INTERNO', 'ADMIN_EXTERNO')
    AND (app_current_perfil() = 'ADMIN' OR interno_atribuido_ao_projeto(p_projeto_id))
    AND responsavel_valido_no_projeto(p_projeto_id, u."id", NULL)
  ORDER BY u."nome", u."id"
$$;

-- Histórico do item: só inserção, escrita pelas funções abaixo, leitura da administração e do interno do projeto.
CREATE TABLE "historico_itens" (
  "id" TEXT PRIMARY KEY,
  "tarefaId" TEXT REFERENCES "tarefas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "subtarefaId" TEXT REFERENCES "subtarefas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "evento" TEXT NOT NULL CHECK ("evento" IN ('CRIADO', 'DUPLICADO', 'EDITADO', 'STATUS', 'PRAZO', 'RESPONSAVEL', 'CANCELADO')),
  "autorId" TEXT REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "autorNome" TEXT NOT NULL,
  "antes" TEXT CHECK (char_length("antes") <= 500),
  "depois" TEXT CHECK (char_length("depois") <= 500),
  "motivo" TEXT CHECK (char_length("motivo") <= 1000),
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls("tarefaId", "subtarefaId") = 1)
);

CREATE INDEX "historico_itens_tarefaId_criadoEm_idx" ON "historico_itens"("tarefaId", "criadoEm");
CREATE INDEX "historico_itens_subtarefaId_criadoEm_idx" ON "historico_itens"("subtarefaId", "criadoEm");

ALTER TABLE "historico_itens" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "historico_itens" FROM multiplus_app;
GRANT SELECT ON "historico_itens" TO multiplus_app;

CREATE FUNCTION historico_itens_imutavel() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Histórico imutável.';
END;
$$;
CREATE TRIGGER historico_itens_imutavel BEFORE UPDATE ON "historico_itens"
FOR EACH ROW EXECUTE FUNCTION historico_itens_imutavel();
REVOKE ALL ON FUNCTION historico_itens_imutavel() FROM PUBLIC;

CREATE POLICY historico_itens_select ON "historico_itens" FOR SELECT TO multiplus_app USING (
  app_current_perfil() = 'ADMIN' OR interno_atribuido_ao_item_do_comprovante("tarefaId", "subtarefaId")
);

-- Escrita interna, sem GRANT: o autor vem sempre da sessão, nunca do chamador.
CREATE FUNCTION inserir_historico_item(p_tipo TEXT, p_id TEXT, p_evento TEXT, p_antes TEXT, p_depois TEXT, p_motivo TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  autor_nome TEXT;
BEGIN
  SELECT "nome" INTO autor_nome FROM "usuarios" WHERE "id" = app_current_usuario_id();
  IF autor_nome IS NULL THEN RAISE EXCEPTION 'Sem permissão para registrar o histórico.'; END IF;
  INSERT INTO "historico_itens" ("id", "tarefaId", "subtarefaId", "evento", "autorId", "autorNome", "antes", "depois", "motivo")
  VALUES (
    gen_random_uuid()::text,
    CASE WHEN p_tipo = 'TAREFA' THEN p_id END,
    CASE WHEN p_tipo = 'SUBTAREFA' THEN p_id END,
    p_evento, app_current_usuario_id(), autor_nome,
    left(p_antes, 500), left(p_depois, 500), left(p_motivo, 1000)
  );
END;
$$;
REVOKE ALL ON FUNCTION inserir_historico_item(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

CREATE FUNCTION registrar_historico_item(p_tipo TEXT, p_id TEXT, p_evento TEXT, p_antes TEXT, p_depois TEXT, p_motivo TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_tipo NOT IN ('TAREFA', 'SUBTAREFA') THEN RAISE EXCEPTION 'Informe um item válido.'; END IF;
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN' AND NOT (
    app_current_perfil() = 'ADMIN_INTERNO' AND interno_atribuido_ao_item_do_comprovante(
      CASE WHEN p_tipo = 'TAREFA' THEN p_id END, CASE WHEN p_tipo = 'SUBTAREFA' THEN p_id END)
  ) THEN
    RAISE EXCEPTION 'Sem permissão para registrar o histórico deste item.';
  END IF;
  PERFORM inserir_historico_item(p_tipo, p_id, p_evento, p_antes, p_depois, p_motivo);
END;
$$;
REVOKE ALL ON FUNCTION registrar_historico_item(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

-- Dá ao responsável o acesso à tarefa (atribuição TAREFA), derivado só do que a tarefa já guarda: o usuário responsável e,
-- quando a pessoa envolvida tem acesso, a conta vinculada a ela. Nenhum id vem do chamador além da tarefa. Devolve as contas
-- responsáveis (para a aplicação avisar quem recebeu a tarefa).
CREATE FUNCTION aplicar_atribuicoes_da_tarefa(p_tarefa_id TEXT) RETURNS TABLE (usuario_id TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH contas AS (
    SELECT t."responsavelUsuarioId" AS "uid" FROM "tarefas" t
    WHERE t."id" = p_tarefa_id AND t."responsavelUsuarioId" IS NOT NULL
    UNION
    SELECT u."id" FROM "tarefas" t
    JOIN "pessoas_envolvidas" pe ON pe."id" = t."responsavelId" AND pe."temAcesso"
    JOIN "usuarios" u ON u."pessoaEnvolvidaId" = pe."id"
    WHERE t."id" = p_tarefa_id
  ), novas AS (
    INSERT INTO "atribuicoes" ("id", "usuarioId", "entidadeTipo", "entidadeId")
    SELECT gen_random_uuid()::text, c."uid", 'TAREFA'::"EntidadeTipo", p_tarefa_id FROM contas c
    ON CONFLICT ("usuarioId", "entidadeTipo", "entidadeId") DO NOTHING
  )
  SELECT c."uid" FROM contas c;
END;
$$;
REVOKE ALL ON FUNCTION aplicar_atribuicoes_da_tarefa(TEXT) FROM PUBLIC;

CREATE FUNCTION sincronizar_atribuicoes_da_tarefa(p_tarefa_id TEXT) RETURNS TABLE (usuario_id TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN' AND NOT interno_atribuido_ao_item_do_comprovante(p_tarefa_id, NULL) THEN
    RAISE EXCEPTION 'Sem permissão para atribuir esta tarefa.';
  END IF;
  RETURN QUERY SELECT * FROM aplicar_atribuicoes_da_tarefa(p_tarefa_id);
END;
$$;
REVOKE ALL ON FUNCTION sincronizar_atribuicoes_da_tarefa(TEXT) FROM PUBLIC;

-- Duplica uma tarefa (e as subtarefas não canceladas) dentro do mesmo projeto. Copia nome (editável), descrição, o que a
-- administração configurou (comprovante exigido, instruções, liberação de subtarefa) e as etiquetas; não copia
-- recorrência, datas das subtarefas, responsáveis das subtarefas nem envios. A tarefa nasce "A iniciar".
CREATE FUNCTION duplicar_tarefa_pelo_interno(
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
  SELECT gen_random_uuid()::text, nova_id, s."titulo", s."descricao", s."etiquetas", 'EM_ANDAMENTO'::"StatusSubtarefa",
    s."comprovanteExigido", s."comprovanteQuantidade", s."comprovanteInstrucoes", s."comprovanteExemploChave", CURRENT_TIMESTAMP
  FROM "subtarefas" s
  WHERE s."tarefaId" = p_tarefa_id AND s."ativo" AND s."status" <> 'CANCELADO'
  ORDER BY s."numeroLocal";

  PERFORM * FROM aplicar_atribuicoes_da_tarefa(nova_id);
  PERFORM inserir_historico_item('TAREFA', nova_id, 'DUPLICADO', origem."nome", nome_novo, NULL);
  RETURN nova_id;
END;
$$;
REVOKE ALL ON FUNCTION duplicar_tarefa_pelo_interno(TEXT, TEXT, TIMESTAMP, TEXT, TEXT) FROM PUBLIC;

-- Criação pelo interno: tarefa simples (sem recorrência nem comprovante exigido) nos projetos dele, com responsável do projeto.
DROP POLICY tarefas_insert ON "tarefas";
CREATE POLICY tarefas_insert ON "tarefas" FOR INSERT WITH CHECK (
  "criadoPorId" = app_current_usuario_id()
  AND (
    (app_current_perfil() = 'ADMIN' AND cliente_do_projeto_esta_ativo("projetoId"))
    OR (
      app_current_perfil() = 'ADMIN_INTERNO'
      AND interno_atribuido_ao_projeto("projetoId")
      AND "ativo"
      AND "prazo" IS NOT NULL
      AND "status"::text NOT IN ('Concluído', 'Cancelado')
      AND "periodicidade" IS NULL AND "diaSemana" IS NULL AND "serieId" IS NULL AND "serieEncerradaEm" IS NULL AND "diasAntecedencia" IS NULL
      AND NOT "colaboradorPodeCriarSubtarefas"
      AND NOT "comprovanteExigido" AND "comprovanteQuantidade" IS NULL AND cardinality("comprovanteInstrucoes") = 0 AND "comprovanteExemploChave" IS NULL
      AND responsavel_valido_no_projeto("projetoId", "responsavelUsuarioId", "responsavelId")
    )
  )
);

-- Subtarefa pelo interno: em qualquer tarefa aberta dos projetos dele, sem a liberação por tarefa, com responsável do projeto.
-- O ramo anterior (colaborador responsável pela tarefa, com a liberação marcada) continua valendo.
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
      AND "status"::text = 'EM_ANDAMENTO'
      AND NOT "comprovanteExigido" AND "comprovanteQuantidade" IS NULL AND cardinality("comprovanteInstrucoes") = 0 AND "comprovanteExemploChave" IS NULL
    )
  )
);

GRANT EXECUTE ON FUNCTION interno_atribuido_ao_projeto(TEXT) TO multiplus_app;
GRANT EXECUTE ON FUNCTION responsavel_valido_no_projeto(TEXT, TEXT, TEXT) TO multiplus_app;
GRANT EXECUTE ON FUNCTION listar_responsaveis_do_projeto(TEXT) TO multiplus_app;
GRANT EXECUTE ON FUNCTION registrar_historico_item(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO multiplus_app;
GRANT EXECUTE ON FUNCTION sincronizar_atribuicoes_da_tarefa(TEXT) TO multiplus_app;
GRANT EXECUTE ON FUNCTION duplicar_tarefa_pelo_interno(TEXT, TEXT, TIMESTAMP, TEXT, TEXT) TO multiplus_app;
REVOKE ALL ON FUNCTION interno_atribuido_ao_projeto(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION responsavel_valido_no_projeto(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION listar_responsaveis_do_projeto(TEXT) FROM PUBLIC;

COMMIT;
