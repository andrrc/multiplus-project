BEGIN;

-- A lista nominal é própria do interno com atribuição ao projeto inteiro.
-- O retorno agrega os vínculos antes de descartar os identificadores.
CREATE FUNCTION acessos_do_projeto_para_interno(p_projeto_id text)
RETURNS TABLE (nome text, perfil "Perfil", voce boolean, "projetoInteiro" boolean, tarefas integer, subtarefas integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  WITH projeto_autorizado AS (
    SELECT p.id, p."clienteId"
    FROM projetos p
    WHERE p.id = p_projeto_id AND interno_atribuido_ao_projeto(p.id)
      AND EXISTS (SELECT 1 FROM usuarios u WHERE u.id = app_current_usuario_id() AND u.ativo AND u.perfil = 'ADMIN_INTERNO')
  ), tarefas_visiveis AS (
    SELECT t.id, t."responsavelUsuarioId", t."responsavelId"
    FROM tarefas t JOIN projeto_autorizado p ON p.id = t."projetoId" WHERE t.ativo
  ), vinculos AS (
    SELECT u.id, 'PROJETO' AS tipo, p.id AS item
    FROM projeto_autorizado p JOIN usuarios u ON u.perfil = 'ADMIN' AND u.ativo
    UNION ALL
    SELECT a."usuarioId", 'PROJETO', p.id
    FROM projeto_autorizado p JOIN atribuicoes a ON a."entidadeId" = p.id AND a."entidadeTipo" = 'PROJETO'
    JOIN usuarios u ON u.id = a."usuarioId" AND u.perfil = 'ADMIN_INTERNO'
    UNION ALL
    SELECT a."usuarioId", 'TAREFA', t.id
    FROM tarefas_visiveis t JOIN atribuicoes a ON a."entidadeId" = t.id AND a."entidadeTipo" = 'TAREFA'
    JOIN usuarios u ON u.id = a."usuarioId" AND u.perfil = 'ADMIN_EXTERNO'
    UNION ALL
    SELECT u.id, 'TAREFA', t.id
    FROM tarefas_visiveis t JOIN usuarios u ON u.id = t."responsavelUsuarioId" OR u."pessoaEnvolvidaId" = t."responsavelId"
    UNION ALL
    SELECT u.id, 'SUBTAREFA', s.id
    FROM tarefas_visiveis t JOIN subtarefas s ON s."tarefaId" = t.id AND s.ativo
    JOIN usuarios u ON u.id = s."atribuidoAUsuarioId" OR u."pessoaEnvolvidaId" = s."atribuidoAId"
  ), alcances AS (
    SELECT v.id, bool_or(v.tipo = 'PROJETO') AS inteiro,
      (count(DISTINCT v.item) FILTER (WHERE v.tipo = 'TAREFA'))::integer AS tarefas,
      (count(DISTINCT v.item) FILTER (WHERE v.tipo = 'SUBTAREFA'))::integer AS subtarefas
    FROM vinculos v GROUP BY v.id
  )
  SELECT u.nome, u.perfil, u.id = app_current_usuario_id(), a.inteiro,
    CASE WHEN a.inteiro THEN 0 ELSE a.tarefas END, CASE WHEN a.inteiro THEN 0 ELSE a.subtarefas END
  FROM alcances a JOIN usuarios u ON u.id = a.id AND u.ativo AND u.perfil <> 'CLIENTE'
  UNION ALL
  SELECT c."razaoSocial", 'CLIENTE'::"Perfil", false, false, 0, 0
  FROM projeto_autorizado p JOIN clientes c ON c.id = p."clienteId"
  WHERE EXISTS (SELECT 1 FROM usuarios u WHERE u."clienteId" = c.id AND u.ativo AND u.perfil = 'CLIENTE')
  ORDER BY 2, 1
$$;

REVOKE ALL ON FUNCTION acessos_do_projeto_para_interno(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION acessos_do_projeto_para_interno(text) TO multiplus_app;

COMMIT;
