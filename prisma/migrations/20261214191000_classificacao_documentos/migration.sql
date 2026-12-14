BEGIN;

CREATE TYPE "ClassificacaoDocumento" AS ENUM ('PENDENTE', 'OPERACIONAL', 'COMERCIAL');
ALTER TABLE documentos ADD COLUMN classificacao "ClassificacaoDocumento" NOT NULL DEFAULT 'PENDENTE';

-- Complementa o escopo já definido pela política permissiva, inclusive nas leituras de histórico.
CREATE POLICY documentos_classificados ON documentos AS RESTRICTIVE FOR SELECT
  USING (app_current_perfil() = 'ADMIN' OR classificacao = 'OPERACIONAL');

CREATE OR REPLACE FUNCTION ultima_atualizacao_portal(p_projeto_id TEXT)
RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM "projetos" p
    WHERE p."id" = p_projeto_id AND p."ativo" AND cliente_esta_ativo(p."clienteId")
      AND (
        (app_current_perfil() = 'ADMIN' AND true)
        OR (app_current_perfil() = 'CLIENTE' AND p."clienteId" = (SELECT u."clienteId" FROM "usuarios" u WHERE u."id" = app_current_usuario_id()))
      )
  ) THEN (
    SELECT MAX(atividade."em") FROM (
      SELECT p."atualizadoEm" AS "em" FROM "projetos" p WHERE p."id" = p_projeto_id AND p."ativo"
      UNION ALL
      SELECT t."atualizadoEm" FROM "tarefas" t WHERE t."projetoId" = p_projeto_id AND t."ativo"
      UNION ALL
      SELECT s."atualizadoEm" FROM "subtarefas" s JOIN "tarefas" t ON t."id" = s."tarefaId"
        WHERE t."projetoId" = p_projeto_id AND t."ativo" AND s."ativo"
      UNION ALL
      SELECT c."criadoEm" FROM "comentarios" c
        WHERE c."projetoId" = p_projeto_id
          OR c."tarefaId" IN (SELECT t."id" FROM "tarefas" t WHERE t."projetoId" = p_projeto_id AND t."ativo")
          OR c."subtarefaId" IN (
            SELECT s."id" FROM "subtarefas" s JOIN "tarefas" t ON t."id" = s."tarefaId"
            WHERE t."projetoId" = p_projeto_id AND t."ativo" AND s."ativo"
          )
      UNION ALL
      SELECT d."atualizadoEm" FROM "documentos" d
        WHERE d."ativo" AND d.classificacao = 'OPERACIONAL' AND d."tarefaId" IS NULL AND (d."projetoId" = p_projeto_id OR (d."projetoId" IS NULL AND d."clienteId" = (
          SELECT p."clienteId" FROM "projetos" p WHERE p."id" = p_projeto_id
        )))
    ) atividade
  ) ELSE NULL END;
$$;

