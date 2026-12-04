-- Fase 5.2 — Pasta do Drive do cliente. Um link de pasta por empresa, numa tabela própria: a linha de
-- "clientes" é legível pelo colaborador externo com tarefa na empresa, e o RLS do Postgres é por linha.
BEGIN;

CREATE TABLE "pastas_drive_cliente" (
  "clienteId" TEXT PRIMARY KEY REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  -- Forma canônica gravada pela aplicação; NULL quando a administração remove o link (sem DELETE, RF-039).
  "url" TEXT CHECK ("url" ~ '^https://drive\.google\.com/drive/folders/[A-Za-z0-9_-]{10,200}(\?resourcekey=[A-Za-z0-9_-]{1,200})?$'),
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoPorId" TEXT REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Quem e quando vêm da sessão, nunca do formulário.
CREATE FUNCTION carimbar_pasta_drive_cliente() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."clienteId" IS DISTINCT FROM OLD."clienteId" THEN
    RAISE EXCEPTION 'A pasta não pode mudar de cliente.';
  END IF;
  NEW."atualizadoEm" := CURRENT_TIMESTAMP;
  NEW."atualizadoPorId" := app_current_usuario_id();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION carimbar_pasta_drive_cliente() FROM PUBLIC;
CREATE TRIGGER carimbar_pasta_drive_cliente BEFORE INSERT OR UPDATE ON "pastas_drive_cliente"
FOR EACH ROW EXECUTE FUNCTION carimbar_pasta_drive_cliente();

ALTER TABLE "pastas_drive_cliente" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON "pastas_drive_cliente" TO multiplus_app;

-- Cliente e interno leem a pasta só dos clientes que a política de "clientes" já lhes mostra
-- (o próprio cadastro ativo, ou o cliente de projeto atribuído). O externo nunca lê.
CREATE POLICY pastas_drive_cliente_select ON "pastas_drive_cliente" FOR SELECT USING (
  app_current_perfil() = 'ADMIN' OR (
    app_current_perfil() IN ('CLIENTE', 'ADMIN_INTERNO')
    AND EXISTS (SELECT 1 FROM "clientes" c WHERE c."id" = "pastas_drive_cliente"."clienteId")
  )
);
CREATE POLICY pastas_drive_cliente_insert ON "pastas_drive_cliente" FOR INSERT WITH CHECK (
  app_current_perfil() = 'ADMIN' AND cliente_esta_ativo("clienteId")
);
CREATE POLICY pastas_drive_cliente_update ON "pastas_drive_cliente" FOR UPDATE
  USING (app_current_perfil() = 'ADMIN')
  WITH CHECK (app_current_perfil() = 'ADMIN' AND cliente_esta_ativo("clienteId"));

COMMIT;
