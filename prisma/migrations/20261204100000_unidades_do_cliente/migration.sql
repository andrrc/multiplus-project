-- Fase 5.1. O vínculo opcional preserva PF, legados sem mapa e a versão anterior durante o deploy.
BEGIN;

CREATE FUNCTION cnpj_normalizado_valido(p_cnpj TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
DECLARE
  soma INT;
  resto INT;
BEGIN
  IF p_cnpj !~ '^[A-Z0-9]{12}[0-9]{2}$' OR p_cnpj ~ '^([0-9])\1{13}$' THEN
    RETURN FALSE;
  END IF;
  FOR tamanho IN 12..13 LOOP
    SELECT sum((ascii(substr(p_cnpj, i, 1)) - 48) * (2 + (tamanho - i) % 8))
    INTO soma FROM generate_series(1, tamanho) AS i;
    resto := soma % 11;
    IF substr(p_cnpj, tamanho + 1, 1)::int <> (CASE WHEN resto < 2 THEN 0 ELSE 11 - resto END) THEN
      RETURN FALSE;
    END IF;
  END LOOP;
  RETURN TRUE;
END;
$$;
REVOKE ALL ON FUNCTION cnpj_normalizado_valido(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cnpj_normalizado_valido(TEXT) TO multiplus_app;

CREATE TABLE "unidades_cliente" (
  "id" TEXT PRIMARY KEY,
  "clienteId" TEXT NOT NULL REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "nome" TEXT NOT NULL CHECK (length(btrim("nome")) BETWEEN 1 AND 120),
  "cnpj" TEXT NOT NULL CHECK (cnpj_normalizado_valido("cnpj")),
  "principal" BOOLEAN NOT NULL DEFAULT FALSE,
  "ativo" BOOLEAN NOT NULL DEFAULT TRUE,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "unidades_cliente_cnpj_key" UNIQUE ("cnpj"),
  CONSTRAINT "unidades_cliente_clienteId_id_key" UNIQUE ("clienteId", "id")
);
CREATE UNIQUE INDEX "unidades_cliente_principal_key" ON "unidades_cliente"("clienteId") WHERE "principal";

ALTER TABLE "projetos" ADD COLUMN "unidadeId" TEXT;
ALTER TABLE "projetos" ADD CONSTRAINT "projetos_clienteId_unidadeId_fkey"
  FOREIGN KEY ("clienteId", "unidadeId") REFERENCES "unidades_cliente"("clienteId", "id");
CREATE INDEX "projetos_clienteId_unidadeId_idx" ON "projetos"("clienteId", "unidadeId");

-- O CNPJ cadastral dá origem à unidade principal. Projetos esperam a confirmação da Talita.
WITH normalizados AS (
  SELECT "id", "tipo", upper(regexp_replace("cnpj", '[./[:space:]-]', '', 'g')) AS cnpj
  FROM "clientes" WHERE "cnpj" IS NOT NULL
), validos AS (
  SELECT *, count(*) OVER (PARTITION BY cnpj) AS ocorrencias
  FROM normalizados WHERE cnpj_normalizado_valido(cnpj)
)
INSERT INTO "unidades_cliente" ("id", "clienteId", "nome", "cnpj", "principal")
SELECT 'principal-' || "id", "id", 'Unidade principal', cnpj, TRUE
FROM validos WHERE "tipo" = 'PESSOA_JURIDICA' AND ocorrencias = 1;

ALTER TABLE "unidades_cliente" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "unidades_cliente" TO multiplus_app;

CREATE POLICY unidades_cliente_select ON "unidades_cliente" FOR SELECT USING (
  app_current_perfil() = 'ADMIN' OR (
    app_current_perfil() = 'CLIENTE' AND "ativo" AND EXISTS (
      SELECT 1 FROM "clientes" c JOIN "usuarios" u ON u."clienteId" = c."id"
      WHERE c."id" = "unidades_cliente"."clienteId" AND c."ativo" AND u."id" = app_current_usuario_id() AND u."ativo"
    )
  )
);
CREATE POLICY unidades_cliente_insert ON "unidades_cliente" FOR INSERT WITH CHECK (
  app_current_perfil() = 'ADMIN' AND NOT "principal"
);
CREATE POLICY unidades_cliente_update ON "unidades_cliente" FOR UPDATE
  USING (app_current_perfil() = 'ADMIN') WITH CHECK (app_current_perfil() = 'ADMIN');

CREATE FUNCTION validar_unidade_cliente() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW."id", NEW."clienteId", NEW."cnpj", NEW."principal") IS DISTINCT FROM
       (OLD."id", OLD."clienteId", OLD."cnpj", OLD."principal") THEN
      RAISE EXCEPTION 'A identidade da unidade não pode ser alterada.';
    END IF;
    IF OLD."ativo" AND NOT NEW."ativo" THEN
      IF OLD."principal" THEN
        RAISE EXCEPTION 'A unidade principal não pode ser desativada.';
      END IF;
      IF EXISTS (SELECT 1 FROM "projetos" WHERE "clienteId" = OLD."clienteId" AND "unidadeId" = OLD."id" AND "ativo") THEN
        RAISE EXCEPTION 'A unidade ainda tem projetos ativos.';
      END IF;
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM "clientes" WHERE "id" = NEW."clienteId" AND "tipo" = 'PESSOA_JURIDICA'
        AND (NEW."principal" OR "ativo")) THEN
      RAISE EXCEPTION 'Unidades exigem uma pessoa jurídica ativa.';
    END IF;
    IF NOT NEW."principal" AND EXISTS (SELECT 1 FROM "clientes"
        WHERE upper(regexp_replace("cnpj", '[./[:space:]-]', '', 'g')) = NEW."cnpj") THEN
      RAISE EXCEPTION 'Este CNPJ já está cadastrado.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER validar_unidade_cliente BEFORE INSERT OR UPDATE ON "unidades_cliente"
