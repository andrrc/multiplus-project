-- Fase 5.3b-1 — Painel completo do cliente (docs/analises/fase5-3b-painel-do-cliente.md, decisões 1a a 8a).
--
-- O cliente passa a ler, só por funções SECURITY DEFINER e só com as colunas abaixo:
--   1. obrigacoes_portal: tarefas e subtarefas abertas dos projetos em andamento da empresa (decisões 2a e 3a),
--      com o responsável da empresa (nome e cargo) quando houver;
--   2. consultores_portal: os internos atribuídos aos projetos da empresa, com e-mail e telefone, ou o contato
--      geral da Múltiplus quando não há nenhum (decisão 6a).
-- Nenhuma política de leitura nova é aberta em "subtarefas", "pessoas_envolvidas" ou "usuarios": o RLS é por
-- linha e exporia descrição, comprovantes, CPF e contato de quem não deve aparecer.

-- ---------------------------------------------------------------------------------------------------
-- Escopo: cliente da sessão (perfil CLIENTE, usuário e cliente ativos) e a unidade escolhida, que precisa
-- ser ativa e da mesma empresa. Unidade alheia ou inventada não devolve nada. Uso interno.
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION cliente_da_sessao_no_portal(p_unidade_id TEXT)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u."clienteId"
  FROM "usuarios" u
  WHERE app_current_perfil() = 'CLIENTE' AND u."id" = app_current_usuario_id() AND u."ativo"
    AND u."clienteId" IS NOT NULL AND cliente_esta_ativo(u."clienteId")
    AND (p_unidade_id IS NULL OR EXISTS (
      SELECT 1 FROM "unidades_cliente" uc
      WHERE uc."id" = p_unidade_id AND uc."clienteId" = u."clienteId" AND uc."ativo"
    ));
$$;
REVOKE ALL ON FUNCTION cliente_da_sessao_no_portal(TEXT) FROM PUBLIC;

