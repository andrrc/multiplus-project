-- Fase 5.1, segunda parte: com a versão do app que escolhe a unidade já no ar, o banco passa a recusar
-- projeto sem unidade de cliente que tenha unidade ativa, inclusive em inserção SQL direta e na troca de
-- cliente. Pessoa física e PJ sem nenhuma unidade (CNPJ antigo inválido ou repetido) seguem sem vínculo,
-- porque não há unidade a escolher. Projetos legados sem vínculo continuam editáveis até o mapa da Talita.
BEGIN;

-- SECURITY DEFINER para a regra não depender do RLS de quem grava: a política de leitura de
-- unidades só mostra linhas à administração e ao próprio cliente.
CREATE FUNCTION cliente_tem_unidade_ativa(p_cliente_id TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM "unidades_cliente" WHERE "clienteId" = p_cliente_id AND "ativo");
$$;
REVOKE ALL ON FUNCTION cliente_tem_unidade_ativa(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cliente_tem_unidade_ativa(TEXT) TO multiplus_app;

-- Corpo partindo de 20261204100000_unidades_do_cliente; o acréscimo é o bloco "Exigência".
CREATE OR REPLACE FUNCTION validar_unidade_projeto() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  unidade_ativa BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NOT OLD."ativo" AND NEW."ativo" AND NEW."unidadeId" IS DISTINCT FROM OLD."unidadeId"
       AND app_current_perfil() IS NOT NULL THEN
      RAISE EXCEPTION 'RF-039: o vínculo à unidade não pode mudar na reativação do projeto.';
    END IF;
    IF NEW."unidadeId" IS NULL AND OLD."unidadeId" IS NOT NULL THEN
      RAISE EXCEPTION 'Escolha outra unidade para o projeto.';
    END IF;
    IF (NEW."clienteId", NEW."unidadeId") IS NOT DISTINCT FROM (OLD."clienteId", OLD."unidadeId")
       AND (NOT NEW."ativo" OR OLD."ativo") THEN
      RETURN NEW;
    END IF;
  END IF;
  -- Exigência: projeto novo, ou que muda de cliente, precisa de unidade quando o cliente tem uma ativa.
  IF NEW."unidadeId" IS NULL
     AND (TG_OP = 'INSERT' OR NEW."clienteId" IS DISTINCT FROM OLD."clienteId")
     AND cliente_tem_unidade_ativa(NEW."clienteId") THEN
    RAISE EXCEPTION 'Escolha uma unidade ativa deste cliente.';
  END IF;
  IF NEW."unidadeId" IS NOT NULL THEN
    -- O lock conflita com a desativação e fecha a janela entre conferir e gravar.
    SELECT "ativo" INTO unidade_ativa FROM "unidades_cliente"
    WHERE "clienteId" = NEW."clienteId" AND "id" = NEW."unidadeId" FOR SHARE;
    IF unidade_ativa IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Escolha uma unidade ativa deste cliente.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION validar_unidade_projeto() FROM PUBLIC;

COMMIT;