CREATE OR REPLACE FUNCTION atualizacoes_portal(p_projeto_id TEXT, p_limite INT)
RETURNS TABLE (tipo TEXT, em TIMESTAMP(3), titulo TEXT, autor TEXT, texto TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.tipo, a.em, a.titulo, a.autor, a.texto FROM (
    SELECT 'ETAPA'::text AS tipo, data_conclusao_tarefa(t."id") AS em, t."nome" AS titulo,
      NULL::text AS autor, NULL::text AS texto, t."id" AS chave
    FROM "tarefas" t
    WHERE t."projetoId" = p_projeto_id AND t."ativo" AND t."status" = 'Concluído'
    UNION ALL
    SELECT 'PROJETO', h."criadoEm", h."depois", NULL, NULL, h."id"
    FROM "historico_itens" h
    WHERE h."projetoId" = p_projeto_id AND h."evento" = 'STATUS' AND h."depois" IS NOT NULL
    UNION ALL
    SELECT 'DOCUMENTO', d."criadoEm", d."nome", NULL, NULL, d."id"
    FROM "documentos" d
    WHERE d."projetoId" = p_projeto_id AND d."ativo" AND d.classificacao = 'OPERACIONAL' AND d."tarefaId" IS NULL
    UNION ALL
    SELECT 'COMENTARIO', c."criadoEm", NULL, u."nome", c."texto", c."id"
    FROM "comentarios" c
    JOIN "usuarios" u ON u."id" = c."autorId"
    LEFT JOIN "tarefas" t ON t."id" = c."tarefaId"
    WHERE c."visivelCliente" AND c."subtarefaId" IS NULL
      AND (c."projetoId" = p_projeto_id OR (t."projetoId" = p_projeto_id AND t."ativo"))
  ) a
  WHERE a.em IS NOT NULL AND projeto_do_cliente_da_sessao(p_projeto_id)
  ORDER BY a.em DESC, a.chave DESC
  LIMIT GREATEST(LEAST(COALESCE(p_limite, 50), 200), 1);
$$;

CREATE OR REPLACE FUNCTION ultimas_atualizacoes_portal(p_projeto_ids TEXT[])
RETURNS TABLE (projeto_id TEXT, em TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH escopo AS MATERIALIZED (
    SELECT p."id", p."clienteId", p."atualizadoEm"
    FROM "projetos" p
    WHERE p."id" = ANY(p_projeto_ids) AND p."ativo" AND cliente_esta_ativo(p."clienteId")
      AND (
        (app_current_perfil() = 'ADMIN' AND true)
        OR (app_current_perfil() = 'CLIENTE' AND p."clienteId" = (SELECT u."clienteId" FROM "usuarios" u WHERE u."id" = app_current_usuario_id()))
      )
  ),
  tarefas_escopo AS MATERIALIZED (
    SELECT t."id", t."projetoId", t."atualizadoEm"
    FROM "tarefas" t JOIN escopo e ON e."id" = t."projetoId"
    WHERE t."ativo"
  ),
  subtarefas_escopo AS MATERIALIZED (
    SELECT s."id", t."projetoId", s."atualizadoEm"
    FROM "subtarefas" s JOIN tarefas_escopo t ON t."id" = s."tarefaId"
    WHERE s."ativo"
  )
  SELECT e."id", MAX(atividade."em")::timestamptz
  FROM escopo e
  LEFT JOIN (
    SELECT e."id" AS projeto_id, e."atualizadoEm" AS "em" FROM escopo e
    UNION ALL
    SELECT t."projetoId", t."atualizadoEm" FROM tarefas_escopo t
    UNION ALL
    SELECT s."projetoId", s."atualizadoEm" FROM subtarefas_escopo s
    UNION ALL
    SELECT c."projetoId", c."criadoEm" FROM "comentarios" c JOIN escopo e ON e."id" = c."projetoId"
    UNION ALL
    SELECT t."projetoId", c."criadoEm" FROM "comentarios" c JOIN tarefas_escopo t ON t."id" = c."tarefaId"
    UNION ALL
    SELECT s."projetoId", c."criadoEm" FROM "comentarios" c JOIN subtarefas_escopo s ON s."id" = c."subtarefaId"
    UNION ALL
    SELECT d."projetoId", d."atualizadoEm" FROM "documentos" d JOIN escopo e ON e."id" = d."projetoId"
      WHERE d."ativo" AND d.classificacao = 'OPERACIONAL' AND d."tarefaId" IS NULL
    UNION ALL
    SELECT e."id", d."atualizadoEm" FROM "documentos" d JOIN escopo e ON d."projetoId" IS NULL AND d."clienteId" = e."clienteId"
      WHERE d."ativo" AND d.classificacao = 'OPERACIONAL' AND d."tarefaId" IS NULL
  ) atividade ON atividade.projeto_id = e."id"
  GROUP BY e."id";
$$;

CREATE OR REPLACE FUNCTION atualizacoes_portal_lote(p_projeto_ids TEXT[], p_limite INT)
RETURNS TABLE (projeto_id TEXT, tipo TEXT, em TIMESTAMP(3), titulo TEXT, autor TEXT, texto TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH escopo AS MATERIALIZED (
    SELECT p."id" FROM "projetos" p
    WHERE p."id" = ANY(p_projeto_ids) AND projeto_do_cliente_da_sessao(p."id")
  ),
  fontes AS (
    SELECT t."projetoId" AS projeto_id, 'ETAPA'::text AS tipo, data_conclusao_tarefa(t."id") AS em, t."nome" AS titulo,
      NULL::text AS autor, NULL::text AS texto, t."id" AS chave
    FROM "tarefas" t JOIN escopo e ON e."id" = t."projetoId"
    WHERE t."ativo" AND t."status" = 'Concluído'
    UNION ALL
    SELECT h."projetoId", 'PROJETO', h."criadoEm", h."depois", NULL, NULL, h."id"
    FROM "historico_itens" h JOIN escopo e ON e."id" = h."projetoId"
    WHERE h."evento" = 'STATUS' AND h."depois" IS NOT NULL
    UNION ALL
    SELECT d."projetoId", 'DOCUMENTO', d."criadoEm", d."nome", NULL, NULL, d."id"
    FROM "documentos" d JOIN escopo e ON e."id" = d."projetoId"
    WHERE d."ativo" AND d.classificacao = 'OPERACIONAL' AND d."tarefaId" IS NULL
    UNION ALL
    SELECT e."id", 'COMENTARIO', c."criadoEm", NULL, u."nome", c."texto", c."id"
    FROM "comentarios" c
    JOIN "usuarios" u ON u."id" = c."autorId"
    LEFT JOIN "tarefas" t ON t."id" = c."tarefaId"
    JOIN escopo e ON c."projetoId" = e."id" OR (t."projetoId" = e."id" AND t."ativo")
    WHERE c."visivelCliente" AND c."subtarefaId" IS NULL
  ),
  numeradas AS (
    SELECT f.*, ROW_NUMBER() OVER (PARTITION BY f.projeto_id ORDER BY f.em DESC, f.chave DESC) AS posicao
    FROM fontes f
    WHERE f.em IS NOT NULL
  )
  SELECT n.projeto_id, n.tipo, n.em, n.titulo, n.autor, n.texto
  FROM numeradas n
  WHERE n.posicao <= GREATEST(LEAST(COALESCE(p_limite, 50), 200), 1)
  ORDER BY n.projeto_id, n.posicao;
$$;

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
      INSERT INTO "documentos" ("id", "clienteId", "projetoId", "tarefaId", "nome", "link", "classificacao", "ativo", "criadoEm", "atualizadoEm")
      SELECT md5(random()::text || clock_timestamp()::text || d."id" || id_proxima), d."clienteId", d."projetoId", id_proxima, d."nome", d."link", d."classificacao", true, d."criadoEm", CURRENT_TIMESTAMP
      FROM "documentos" d WHERE d."tarefaId" = atual."id" AND d."ativo";
    END IF;
  END IF;
  tarefa_id := atual."id"; proxima_id := id_proxima; RETURN NEXT;
END;
$$;

-- O chamador informa apenas o projeto, o nome e o link. A mesma operação obtém o cliente e verifica a atribuição.
CREATE FUNCTION adicionar_documento_operacional(p_projeto TEXT, p_nome TEXT, p_link TEXT) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  novo_id TEXT := gen_random_uuid()::text;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO'
     OR NOT interno_atribuido_ao_projeto(p_projeto) THEN
    RAISE EXCEPTION 'Sem permissão para adicionar documento a este projeto.';
  END IF;
  IF p_nome IS NULL OR char_length(btrim(p_nome)) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Informe o nome do documento, com até 200 caracteres.';
  END IF;
  IF p_link IS NULL OR p_link !~ '^https://(drive|docs)[.]google[.]com/' OR p_link ~ '[[:space:][:cntrl:]]' OR strpos(p_link, chr(92)) > 0 THEN
    RAISE EXCEPTION 'Informe um link HTTPS do Google Drive ou dos editores Google.';
  END IF;

  INSERT INTO documentos (id, "clienteId", "projetoId", nome, link, classificacao, "atualizadoEm")
  SELECT novo_id, c.id, p.id, btrim(p_nome), p_link, 'OPERACIONAL', CURRENT_TIMESTAMP
    FROM projetos p JOIN clientes c ON c.id = p."clienteId" AND c.ativo
    JOIN atribuicoes a ON a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p.id
    JOIN usuarios u ON u.id = a."usuarioId" AND u.ativo AND u.perfil = 'ADMIN_INTERNO'
    WHERE p.id = p_projeto AND p.ativo AND u.id = app_current_usuario_id()
    FOR SHARE OF p, c, a, u;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para adicionar documento a este projeto.'; END IF;
  RETURN novo_id;
END;
$$;
REVOKE ALL ON FUNCTION adicionar_documento_operacional(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adicionar_documento_operacional(TEXT, TEXT, TEXT) TO multiplus_app;

COMMIT;
