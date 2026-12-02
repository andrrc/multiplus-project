-- Fase 4, histórico automático (4a-1): projeto, tarefa e subtarefa registram sozinhos o que mudou, por gatilho, seja qual for o
-- caminho da escrita (ações da administração, funções do banco, cascatas). Análise: docs/analises/fase4-historico-automatico.md.
--
-- O que muda:
--  1. historico_itens ganha o projeto como alvo (projetoId) e os eventos ATIVADO e DESATIVADO;
--  2. a leitura passa a incluir o interno atribuído ao projeto, nas linhas do projeto;
--  3. o gatilho de imutabilidade aceita uma única mudança: o autor virar NULL (ON DELETE SET NULL de um usuário apagado);
--  4. três gatilhos comparam o valor antigo com o novo e gravam um evento por campo alterado. Sem sessão, o autor é "Sistema".
--
-- As funções do interno (migrations 20261202120000, 20261202140000 e 20261202160000) já gravam o próprio evento e sinalizam
-- app.edicao_interno em volta do UPDATE: os gatilhos ignoram a linha nesse caso, então nenhuma delas é reescrita.
-- O valor contratado (valores_projeto) nunca entra: o histórico é lido pelo interno e o valor é só da administração.

BEGIN;

-- 1. Alvo do projeto e novos eventos. As restrições da migration 20261202120000 não têm nome fixo: localiza-se pela definição.
ALTER TABLE "historico_itens" ADD COLUMN "projetoId" TEXT REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DO $$
DECLARE
  restricao RECORD;
BEGIN
  FOR restricao IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'historico_itens'::regclass AND contype = 'c'
      AND (pg_get_constraintdef(oid) LIKE '%num_nonnulls%' OR pg_get_constraintdef(oid) LIKE '%CRIADO%')
  LOOP
    EXECUTE format('ALTER TABLE "historico_itens" DROP CONSTRAINT %I', restricao.conname);
  END LOOP;
END;
$$;

ALTER TABLE "historico_itens"
  ADD CONSTRAINT "historico_itens_um_alvo" CHECK (num_nonnulls("projetoId", "tarefaId", "subtarefaId") = 1),
  ADD CONSTRAINT "historico_itens_evento_valido" CHECK ("evento" IN
    ('CRIADO', 'DUPLICADO', 'EDITADO', 'STATUS', 'PRAZO', 'RESPONSAVEL', 'CANCELADO', 'ATIVADO', 'DESATIVADO'));

CREATE INDEX "historico_itens_projetoId_criadoEm_idx" ON "historico_itens"("projetoId", "criadoEm");

-- 2. Leitura: administração; interno atribuído ao projeto (no projeto) ou ao item (na tarefa e na subtarefa).
DROP POLICY historico_itens_select ON "historico_itens";
CREATE POLICY historico_itens_select ON "historico_itens" FOR SELECT TO multiplus_app USING (
  app_current_perfil() = 'ADMIN'
  OR ("projetoId" IS NOT NULL AND interno_atribuido_ao_projeto("projetoId"))
  OR ("projetoId" IS NULL AND interno_atribuido_ao_item_do_comprovante("tarefaId", "subtarefaId"))
);

-- 3. Imutável, com uma exceção: a chave do autor vira NULL quando o usuário é apagado (o nome do autor fica gravado).
CREATE OR REPLACE FUNCTION historico_itens_imutavel() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD."autorId" IS NOT NULL AND NEW."autorId" IS NULL
    AND (to_jsonb(NEW) - 'autorId') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'autorId')
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Histórico imutável.';
END;
$$;

-- 4. Escrita automática. Funções de uso interno: sem GRANT à aplicação, só os gatilhos as chamam.

