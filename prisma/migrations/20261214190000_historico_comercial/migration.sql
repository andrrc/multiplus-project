ALTER TABLE historico_itens DROP CONSTRAINT historico_itens_evento_valido;
ALTER TABLE historico_itens ADD CONSTRAINT historico_itens_evento_valido CHECK (evento IN
  ('CRIADO', 'DUPLICADO', 'EDITADO', 'STATUS', 'PRAZO', 'RESPONSAVEL', 'CANCELADO', 'ATIVADO', 'DESATIVADO', 'COBRANCA', 'PROPOSTA'));

-- A política também cobre edições antigas, sem reescrever a auditoria imutável.
CREATE POLICY historico_comercial ON historico_itens AS RESTRICTIVE FOR SELECT
USING (app_current_perfil() = 'ADMIN' OR (
  evento <> 'PROPOSTA' AND NOT ("projetoId" IS NOT NULL AND evento = 'EDITADO' AND
    (coalesce(antes, '') LIKE 'Proposta: %' OR coalesce(depois, '') LIKE 'Proposta: %'))
));

CREATE OR REPLACE FUNCTION historico_automatico_projeto() RETURNS trigger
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
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'PROPOSTA',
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