-- ---------------------------------------------------------------------------------------------------
-- Obrigações (decisão 2a): tarefas e subtarefas ativas e abertas de projetos ativos "Em andamento".
-- "responsavel_empresa" segue a regra da 5.3: pessoa envolvida do cliente do projeto, ou usuário externo
-- ligado a uma pessoa envolvida desse cliente. Nome e cargo só saem quando o responsável é da empresa.
-- O pedido de conclusão pendente vai junto para a aplicação decidir a pausa do prazo pela mesma regra das
-- outras telas (src/lib/prazo-em-conferencia.ts).
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION obrigacoes_portal(p_unidade_id TEXT)
RETURNS TABLE (
  tipo TEXT, id TEXT, nome TEXT, projeto_id TEXT, projeto_nome TEXT, unidade_nome TEXT,
  prazo TIMESTAMP(3), status TEXT, responsavel_empresa BOOLEAN, responsavel_nome TEXT, responsavel_cargo TEXT,
  pedido_pendente_em TIMESTAMP(3), pedido_pendente_arquivos INT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH escopo AS (
    SELECT cliente_da_sessao_no_portal(p_unidade_id) AS cliente_id
  ),
  projetos_abertos AS (
    SELECT p."id", p."nome", p."clienteId", uc."nome" AS unidade_nome
    FROM escopo e
    JOIN "projetos" p ON p."clienteId" = e.cliente_id
    LEFT JOIN "unidades_cliente" uc ON uc."id" = p."unidadeId"
    WHERE p."ativo" AND p."status" = 'Em andamento'
      AND (p_unidade_id IS NULL OR p."unidadeId" = p_unidade_id)
  )
  SELECT
    'TAREFA'::text, t."id", t."nome", p."id", p."nome", p.unidade_nome, t."prazo", t."status"::text,
    (pe."id" IS NOT NULL OR pu."id" IS NOT NULL),
    CASE WHEN pe."id" IS NOT NULL THEN pe."nome" WHEN pu."id" IS NOT NULL THEN pu."nome" END,
    CASE WHEN pe."id" IS NOT NULL THEN pe."cargo" WHEN pu."id" IS NOT NULL THEN pu."cargo" END,
    sc."solicitadoEm", sc."quantidadeArquivos"
  FROM projetos_abertos p
  JOIN "tarefas" t ON t."projetoId" = p."id"
  LEFT JOIN "pessoas_envolvidas" pe ON pe."id" = t."responsavelId" AND pe."ativo" AND pe."clienteId" = p."clienteId"
  LEFT JOIN "usuarios" u ON u."id" = t."responsavelUsuarioId" AND u."ativo"
  LEFT JOIN "pessoas_envolvidas" pu ON pu."id" = u."pessoaEnvolvidaId" AND u."perfil" = 'ADMIN_EXTERNO'
    AND pu."clienteId" = p."clienteId"
  LEFT JOIN "solicitacoes_conclusao" sc ON sc."tarefaId" = t."id" AND sc."status" = 'PENDENTE'
  WHERE t."ativo" AND t."status" NOT IN ('Concluído', 'Cancelado')
  UNION ALL
  SELECT
    'SUBTAREFA'::text, s."id", s."titulo", p."id", p."nome", p.unidade_nome, s."prazo", s."status"::text,
    (pe."id" IS NOT NULL OR pu."id" IS NOT NULL),
    CASE WHEN pe."id" IS NOT NULL THEN pe."nome" WHEN pu."id" IS NOT NULL THEN pu."nome" END,
    CASE WHEN pe."id" IS NOT NULL THEN pe."cargo" WHEN pu."id" IS NOT NULL THEN pu."cargo" END,
    sc."solicitadoEm", sc."quantidadeArquivos"
  FROM projetos_abertos p
  JOIN "tarefas" t ON t."projetoId" = p."id" AND t."ativo" AND t."status" <> 'Cancelado'
  JOIN "subtarefas" s ON s."tarefaId" = t."id"
  LEFT JOIN "pessoas_envolvidas" pe ON pe."id" = s."atribuidoAId" AND pe."ativo" AND pe."clienteId" = p."clienteId"
  LEFT JOIN "usuarios" u ON u."id" = s."atribuidoAUsuarioId" AND u."ativo"
  LEFT JOIN "pessoas_envolvidas" pu ON pu."id" = u."pessoaEnvolvidaId" AND u."perfil" = 'ADMIN_EXTERNO'
    AND pu."clienteId" = p."clienteId"
  LEFT JOIN "solicitacoes_conclusao" sc ON sc."subtarefaId" = s."id" AND sc."status" = 'PENDENTE'
  WHERE s."ativo" AND s."status" NOT IN ('CONCLUIDO', 'CANCELADO');
$$;
REVOKE ALL ON FUNCTION obrigacoes_portal(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION obrigacoes_portal(TEXT) TO multiplus_app;

-- ---------------------------------------------------------------------------------------------------
-- Consultores (decisão 6a): internos ativos atribuídos aos projetos ativos e abertos (A iniciar ou Em
-- andamento) da empresa, na unidade escolhida, cada um uma vez, com os projetos de cada um. Sem nenhum,
-- uma linha com o contato geral da Múltiplus (Configurações → Instruções), se cadastrado. Nenhum outro
-- usuário da Múltiplus é devolvido.
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION consultores_portal(p_unidade_id TEXT)
RETURNS TABLE (geral BOOLEAN, nome TEXT, cargo TEXT, email TEXT, telefone TEXT, projeto_ids TEXT[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH escopo AS (
    SELECT cliente_da_sessao_no_portal(p_unidade_id) AS cliente_id
  ),
  consultores AS (
    SELECT false AS geral, u."nome", u."cargo", u."email", u."telefone",
      array_agg(DISTINCT p."id" ORDER BY p."id") AS projeto_ids
    FROM escopo e
    JOIN "projetos" p ON p."clienteId" = e.cliente_id AND p."ativo" AND p."status" IN ('A iniciar', 'Em andamento')
      AND (p_unidade_id IS NULL OR p."unidadeId" = p_unidade_id)
    JOIN "atribuicoes" a ON a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p."id"
    JOIN "usuarios" u ON u."id" = a."usuarioId" AND u."perfil" = 'ADMIN_INTERNO' AND u."ativo"
    GROUP BY u."id", u."nome", u."cargo", u."email", u."telefone"
  )
  SELECT c.geral, c."nome", c."cargo", c."email", c."telefone", c.projeto_ids
  FROM consultores c
  UNION ALL
  SELECT true, ci."contatoGeralNome", NULL::text, ci."contatoGeralEmail", ci."contatoGeralTelefone", ARRAY[]::text[]
  FROM escopo e
  JOIN "configuracoes_instrucoes" ci ON ci."id" = 1
  WHERE e.cliente_id IS NOT NULL AND ci."contatoGeralNome" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM consultores)
  ORDER BY 1, 2;
$$;
REVOKE ALL ON FUNCTION consultores_portal(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consultores_portal(TEXT) TO multiplus_app;