-- Texto do status como a tela mostra. A subtarefa guarda a chave do enum; tarefa e projeto já guardam o rótulo.
CREATE FUNCTION rotulo_do_status_do_historico(p_status TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_status
    WHEN 'EM_ANDAMENTO' THEN 'Em andamento'
    WHEN 'CONCLUIDO' THEN 'Concluído'
    WHEN 'CANCELADO' THEN 'Cancelado'
    ELSE p_status
  END
$$;

CREATE FUNCTION data_do_historico(p_data TIMESTAMP(3)) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT COALESCE(to_char(p_data, 'DD/MM/YYYY'), 'sem data')
$$;

CREATE FUNCTION registrar_alteracao_automatica(p_tipo TEXT, p_id TEXT, p_evento TEXT, p_antes TEXT, p_depois TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  autor_id TEXT;
  autor_nome TEXT;
BEGIN
  -- Sem sessão (rotina do sistema, seed, migration) ou com usuário que não existe mais: o autor é o sistema.
  SELECT u."id", u."nome" INTO autor_id, autor_nome FROM "usuarios" u WHERE u."id" = app_current_usuario_id();
  INSERT INTO "historico_itens" ("id", "projetoId", "tarefaId", "subtarefaId", "evento", "autorId", "autorNome", "antes", "depois", "criadoEm")
  VALUES (
    to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS') || '-' || gen_random_uuid()::text,
    CASE WHEN p_tipo = 'PROJETO' THEN p_id END,
    CASE WHEN p_tipo = 'TAREFA' THEN p_id END,
    CASE WHEN p_tipo = 'SUBTAREFA' THEN p_id END,
    p_evento, autor_id, COALESCE(autor_nome, 'Sistema'), left(p_antes, 500), left(p_depois, 500), clock_timestamp()
  );
END;
$$;

CREATE FUNCTION historico_automatico_projeto() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW."nome" IS DISTINCT FROM OLD."nome" THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'EDITADO', 'Nome: ' || OLD."nome", 'Nome: ' || NEW."nome");
  END IF;
  IF NEW."descricao" IS DISTINCT FROM OLD."descricao" THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'EDITADO',
      'Descrição: ' || COALESCE(left(OLD."descricao", 200), 'vazia'), 'Descrição: ' || COALESCE(left(NEW."descricao", 200), 'vazia'));
  END IF;
  IF NEW."numeroProposta" IS DISTINCT FROM OLD."numeroProposta" THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'EDITADO',
      'Proposta: ' || COALESCE(OLD."numeroProposta", 'vazia'), 'Proposta: ' || COALESCE(NEW."numeroProposta", 'vazia'));
  END IF;
  IF NEW."dataInicio" IS DISTINCT FROM OLD."dataInicio" THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'PRAZO',
      'Início: ' || data_do_historico(OLD."dataInicio"), 'Início: ' || data_do_historico(NEW."dataInicio"));
  END IF;
  IF NEW."dataPrevistaConclusao" IS DISTINCT FROM OLD."dataPrevistaConclusao" THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'PRAZO',
      'Previsão de conclusão: ' || data_do_historico(OLD."dataPrevistaConclusao"),
      'Previsão de conclusão: ' || data_do_historico(NEW."dataPrevistaConclusao"));
  END IF;
  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'STATUS', OLD."status"::text, NEW."status"::text);
  END IF;
  IF NEW."ativo" IS DISTINCT FROM OLD."ativo" THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", CASE WHEN NEW."ativo" THEN 'ATIVADO' ELSE 'DESATIVADO' END, NULL, NULL);
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION historico_automatico_tarefa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- A edição do interno já grava o próprio evento dentro da função dele.
  IF current_setting('app.edicao_interno', true) = 'TAREFA:' || NEW."id" THEN RETURN NULL; END IF;
  IF NEW."nome" IS DISTINCT FROM OLD."nome" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'EDITADO', 'Nome: ' || OLD."nome", 'Nome: ' || NEW."nome");
  END IF;
  IF NEW."descricao" IS DISTINCT FROM OLD."descricao" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'EDITADO',
      'Descrição: ' || COALESCE(left(OLD."descricao", 200), 'vazia'), 'Descrição: ' || COALESCE(left(NEW."descricao", 200), 'vazia'));
  END IF;
  IF NEW."periodicidade" IS DISTINCT FROM OLD."periodicidade" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'EDITADO',
      'Periodicidade: ' || COALESCE(initcap(OLD."periodicidade"::text), 'sem recorrência'),
      'Periodicidade: ' || COALESCE(initcap(NEW."periodicidade"::text), 'sem recorrência'));
  END IF;
  IF NEW."comprovanteExigido" IS DISTINCT FROM OLD."comprovanteExigido"
    OR NEW."comprovanteQuantidade" IS DISTINCT FROM OLD."comprovanteQuantidade"
  THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'EDITADO',
      'Comprovante: ' || CASE WHEN OLD."comprovanteExigido" THEN 'exigido (' || COALESCE(OLD."comprovanteQuantidade"::text, '?') || ')' ELSE 'não exigido' END,
      'Comprovante: ' || CASE WHEN NEW."comprovanteExigido" THEN 'exigido (' || COALESCE(NEW."comprovanteQuantidade"::text, '?') || ')' ELSE 'não exigido' END);
  END IF;
  IF NEW."prazo" IS DISTINCT FROM OLD."prazo" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'PRAZO', data_do_historico(OLD."prazo"), data_do_historico(NEW."prazo"));
  END IF;
  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'STATUS', OLD."status"::text, NEW."status"::text);
  END IF;
  IF NEW."responsavelUsuarioId" IS DISTINCT FROM OLD."responsavelUsuarioId" OR NEW."responsavelId" IS DISTINCT FROM OLD."responsavelId" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'RESPONSAVEL',
      nome_do_responsavel(OLD."responsavelUsuarioId", OLD."responsavelId"), nome_do_responsavel(NEW."responsavelUsuarioId", NEW."responsavelId"));
  END IF;
  IF NEW."ativo" IS DISTINCT FROM OLD."ativo" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", CASE WHEN NEW."ativo" THEN 'ATIVADO' ELSE 'DESATIVADO' END, NULL, NULL);
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION historico_automatico_subtarefa() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('app.edicao_interno', true) = 'SUBTAREFA:' || NEW."id" THEN RETURN NULL; END IF;
  IF NEW."titulo" IS DISTINCT FROM OLD."titulo" THEN
    PERFORM registrar_alteracao_automatica('SUBTAREFA', NEW."id", 'EDITADO', 'Título: ' || OLD."titulo", 'Título: ' || NEW."titulo");
  END IF;
  IF NEW."descricao" IS DISTINCT FROM OLD."descricao" THEN
    PERFORM registrar_alteracao_automatica('SUBTAREFA', NEW."id", 'EDITADO',
      'Descrição: ' || COALESCE(left(OLD."descricao", 200), 'vazia'), 'Descrição: ' || COALESCE(left(NEW."descricao", 200), 'vazia'));
  END IF;
  IF NEW."prazo" IS DISTINCT FROM OLD."prazo" THEN
    PERFORM registrar_alteracao_automatica('SUBTAREFA', NEW."id", 'PRAZO', data_do_historico(OLD."prazo"), data_do_historico(NEW."prazo"));
  END IF;
  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    PERFORM registrar_alteracao_automatica('SUBTAREFA', NEW."id", 'STATUS',
      rotulo_do_status_do_historico(OLD."status"::text), rotulo_do_status_do_historico(NEW."status"::text));
  END IF;
  IF NEW."atribuidoAUsuarioId" IS DISTINCT FROM OLD."atribuidoAUsuarioId" OR NEW."atribuidoAId" IS DISTINCT FROM OLD."atribuidoAId" THEN
    PERFORM registrar_alteracao_automatica('SUBTAREFA', NEW."id", 'RESPONSAVEL',
      nome_do_responsavel(OLD."atribuidoAUsuarioId", OLD."atribuidoAId"), nome_do_responsavel(NEW."atribuidoAUsuarioId", NEW."atribuidoAId"));
  END IF;
  IF NEW."ativo" IS DISTINCT FROM OLD."ativo" THEN
    PERFORM registrar_alteracao_automatica('SUBTAREFA', NEW."id", CASE WHEN NEW."ativo" THEN 'ATIVADO' ELSE 'DESATIVADO' END, NULL, NULL);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION rotulo_do_status_do_historico(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION data_do_historico(TIMESTAMP) FROM PUBLIC;
REVOKE ALL ON FUNCTION registrar_alteracao_automatica(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION historico_automatico_projeto() FROM PUBLIC;
REVOKE ALL ON FUNCTION historico_automatico_tarefa() FROM PUBLIC;
REVOKE ALL ON FUNCTION historico_automatico_subtarefa() FROM PUBLIC;

CREATE TRIGGER historico_automatico_projeto
AFTER UPDATE OF "nome", "descricao", "numeroProposta", "dataInicio", "dataPrevistaConclusao", "status", "ativo" ON "projetos"
FOR EACH ROW EXECUTE FUNCTION historico_automatico_projeto();

CREATE TRIGGER historico_automatico_tarefa
AFTER UPDATE OF "nome", "descricao", "periodicidade", "comprovanteExigido", "comprovanteQuantidade", "prazo", "status",
  "responsavelUsuarioId", "responsavelId", "ativo" ON "tarefas"
FOR EACH ROW EXECUTE FUNCTION historico_automatico_tarefa();

CREATE TRIGGER historico_automatico_subtarefa
AFTER UPDATE OF "titulo", "descricao", "prazo", "status", "atribuidoAUsuarioId", "atribuidoAId", "ativo" ON "subtarefas"
FOR EACH ROW EXECUTE FUNCTION historico_automatico_subtarefa();

COMMIT;
