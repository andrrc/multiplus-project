-- Fase 6.2: um resumo por empresa e mês e controle interno de cada entrega.
BEGIN;

ALTER TABLE "configuracoes_notificacao" ADD COLUMN "ultimoSucessoResumoMensalEm" TIMESTAMP(3);

INSERT INTO "preferencias_notificacao" ("id", "perfil", "evento", "email", "inApp", "atualizadoEm")
SELECT gen_random_uuid()::text, perfil, 'RESUMO_MENSAL'::"EventoNotificacao", perfil = 'CLIENTE', false, CURRENT_TIMESTAMP
FROM unnest(enum_range(NULL::"Perfil")) AS perfil;

ALTER TABLE "preferencias_notificacao" ADD CONSTRAINT "resumo_mensal_somente_email"
  CHECK ("evento" <> 'RESUMO_MENSAL' OR (NOT "inApp" AND (NOT "email" OR "perfil" IN ('ADMIN', 'CLIENTE'))));

CREATE TABLE "resumos_mensais" (
  "id" TEXT PRIMARY KEY,
  "clienteId" TEXT NOT NULL REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "mes" DATE NOT NULL CHECK (EXTRACT(DAY FROM "mes") = 1),
  "dados" JSONB NOT NULL,
  "criadoEm" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "enviadoEm" TIMESTAMPTZ(3)
);

CREATE UNIQUE INDEX "resumos_mensais_clienteId_mes_key" ON "resumos_mensais" ("clienteId", "mes");

CREATE TABLE "envios_resumos_mensais" (
  "resumoId" TEXT NOT NULL REFERENCES "resumos_mensais"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "usuarioId" TEXT NOT NULL REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "enviadoEm" TIMESTAMPTZ(3),
  CONSTRAINT "envios_resumos_mensais_pkey" PRIMARY KEY ("resumoId", "usuarioId")
);

CREATE INDEX "envios_resumos_mensais_usuarioId_idx" ON "envios_resumos_mensais" ("usuarioId");

ALTER TABLE "resumos_mensais" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resumos_mensais" FORCE ROW LEVEL SECURITY;
ALTER TABLE "envios_resumos_mensais" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "envios_resumos_mensais" FORCE ROW LEVEL SECURITY;

REVOKE ALL ON "resumos_mensais", "envios_resumos_mensais" FROM PUBLIC, multiplus_app;
GRANT SELECT ON "resumos_mensais" TO multiplus_app;

CREATE POLICY resumos_mensais_leitura ON "resumos_mensais" FOR SELECT TO multiplus_app USING (
  app_current_perfil() = 'ADMIN'
  OR (
    app_current_perfil() = 'CLIENTE' AND "enviadoEm" IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "usuarios" u
      JOIN "clientes" c ON c."id" = u."clienteId"
      WHERE u."id" = app_current_usuario_id() AND u."perfil" = 'CLIENTE' AND u."ativo" AND c."ativo"
        AND c."id" = "resumos_mensais"."clienteId"
    )
  )
);

COMMIT;
