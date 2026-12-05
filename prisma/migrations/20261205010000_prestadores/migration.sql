-- Colaborador externo prestador de serviço (docs/analises/externo-prestador-de-servico.md, decisões 1a a 5a).
--
-- O externo é de um cliente (pessoa envolvida, ADR-007) ou de um prestador de serviço, nunca dos dois. O externo de prestador
-- não tem pessoa envolvida, então `externo_de_outra_empresa` já o deixa receber tarefa de qualquer cliente (decisão 2a). Quem
-- recusa item novo para prestador desativado é o servidor, como no externo antigo sem empresa (decisão 4a).
BEGIN;

CREATE TABLE "prestadores" (
  "id" TEXT PRIMARY KEY,
  "nome" TEXT NOT NULL CHECK (btrim("nome") <> '' AND char_length("nome") <= 200),
  -- Opcional; quando informado, na forma normalizada e único.
  "cnpj" TEXT CHECK (cnpj_normalizado_valido("cnpj")),
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "prestadores_cnpj_key" UNIQUE ("cnpj")
);

ALTER TABLE "usuarios" ADD COLUMN "prestadorId" TEXT;
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_prestadorId_fkey"
  FOREIGN KEY ("prestadorId") REFERENCES "prestadores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "usuarios_prestadorId_idx" ON "usuarios"("prestadorId");
-- Só o externo tem prestador, e nunca junto de uma pessoa envolvida.
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_prestador_so_externo" CHECK (
  "prestadorId" IS NULL OR ("perfil" = 'ADMIN_EXTERNO' AND "pessoaEnvolvidaId" IS NULL)
);

ALTER TABLE "prestadores" ENABLE ROW LEVEL SECURITY;
-- Sem DELETE (RF-039): o prestador é desativado.
GRANT SELECT, INSERT, UPDATE ON "prestadores" TO multiplus_app;

-- A administração e o interno leem todos; o externo, só o próprio (pela própria linha de "usuarios"); o cliente, nenhum.
CREATE POLICY prestadores_select ON "prestadores" FOR SELECT USING (
  app_current_perfil() IN ('ADMIN', 'ADMIN_INTERNO')
  OR (
    app_current_perfil() = 'ADMIN_EXTERNO'
    AND EXISTS (SELECT 1 FROM "usuarios" u WHERE u."id" = app_current_usuario_id() AND u."prestadorId" = "prestadores"."id")
  )
);
CREATE POLICY prestadores_insert ON "prestadores" FOR INSERT WITH CHECK (app_current_perfil() = 'ADMIN');
CREATE POLICY prestadores_update ON "prestadores" FOR UPDATE
  USING (app_current_perfil() = 'ADMIN')
  WITH CHECK (app_current_perfil() = 'ADMIN');

COMMIT;
