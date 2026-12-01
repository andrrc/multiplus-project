-- Fase 3: aba "Da equipe" de Minhas tarefas. O colaborador interno já lê todas as tarefas e subtarefas dos projetos em que está
-- atribuído (tarefas_select e subtarefas_select), mas só lê a própria linha de usuarios (usuarios_select). Esta função diz
-- quem é o responsável de cada item, devolvendo só o necessário para a tela: o nome, se é colaborador externo e o vínculo com
-- a pessoa envolvida (para a tela não repetir a mesma pessoa). Nunca devolve e-mail, telefone, documento ou perfil completo.
--
-- Escopo: ADMIN vê qualquer item ativo; ADMIN_INTERNO, só os de projetos em que tem atribuição, com projeto e cliente ativos.
-- Qualquer outro perfil (e quem não tem sessão) recebe zero linhas. Os ids de tarefa vêm da tela, mas a função refaz a
-- checagem de escopo: não confia neles.

CREATE FUNCTION responsaveis_da_equipe(p_tarefa_ids TEXT[])
RETURNS TABLE (tipo TEXT, item_id TEXT, usuario_id TEXT, nome TEXT, externo BOOLEAN, pessoa_envolvida_id TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH escopo AS (
    SELECT t."id", t."responsavelUsuarioId", t."responsavelId"
    FROM "tarefas" t
    JOIN "projetos" p ON p."id" = t."projetoId"
    WHERE t."id" = ANY(p_tarefa_ids)
      AND t."ativo" AND p."ativo" AND cliente_do_projeto_esta_ativo(t."projetoId")
      AND (
        app_current_perfil() = 'ADMIN'
        OR (
          app_current_perfil() = 'ADMIN_INTERNO'
          AND EXISTS (
            SELECT 1 FROM "atribuicoes" a
            WHERE a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = t."projetoId" AND a."usuarioId" = app_current_usuario_id()
          )
        )
      )
  )
  SELECT 'TAREFA'::text, e."id", u."id", u."nome", u."perfil" = 'ADMIN_EXTERNO', u."pessoaEnvolvidaId"
  FROM escopo e
  JOIN "usuarios" u ON u."ativo" AND u."perfil" IN ('ADMIN', 'ADMIN_INTERNO', 'ADMIN_EXTERNO')
    AND (
      u."id" = e."responsavelUsuarioId"
      OR (e."responsavelId" IS NOT NULL AND u."pessoaEnvolvidaId" = e."responsavelId")
      OR EXISTS (SELECT 1 FROM "atribuicoes" a WHERE a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = e."id" AND a."usuarioId" = u."id")
    )
  UNION ALL
  SELECT 'SUBTAREFA'::text, s."id", u."id", u."nome", u."perfil" = 'ADMIN_EXTERNO', u."pessoaEnvolvidaId"
  FROM escopo e
  JOIN "subtarefas" s ON s."tarefaId" = e."id" AND s."ativo"
  JOIN "usuarios" u ON u."ativo" AND u."perfil" IN ('ADMIN', 'ADMIN_INTERNO', 'ADMIN_EXTERNO')
    AND (
      u."id" = s."atribuidoAUsuarioId"
      OR (s."atribuidoAId" IS NOT NULL AND u."pessoaEnvolvidaId" = s."atribuidoAId")
    );
$$;

REVOKE ALL ON FUNCTION responsaveis_da_equipe(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION responsaveis_da_equipe(TEXT[]) TO multiplus_app;
