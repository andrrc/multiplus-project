BEGIN;

-- Os dois cartões compartilham o mesmo escopo. O retorno descarta IDs, contatos das
-- pessoas envolvidas e todos os campos do ponto de contato fora da lista aprovada.
CREATE FUNCTION pessoas_e_contato_do_cliente_para_interno(p_cliente_id text)
RETURNS TABLE (pessoas jsonb, "pontoContato" jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  WITH empresa_autorizada AS MATERIALIZED (
    SELECT c.id, c."razaoSocial", eu.id AS interno_id, eu."pessoaEnvolvidaId" AS pessoa_do_interno
    FROM clientes c
    JOIN usuarios eu ON eu.id = app_current_usuario_id() AND eu.ativo AND eu.perfil = 'ADMIN_INTERNO'
    WHERE c.id = p_cliente_id AND c.ativo AND app_current_perfil() = 'ADMIN_INTERNO'
      AND EXISTS (
        SELECT 1 FROM projetos p WHERE p."clienteId" = c.id AND interno_atribuido_ao_projeto(p.id)
      )
  ), projetos_do_cliente AS (
    SELECT p.id, interno_atribuido_ao_projeto(p.id) AS inteiro, c.interno_id, c.pessoa_do_interno
    FROM empresa_autorizada c JOIN projetos p ON p."clienteId" = c.id AND p.ativo
  ), tarefas_visiveis AS (
    SELECT t.id, t."responsavelId", t."responsavelUsuarioId", p.inteiro, p.interno_id, p.pessoa_do_interno
    FROM projetos_do_cliente p JOIN tarefas t ON t."projetoId" = p.id AND t.ativo
    -- Mesmo escopo de tarefas_select para o interno, inclusive o acesso pelo próprio item.
    WHERE p.inteiro OR colaborador_tem_subtarefa_na_tarefa(t.id)
  ), integrantes AS (
    SELECT pe.id, pe.nome, NULLIF(btrim(pe.cargo), '') AS cargo, u.id AS conta_id,
      CASE
        WHEN u.id IS NULL THEN 'SEM_ACESSO'
        WHEN NOT u.ativo THEN 'BLOQUEADO'
        WHEN u."senhaHash" IS NULL THEN 'PENDENTE'
        ELSE 'EXTERNO'
      END AS acesso
    FROM empresa_autorizada c JOIN pessoas_envolvidas pe ON pe."clienteId" = c.id AND pe.ativo
    LEFT JOIN usuarios u ON u."pessoaEnvolvidaId" = pe.id AND u.perfil = 'ADMIN_EXTERNO'
  ), vinculos AS (
    SELECT i.id, 'TAREFA' AS tipo, t.id AS item
    FROM tarefas_visiveis t JOIN integrantes i ON i.id = t."responsavelId" OR i.conta_id = t."responsavelUsuarioId"
    UNION ALL
    SELECT i.id, 'TAREFA', t.id
    FROM tarefas_visiveis t JOIN atribuicoes a ON a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = t.id
    JOIN integrantes i ON i.conta_id = a."usuarioId"
    UNION ALL
    SELECT i.id, 'SUBTAREFA', s.id
    FROM tarefas_visiveis t JOIN subtarefas s ON s."tarefaId" = t.id AND s.ativo
    JOIN integrantes i ON i.id = s."atribuidoAId" OR i.conta_id = s."atribuidoAUsuarioId"
    -- O acesso parcial à tarefa não libera as subtarefas das demais pessoas.
    WHERE t.inteiro OR s."atribuidoAUsuarioId" = t.interno_id OR s."atribuidoAId" = t.pessoa_do_interno
  ), contagens AS (
    SELECT v.id, count(DISTINCT v.item) FILTER (WHERE v.tipo = 'TAREFA')::integer AS tarefas,
      count(DISTINCT v.item) FILTER (WHERE v.tipo = 'SUBTAREFA')::integer AS subtarefas
    FROM vinculos v GROUP BY v.id
  ), linhas AS (
    SELECT i.nome, i.cargo, i.acesso, COALESCE(v.tarefas, 0) AS tarefas, COALESCE(v.subtarefas, 0) AS subtarefas
    FROM integrantes i LEFT JOIN contagens v ON v.id = i.id
    UNION ALL
    SELECT c."razaoSocial", NULL, 'PORTAL', 0, 0
    FROM empresa_autorizada c
    WHERE EXISTS (SELECT 1 FROM usuarios u WHERE u."clienteId" = c.id AND u.ativo AND u.perfil = 'CLIENTE')
  )
  SELECT COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'nome', l.nome, 'cargo', l.cargo, 'acesso', l.acesso, 'tarefas', l.tarefas, 'subtarefas', l.subtarefas
    ) ORDER BY l.acesso = 'PORTAL', l.nome, l.cargo)
    FROM linhas l
  ), '[]'::jsonb),
  CASE WHEN COALESCE(NULLIF(btrim(pc.nome), ''), NULLIF(btrim(pc.cargo), ''), NULLIF(btrim(pc.email), '')) IS NOT NULL THEN jsonb_build_object(
    'nome', NULLIF(btrim(pc.nome), ''), 'cargo', NULLIF(btrim(pc.cargo), ''), 'email', NULLIF(btrim(pc.email), '')
  ) END
  FROM empresa_autorizada c LEFT JOIN pontos_contato pc ON pc."clienteId" = c.id
$$;

REVOKE ALL ON FUNCTION pessoas_e_contato_do_cliente_para_interno(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pessoas_e_contato_do_cliente_para_interno(text) TO multiplus_app;

COMMIT;
