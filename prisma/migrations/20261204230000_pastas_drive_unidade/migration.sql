-- Fase 5.2b — pasta do Drive por unidade (docs/analises/fase5-2b-pasta-drive-por-unidade.md). Um link por unidade,
-- no molde de "pastas_drive_cliente": só a administração grava, quem e quando vêm da sessão e remover esvazia o
-- link (sem DELETE, RF-039). O cliente lê só as unidades ativas da própria empresa, pelo RLS de "unidades_cliente".
-- O interno e o externo não leem (decisão 4a). A unidade sem pasta usa a pasta da empresa.
BEGIN;

CREATE TABLE "pastas_drive_unidade" (
  "unidadeId" TEXT PRIMARY KEY,
  -- Gravado junto para a chave composta garantir que a unidade é deste cliente.
  "clienteId" TEXT NOT NULL,
  "url" TEXT CHECK ("url" ~ '^https://drive\.google\.com/drive/folders/[A-Za-z0-9_-]{10,200}(\?resourcekey=[A-Za-z0-9_-]{1,200})?$'),
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoPorId" TEXT REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "pastas_drive_unidade_clienteId_unidadeId_key" UNIQUE ("clienteId", "unidadeId"),
  CONSTRAINT "pastas_drive_unidade_unidade_fkey" FOREIGN KEY ("clienteId", "unidadeId")
    REFERENCES "unidades_cliente"("clienteId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Quem e quando vêm da sessão; a linha não muda de unidade nem de cliente.
CREATE FUNCTION carimbar_pasta_drive_unidade() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."unidadeId", NEW."clienteId") IS DISTINCT FROM (OLD."unidadeId", OLD."clienteId") THEN
    RAISE EXCEPTION 'A pasta não pode mudar de unidade.';
  END IF;
  NEW."atualizadoEm" := CURRENT_TIMESTAMP;
  NEW."atualizadoPorId" := app_current_usuario_id();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION carimbar_pasta_drive_unidade() FROM PUBLIC;
CREATE TRIGGER carimbar_pasta_drive_unidade BEFORE INSERT OR UPDATE ON "pastas_drive_unidade"
FOR EACH ROW EXECUTE FUNCTION carimbar_pasta_drive_unidade();

ALTER TABLE "pastas_drive_unidade" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "pastas_drive_unidade" TO multiplus_app;

-- O cliente lê a pasta só das unidades que a política de "unidades_cliente" já lhe mostra (ativas, da própria
-- empresa ativa, com o usuário ativo).
CREATE POLICY pastas_drive_unidade_select ON "pastas_drive_unidade" FOR SELECT USING (
  app_current_perfil() = 'ADMIN' OR (
    app_current_perfil() = 'CLIENTE'
    AND EXISTS (SELECT 1 FROM "unidades_cliente" u WHERE u."id" = "pastas_drive_unidade"."unidadeId")
  )
);
CREATE POLICY pastas_drive_unidade_insert ON "pastas_drive_unidade" FOR INSERT WITH CHECK (
  app_current_perfil() = 'ADMIN' AND cliente_esta_ativo("clienteId")
  AND EXISTS (SELECT 1 FROM "unidades_cliente" u WHERE u."id" = "pastas_drive_unidade"."unidadeId" AND u."ativo")
);
CREATE POLICY pastas_drive_unidade_update ON "pastas_drive_unidade" FOR UPDATE
  USING (app_current_perfil() = 'ADMIN')
  WITH CHECK (
    app_current_perfil() = 'ADMIN' AND cliente_esta_ativo("clienteId")
    AND EXISTS (SELECT 1 FROM "unidades_cliente" u WHERE u."id" = "pastas_drive_unidade"."unidadeId" AND u."ativo")
  );

COMMIT;
