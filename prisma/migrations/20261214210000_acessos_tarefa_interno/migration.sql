BEGIN;

-- O escopo da consulta é a tarefa ativa em um projeto atribuído explicitamente ao interno.
-- Os identificadores usados para reunir vínculos ficam dentro da função.
CREATE FUNCTION acessos_da_tarefa_para_interno(p_tarefa_id text)
RETURNS TABLE (nome text, perfil "Perfil", voce boolean, alcance text, subtarefas integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  WITH tarefa_autorizada AS MATERIALIZED (
    SELECT t.id, t."projetoId", p."clienteId", t.status, t."responsavelUsuarioId", t."responsavelId"
    FROM tarefas t
    JOIN projetos p ON p.id = t."projetoId"
    WHERE t.id = p_tarefa_id AND t.ativo AND interno_atribuido_ao_projeto(p.id)
      AND EXISTS (
        SELECT 1 FROM usuarios u
        WHERE u.id = app_current_usuario_id() AND u.ativo AND u.perfil = 'ADMIN_INTERNO'
      )
  ), vinculos AS (
    SELECT u.id, 1 AS ordem, NULL::text AS subtarefa
    FROM tarefa_autorizada t JOIN usuarios u ON u.perfil = 'ADMIN' AND u.ativo
    UNION ALL
    SELECT u.id, 2, NULL
    FROM tarefa_autorizada t
    JOIN atribuicoes a ON a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = t."projetoId"
    JOIN usuarios u ON u.id = a."usuarioId" AND u.perfil = 'ADMIN_INTERNO'
    UNION ALL
    SELECT u.id, 3, NULL
    FROM tarefa_autorizada t
    JOIN atribuicoes a ON a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = t.id
    JOIN usuarios u ON u.id = a."usuarioId" AND u.perfil = 'ADMIN_EXTERNO'
    UNION ALL
    SELECT u.id, 3, NULL
    FROM tarefa_autorizada t
    JOIN usuarios u ON u.id = t."responsavelUsuarioId" OR u."pessoaEnvolvidaId" = t."responsavelId"
    UNION ALL
    SELECT u.id, 4, s.id
    FROM tarefa_autorizada t
    JOIN subtarefas s ON s."tarefaId" = t.id AND s.ativo
    JOIN usuarios u ON u.id = s."atribuidoAUsuarioId" OR u."pessoaEnvolvidaId" = s."atribuidoAId"
  ), alcances AS (
    SELECT v.id, min(v.ordem) AS ordem, count(DISTINCT v.subtarefa)::integer AS subtarefas
    FROM vinculos v
    GROUP BY v.id
  ), pessoas AS (
    SELECT u.nome, u.perfil, u.id = app_current_usuario_id() AS voce, a.ordem,
      CASE a.ordem
        WHEN 1 THEN 'ADMINISTRACAO'
        WHEN 2 THEN 'PROJETO'
        WHEN 3 THEN 'TAREFA'
        ELSE 'SUBTAREFAS'
      END AS alcance,
      CASE WHEN a.ordem = 4 THEN a.subtarefas ELSE 0 END AS subtarefas
    FROM alcances a
    JOIN usuarios u ON u.id = a.id AND u.ativo AND u.perfil <> 'CLIENTE'
    CROSS JOIN tarefa_autorizada t
    WHERE NOT externo_de_outra_empresa(u.id, t."projetoId")
    UNION ALL
    SELECT c."razaoSocial", 'CLIENTE'::"Perfil", false, 5, 'PORTAL', 0
    FROM tarefa_autorizada t
    JOIN clientes c ON c.id = t."clienteId"
    -- A trilha de etapas do portal exclui tarefas canceladas.
    WHERE t.status <> 'Cancelado' AND EXISTS (
      SELECT 1 FROM usuarios u WHERE u."clienteId" = c.id AND u.ativo AND u.perfil = 'CLIENTE'
    )
  )
  SELECT p.nome, p.perfil, p.voce, p.alcance, p.subtarefas
  FROM pessoas p
  ORDER BY p.ordem, p.perfil, p.nome, p.voce DESC
$$;

REVOKE ALL ON FUNCTION acessos_da_tarefa_para_interno(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION acessos_da_tarefa_para_interno(text) TO multiplus_app;

COMMIT;
