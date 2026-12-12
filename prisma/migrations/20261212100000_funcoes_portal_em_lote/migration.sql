-- Versões em lote das funções do portal do cliente: uma chamada por página em vez de uma por projeto ou por tarefa.
-- Cada função refaz, para cada id recebido, as mesmas checagens de projeto, cliente e sessão da versão escalar
-- correspondente e devolve as mesmas colunas, acrescidas do id do projeto ou da tarefa. Ids fora do escopo da sessão
-- não geram linha. As versões escalares continuam disponíveis.

-- Mesmo resultado de ultima_atualizacao_portal(TEXT) para cada projeto permitido.
CREATE FUNCTION ultimas_atualizacoes_portal(p_projeto_ids TEXT[])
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
      WHERE d."ativo"
    UNION ALL
    SELECT e."id", d."atualizadoEm" FROM "documentos" d JOIN escopo e ON d."projetoId" IS NULL AND d."clienteId" = e."clienteId"
      WHERE d."ativo"
  ) atividade ON atividade.projeto_id = e."id"
  GROUP BY e."id";
$$;
REVOKE ALL ON FUNCTION ultimas_atualizacoes_portal(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ultimas_atualizacoes_portal(TEXT[]) TO multiplus_app;

-- Mesmas linhas de etapas_portal(TEXT) para cada projeto permitido, agrupadas por projeto e na mesma ordem.
CREATE FUNCTION etapas_portal_lote(p_projeto_ids TEXT[])
RETURNS TABLE (
  projeto_id TEXT, id TEXT, nome TEXT, status TEXT, prazo TIMESTAMP(3), concluida_em TIMESTAMP(3),
  responsavel_externo BOOLEAN, responsavel_nome TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH escopo AS MATERIALIZED (
    SELECT p."id", p."clienteId" FROM "projetos" p
    WHERE p."id" = ANY(p_projeto_ids) AND projeto_do_cliente_da_sessao(p."id")
  )
  SELECT
    t."projetoId", t."id", t."nome", t."status"::text, t."prazo",
    CASE WHEN t."status" = 'Concluído' THEN data_conclusao_tarefa(t."id") END,
    (pe."id" IS NOT NULL OR pu."id" IS NOT NULL),
    COALESCE(pe."nome", u."nome")
  FROM "tarefas" t
  JOIN escopo p ON p."id" = t."projetoId"
  LEFT JOIN "pessoas_envolvidas" pe ON pe."id" = t."responsavelId" AND pe."ativo" AND pe."clienteId" = p."clienteId"
  LEFT JOIN "usuarios" u ON u."id" = t."responsavelUsuarioId" AND u."ativo"
  LEFT JOIN "pessoas_envolvidas" pu ON pu."id" = u."pessoaEnvolvidaId" AND u."perfil" = 'ADMIN_EXTERNO'
    AND pu."clienteId" = p."clienteId"
  WHERE t."ativo" AND t."status" <> 'Cancelado'
  ORDER BY t."projetoId", t."prazo" ASC NULLS LAST, t."criadoEm" ASC, t."id" ASC;
$$;
REVOKE ALL ON FUNCTION etapas_portal_lote(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION etapas_portal_lote(TEXT[]) TO multiplus_app;

-- Mesmas linhas de atualizacoes_portal(TEXT, INT) para cada projeto permitido: o limite vale por projeto.
CREATE FUNCTION atualizacoes_portal_lote(p_projeto_ids TEXT[], p_limite INT)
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
    WHERE d."ativo"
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
REVOKE ALL ON FUNCTION atualizacoes_portal_lote(TEXT[], INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION atualizacoes_portal_lote(TEXT[], INT) TO multiplus_app;

-- Mesmas contagens de contar_subtarefas_portal(TEXT); tarefa sem subtarefa contável não gera linha (contagem zero).
CREATE FUNCTION contar_subtarefas_portal_lote(p_tarefa_ids TEXT[])
RETURNS TABLE (tarefa_id TEXT, total INTEGER, concluidas INTEGER)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s."tarefaId",
         COUNT(s."id")::integer,
         COUNT(s."id") FILTER (WHERE s."status" = 'CONCLUIDO')::integer
  FROM "subtarefas" s
  JOIN "tarefas" t ON t."id" = s."tarefaId"
  JOIN "projetos" p ON p."id" = t."projetoId"
  JOIN "clientes" c ON c."id" = p."clienteId"
  WHERE s."tarefaId" = ANY(p_tarefa_ids)
    AND s."ativo" AND s."status" <> 'CANCELADO'
    AND t."ativo" AND p."ativo" AND c."ativo"
    AND app_current_perfil() = 'CLIENTE'
    AND p."clienteId" = (SELECT u."clienteId" FROM "usuarios" u WHERE u."id" = app_current_usuario_id())
  GROUP BY s."tarefaId";
$$;
REVOKE ALL ON FUNCTION contar_subtarefas_portal_lote(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION contar_subtarefas_portal_lote(TEXT[]) TO multiplus_app;

-- Mesmo nome de responsavel_nome_portal(TEXT) para cada tarefa permitida.
CREATE FUNCTION responsaveis_nome_portal(p_tarefa_ids TEXT[])
RETURNS TABLE (tarefa_id TEXT, nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t."id", COALESCE(pe."nome", u."nome")
  FROM "tarefas" t
  JOIN "projetos" p ON p."id" = t."projetoId"
  LEFT JOIN "pessoas_envolvidas" pe ON pe."id" = t."responsavelId" AND pe."ativo"
  LEFT JOIN "usuarios" u ON u."id" = t."responsavelUsuarioId" AND u."ativo"
  WHERE t."id" = ANY(p_tarefa_ids) AND t."ativo" AND p."ativo" AND cliente_esta_ativo(p."clienteId")
    AND app_current_perfil() = 'CLIENTE'
    AND p."clienteId" = (SELECT u2."clienteId" FROM "usuarios" u2 WHERE u2."id" = app_current_usuario_id());
$$;
REVOKE ALL ON FUNCTION responsaveis_nome_portal(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION responsaveis_nome_portal(TEXT[]) TO multiplus_app;
