-- Fase 4: empresa antes do perfil. Análise aprovada: docs/analises/fase4-empresa-antes-do-perfil.md (decisões 1a e 2a).
--
-- A empresa do colaborador externo é o cliente da pessoa envolvida ligada a ele (`usuarios.pessoaEnvolvidaId`, ADR-007). Sem coluna
-- nova. A regra "o externo só recebe tarefas da própria empresa" compara linhas de tabelas diferentes, o que uma política de RLS não
-- faz; por isso vira gatilho, como a RN-004.
--
-- Externo sem pessoa envolvida (criado antes desta entrega) não tem empresa e não é barrado aqui: as atribuições dele continuam
-- valendo (decisão 3a). Quem impede atribuição nova a ele é o servidor, até a administração escolher a empresa.

-- Verdadeiro quando o usuário é um externo com empresa e o projeto é de outro cliente.
CREATE FUNCTION externo_de_outra_empresa(p_usuario_id TEXT, p_projeto_id TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "usuarios" u
    JOIN "pessoas_envolvidas" pe ON pe."id" = u."pessoaEnvolvidaId"
    JOIN "projetos" p ON p."id" = p_projeto_id
    WHERE u."id" = p_usuario_id AND u."perfil" = 'ADMIN_EXTERNO' AND pe."clienteId" <> p."clienteId"
  )
$$;
REVOKE ALL ON FUNCTION externo_de_outra_empresa(TEXT, TEXT) FROM PUBLIC;

-- Atribuição de tarefa. A que já existe não é nova: o upsert e o `ON CONFLICT DO NOTHING` das funções de atribuição passam por
-- aqui sem mudar nada, e não podem falhar por uma linha gravada antes da regra.
CREATE FUNCTION atribuicoes_empresa_do_externo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_projeto TEXT;
BEGIN
  IF NEW."entidadeTipo" <> 'TAREFA' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW."usuarioId" = OLD."usuarioId" AND NEW."entidadeId" = OLD."entidadeId" THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND EXISTS (
    SELECT 1 FROM "atribuicoes" a
    WHERE a."usuarioId" = NEW."usuarioId" AND a."entidadeTipo" = NEW."entidadeTipo" AND a."entidadeId" = NEW."entidadeId"
  ) THEN RETURN NEW; END IF;
  SELECT t."projetoId" INTO v_projeto FROM "tarefas" t WHERE t."id" = NEW."entidadeId";
  IF v_projeto IS NOT NULL AND externo_de_outra_empresa(NEW."usuarioId", v_projeto) THEN
    RAISE EXCEPTION 'Este colaborador externo é de outra empresa.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION atribuicoes_empresa_do_externo() FROM PUBLIC;

CREATE TRIGGER atribuicoes_empresa_do_externo BEFORE INSERT OR UPDATE ON "atribuicoes"
FOR EACH ROW EXECUTE FUNCTION atribuicoes_empresa_do_externo();

-- Responsável da equipe na tarefa: só confere quando a conta ou o projeto mudam.
CREATE FUNCTION tarefas_empresa_do_externo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW."responsavelUsuarioId" IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW."responsavelUsuarioId" IS NOT DISTINCT FROM OLD."responsavelUsuarioId"
     AND NEW."projetoId" = OLD."projetoId" THEN RETURN NEW; END IF;
  IF externo_de_outra_empresa(NEW."responsavelUsuarioId", NEW."projetoId") THEN
    RAISE EXCEPTION 'Este colaborador externo é de outra empresa.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION tarefas_empresa_do_externo() FROM PUBLIC;

CREATE TRIGGER tarefas_empresa_do_externo BEFORE INSERT OR UPDATE OF "responsavelUsuarioId", "projetoId" ON "tarefas"
FOR EACH ROW EXECUTE FUNCTION tarefas_empresa_do_externo();

-- Responsável da equipe na subtarefa: a subtarefa dá acesso ao externo pelo próprio `atribuidoAUsuarioId`, sem linha em
-- `atribuicoes`, então precisa da mesma conferência.
CREATE FUNCTION subtarefas_empresa_do_externo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_projeto TEXT;
BEGIN
  IF NEW."atribuidoAUsuarioId" IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW."atribuidoAUsuarioId" IS NOT DISTINCT FROM OLD."atribuidoAUsuarioId"
     AND NEW."tarefaId" = OLD."tarefaId" THEN RETURN NEW; END IF;
  SELECT t."projetoId" INTO v_projeto FROM "tarefas" t WHERE t."id" = NEW."tarefaId";
  IF v_projeto IS NOT NULL AND externo_de_outra_empresa(NEW."atribuidoAUsuarioId", v_projeto) THEN
    RAISE EXCEPTION 'Este colaborador externo é de outra empresa.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION subtarefas_empresa_do_externo() FROM PUBLIC;

CREATE TRIGGER subtarefas_empresa_do_externo BEFORE INSERT OR UPDATE OF "atribuidoAUsuarioId", "tarefaId" ON "subtarefas"
FOR EACH ROW EXECUTE FUNCTION subtarefas_empresa_do_externo();

-- Seletor de responsável do interno: o externo de outra empresa sai da lista. Corpo a partir de 20261202120000_interno_cria_itens,
-- com a condição nova no ramo do externo.
CREATE OR REPLACE FUNCTION responsavel_valido_no_projeto(p_projeto_id TEXT, p_usuario_id TEXT, p_pessoa_id TEXT) RETURNS boolean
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
        OR (u."perfil" = 'ADMIN_EXTERNO' AND NOT externo_de_outra_empresa(u."id", p_projeto_id) AND (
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
