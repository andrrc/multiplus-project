BEGIN;

ALTER TABLE "tarefas"
  ADD COLUMN "visitaAgendada" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "horaVisitaMinutos" INTEGER,
  ADD CONSTRAINT "tarefas_hora_visita_valida" CHECK (
    "horaVisitaMinutos" IS NULL OR (
      "visitaAgendada" AND "prazo" IS NOT NULL AND "horaVisitaMinutos" BETWEEN 0 AND 1439
    )
  );

UPDATE "tarefas" SET "visitaAgendada" = true WHERE "status" = 'Visita/reunião agendada';

CREATE FUNCTION manter_agendamento_da_visita() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW."status" = 'Visita/reunião agendada' THEN
    NEW."visitaAgendada" := true;
  ELSIF TG_OP = 'UPDATE' AND NEW."status" IN ('Concluído', 'Cancelado') THEN
    NEW."visitaAgendada" := OLD."visitaAgendada";
    NEW."horaVisitaMinutos" := OLD."horaVisitaMinutos";
  ELSE
    NEW."visitaAgendada" := false;
    NEW."horaVisitaMinutos" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tarefas_manter_agendamento_da_visita
BEFORE INSERT OR UPDATE OF "status", "visitaAgendada", "horaVisitaMinutos", "prazo" ON "tarefas"
FOR EACH ROW EXECUTE FUNCTION manter_agendamento_da_visita();

CREATE FUNCTION descricao_do_agendamento(p_visita BOOLEAN, p_hora INTEGER) RETURNS TEXT
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN NOT p_visita THEN 'Agendamento: sem visita ou reunião'
    WHEN p_hora IS NULL THEN 'Agendamento: visita ou reunião sem horário'
    ELSE 'Horário da visita ou reunião: ' || lpad((p_hora / 60)::text, 2, '0') || ':' || lpad((p_hora % 60)::text, 2, '0')
  END
$$;

CREATE FUNCTION registrar_agendamento_da_visita() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."horaVisitaMinutos" IS NOT NULL THEN
      PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'EDITADO',
        NULL, descricao_do_agendamento(NEW."visitaAgendada", NEW."horaVisitaMinutos"));
    END IF;
  ELSIF OLD."visitaAgendada" IS DISTINCT FROM NEW."visitaAgendada"
     OR OLD."horaVisitaMinutos" IS DISTINCT FROM NEW."horaVisitaMinutos" THEN
    PERFORM registrar_alteracao_automatica('TAREFA', NEW."id", 'EDITADO',
      descricao_do_agendamento(OLD."visitaAgendada", OLD."horaVisitaMinutos"),
      descricao_do_agendamento(NEW."visitaAgendada", NEW."horaVisitaMinutos"));
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tarefas_registrar_agendamento_da_visita
AFTER INSERT OR UPDATE ON "tarefas"
FOR EACH ROW EXECUTE FUNCTION registrar_agendamento_da_visita();

CREATE FUNCTION definir_hora_visita_pelo_interno(p_tarefa_id TEXT, p_hora INTEGER) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  atual "tarefas"%ROWTYPE;
BEGIN
  IF app_current_perfil() IS DISTINCT FROM 'ADMIN_INTERNO'
    OR NOT EXISTS (
      SELECT 1 FROM "usuarios"
      WHERE "id" = app_current_usuario_id() AND "ativo" AND "perfil" = 'ADMIN_INTERNO'
    )
    OR NOT interno_atribuido_ao_item_do_comprovante(p_tarefa_id, NULL)
  THEN
    RAISE EXCEPTION 'Sem permissão para editar o horário desta visita.';
  END IF;

  SELECT * INTO atual FROM "tarefas" WHERE "id" = p_tarefa_id AND "ativo" FOR UPDATE;
  IF NOT FOUND OR NOT interno_atribuido_ao_projeto(atual."projetoId") THEN
    RAISE EXCEPTION 'Sem permissão para editar o horário desta visita.';
  END IF;
  IF atual."status" <> 'Visita/reunião agendada' THEN
    RAISE EXCEPTION 'A tarefa precisa estar com visita ou reunião agendada para editar o horário.';
  END IF;
  IF atual."periodicidade" IS NOT NULL OR atual."serieId" IS NOT NULL THEN
    RAISE EXCEPTION 'O horário de tarefa recorrente só pode ser alterado pela administração.';
  END IF;
  IF EXISTS (SELECT 1 FROM "solicitacoes_conclusao" WHERE "tarefaId" = p_tarefa_id AND "status" = 'PENDENTE') THEN
    RAISE EXCEPTION 'Há um pedido de conclusão aguardando decisão: decida antes de alterar o horário.';
  END IF;
  IF p_hora IS NOT NULL AND (p_hora NOT BETWEEN 0 AND 1439 OR atual."prazo" IS NULL) THEN
    RAISE EXCEPTION 'Informe um horário entre 00:00 e 23:59 para uma visita com data.';
  END IF;
  IF p_hora IS NOT DISTINCT FROM atual."horaVisitaMinutos" THEN RETURN; END IF;

  PERFORM set_config('app.edicao_interno', 'TAREFA:' || p_tarefa_id, true);
  UPDATE "tarefas" SET "horaVisitaMinutos" = p_hora, "atualizadoEm" = CURRENT_TIMESTAMP WHERE "id" = p_tarefa_id;
  PERFORM set_config('app.edicao_interno', '', true);
END;
$$;

REVOKE ALL ON FUNCTION manter_agendamento_da_visita(), descricao_do_agendamento(BOOLEAN, INTEGER),
  registrar_agendamento_da_visita(), definir_hora_visita_pelo_interno(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION definir_hora_visita_pelo_interno(TEXT, INTEGER) TO multiplus_app;

COMMIT;
