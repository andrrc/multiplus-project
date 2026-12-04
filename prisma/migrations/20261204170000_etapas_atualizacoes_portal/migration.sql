-- Fase 5.3 — trilha de etapas e atualizações do projeto no portal do cliente
-- (docs/analises/fase5-3-etapas-e-atualizacoes.md, decisões 1a a 6a).
--
-- 1. Comentário "Visível ao cliente": coluna nova, marcada só na criação, por administração ou interno,
--    e só em projeto ou tarefa. A administração pode retirar do portal depois, sem apagar o comentário.
-- 2. O cliente lê etapas e atualizações só por funções SECURITY DEFINER, que conferem o projeto ativo,
--    o cliente ativo e o vínculo com o cliente da sessão, e devolvem só as colunas permitidas. Nenhuma
--    política de leitura de "comentarios" ou "historico_itens" é aberta ao cliente.

ALTER TABLE "comentarios" ADD COLUMN "visivelCliente" BOOLEAN NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------------------------------
-- Gatilho: quem marca e onde. O RLS não compara perfil com o valor de uma coluna nova na inserção de
-- forma legível, e a regra "só desmarcar" precisa do valor antigo.
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION validar_visibilidade_comentario()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."visivelCliente" THEN
      IF NEW."subtarefaId" IS NOT NULL THEN
        RAISE EXCEPTION 'Comentário de subtarefa não pode ficar visível ao cliente.';
      END IF;
      IF COALESCE(app_current_perfil(), '') NOT IN ('ADMIN', 'ADMIN_INTERNO') THEN
        RAISE EXCEPTION 'Só a administração e a equipe interna marcam um comentário como visível ao cliente.';
      END IF;
    END IF;
  ELSIF NEW."visivelCliente" AND NOT OLD."visivelCliente" THEN
    -- Decisão 3a: a marcação acontece na criação; depois só se retira do portal.
    RAISE EXCEPTION 'A marcação "Visível ao cliente" só é feita ao publicar o comentário.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER comentarios_validar_visibilidade
  BEFORE INSERT OR UPDATE OF "visivelCliente" ON "comentarios"
  FOR EACH ROW EXECUTE FUNCTION validar_visibilidade_comentario();

-- A role da aplicação não tem UPDATE em "comentarios"; retirar do portal passa por esta função,
-- restrita à administração e ao comentário ainda marcado.
CREATE FUNCTION retirar_comentario_do_portal(p_comentario_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN' THEN
    RAISE EXCEPTION 'Ação restrita ao Administrador.';
  END IF;
  UPDATE "comentarios" SET "visivelCliente" = false
  WHERE "id" = p_comentario_id AND "visivelCliente";
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION retirar_comentario_do_portal(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION retirar_comentario_do_portal(TEXT) TO multiplus_app;

-- ---------------------------------------------------------------------------------------------------
-- Escopo do portal: projeto ativo, de cliente ativo, do cliente da sessão. Uso interno das funções
-- abaixo; não é concedida à role da aplicação.
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION projeto_do_cliente_da_sessao(p_projeto_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM "projetos" p
    WHERE p."id" = p_projeto_id AND p."ativo" AND cliente_esta_ativo(p."clienteId")
      AND app_current_perfil() = 'CLIENTE'
      AND p."clienteId" = (SELECT u."clienteId" FROM "usuarios" u WHERE u."id" = app_current_usuario_id() AND u."ativo")
  );
$$;
REVOKE ALL ON FUNCTION projeto_do_cliente_da_sessao(TEXT) FROM PUBLIC;

-- Data de conclusão de uma tarefa: o evento de status mais recente para "Concluído" no histórico
-- automático (desde 02/12/2026) ou a aprovação mais recente do pedido de conclusão. Sem registro, nula
-- (decisão 6a). Uso interno.
CREATE FUNCTION data_conclusao_tarefa(p_tarefa_id TEXT)
RETURNS TIMESTAMP(3)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST(
    (SELECT MAX(h."criadoEm") FROM "historico_itens" h
      WHERE h."tarefaId" = p_tarefa_id AND h."evento" = 'STATUS' AND h."depois" = 'Concluído'),
    (SELECT MAX(s."decididoEm") FROM "solicitacoes_conclusao" s
      WHERE s."tarefaId" = p_tarefa_id AND s."status" = 'APROVADA')
  );
$$;
REVOKE ALL ON FUNCTION data_conclusao_tarefa(TEXT) FROM PUBLIC;

-- ---------------------------------------------------------------------------------------------------
-- Etapas: tarefas ativas e não canceladas, por prazo (sem prazo ao final) e criação (decisão 4a).
-- "responsavel_externo" diz se o responsável é colaborador externo da empresa do projeto: a pessoa
-- envolvida do cliente, ou o usuário externo ligado a uma pessoa envolvida desse cliente.
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION etapas_portal(p_projeto_id TEXT)
RETURNS TABLE (
  id TEXT, nome TEXT, status TEXT, prazo TIMESTAMP(3), concluida_em TIMESTAMP(3),
  responsavel_externo BOOLEAN, responsavel_nome TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    t."id", t."nome", t."status"::text, t."prazo",
    CASE WHEN t."status" = 'Concluído' THEN data_conclusao_tarefa(t."id") END,
    (pe."id" IS NOT NULL OR pu."id" IS NOT NULL),
    COALESCE(pe."nome", u."nome")
  FROM "tarefas" t
  JOIN "projetos" p ON p."id" = t."projetoId"
  LEFT JOIN "pessoas_envolvidas" pe ON pe."id" = t."responsavelId" AND pe."ativo" AND pe."clienteId" = p."clienteId"
  LEFT JOIN "usuarios" u ON u."id" = t."responsavelUsuarioId" AND u."ativo"
  LEFT JOIN "pessoas_envolvidas" pu ON pu."id" = u."pessoaEnvolvidaId" AND u."perfil" = 'ADMIN_EXTERNO'
    AND pu."clienteId" = p."clienteId"
  WHERE t."projetoId" = p_projeto_id AND t."ativo" AND t."status" <> 'Cancelado'
    AND projeto_do_cliente_da_sessao(p_projeto_id)
  ORDER BY t."prazo" ASC NULLS LAST, t."criadoEm" ASC, t."id" ASC;
$$;
REVOKE ALL ON FUNCTION etapas_portal(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION etapas_portal(TEXT) TO multiplus_app;

-- ---------------------------------------------------------------------------------------------------
-- Atualizações (decisão 2a), da mais recente para a mais antiga:
--   ETAPA      tarefa ativa concluída com data conhecida;
--   PROJETO    mudança de status do projeto (histórico automático);
--   DOCUMENTO  link novo e ativo do projeto;
--   COMENTARIO comentário marcado "Visível ao cliente" no projeto ou em tarefa ativa: só autor, data e texto.
-- Nunca entram cobranças, pedidos de prazo, mensagens, outros eventos do histórico nem subtarefas.
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION atualizacoes_portal(p_projeto_id TEXT, p_limite INT)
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
    WHERE d."projetoId" = p_projeto_id AND d."ativo"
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
REVOKE ALL ON FUNCTION atualizacoes_portal(TEXT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION atualizacoes_portal(TEXT, INT) TO multiplus_app;