FOR EACH ROW EXECUTE FUNCTION validar_unidade_cliente();
REVOKE ALL ON FUNCTION validar_unidade_cliente() FROM PUBLIC;

CREATE FUNCTION sincronizar_unidade_principal() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cnpj_normalizado TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM "unidades_cliente" WHERE "clienteId" = NEW."id") THEN
    RAISE EXCEPTION 'O tipo e o CNPJ de um cliente com unidades não podem ser alterados.';
  END IF;
  cnpj_normalizado := upper(regexp_replace(NEW."cnpj", '[./[:space:]-]', '', 'g'));
  IF NEW."tipo" = 'PESSOA_JURIDICA' AND cnpj_normalizado_valido(cnpj_normalizado) THEN
    IF EXISTS (SELECT 1 FROM "clientes" WHERE "id" <> NEW."id"
        AND upper(regexp_replace("cnpj", '[./[:space:]-]', '', 'g')) = cnpj_normalizado) THEN
      RAISE unique_violation USING MESSAGE = 'Este CNPJ já está cadastrado.', CONSTRAINT = 'unidades_cliente_cnpj_key';
    END IF;
    INSERT INTO "unidades_cliente" ("id", "clienteId", "nome", "cnpj", "principal")
    VALUES ('principal-' || NEW."id", NEW."id", 'Unidade principal', cnpj_normalizado, TRUE);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER criar_unidade_principal AFTER INSERT ON "clientes"
FOR EACH ROW EXECUTE FUNCTION sincronizar_unidade_principal();
CREATE TRIGGER sincronizar_unidade_principal AFTER UPDATE OF "tipo", "cnpj" ON "clientes"
FOR EACH ROW WHEN ((NEW."tipo", NEW."cnpj") IS DISTINCT FROM (OLD."tipo", OLD."cnpj"))
EXECUTE FUNCTION sincronizar_unidade_principal();
REVOKE ALL ON FUNCTION sincronizar_unidade_principal() FROM PUBLIC;

CREATE FUNCTION validar_unidade_projeto() RETURNS TRIGGER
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
CREATE TRIGGER validar_unidade_projeto BEFORE INSERT OR UPDATE OF "clienteId", "unidadeId", "ativo" ON "projetos"
FOR EACH ROW EXECUTE FUNCTION validar_unidade_projeto();
REVOKE ALL ON FUNCTION validar_unidade_projeto() FROM PUBLIC;

CREATE FUNCTION historico_unidade_projeto() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'EDITADO',
    'Unidade: ' || COALESCE((SELECT "nome" FROM "unidades_cliente" WHERE "id" = OLD."unidadeId"), 'sem vínculo'),
    'Unidade: ' || (SELECT "nome" FROM "unidades_cliente" WHERE "id" = NEW."unidadeId"));
  RETURN NULL;
END;
$$;
CREATE TRIGGER historico_unidade_projeto AFTER UPDATE OF "unidadeId" ON "projetos"
FOR EACH ROW WHEN (NEW."unidadeId" IS DISTINCT FROM OLD."unidadeId")
EXECUTE FUNCTION historico_unidade_projeto();
REVOKE ALL ON FUNCTION historico_unidade_projeto() FROM PUBLIC;

COMMIT;
