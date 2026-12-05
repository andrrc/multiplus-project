-- Fase 5.5 — "Ver como o cliente". Registro de cada página do portal que a administração abre na visão de uma
-- empresa (docs/analises/fase5-5-ver-como-cliente.md, decisão 5a). Só a administração grava e lê; ninguém altera
-- nem apaga. Quem e quando vêm da sessão, nunca da aplicação. Usuário não é apagado no sistema (RF-039): o CASCADE só
-- serve à limpeza dos testes.
BEGIN;

CREATE TABLE "visualizacoes_como_cliente" (
  "id" TEXT PRIMARY KEY,
  "administradorId" TEXT NOT NULL REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "clienteId" TEXT NOT NULL REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  -- Usuário CLIENTE da empresa usado na leitura somente leitura.
  "usuarioClienteId" TEXT NOT NULL REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "pagina" TEXT NOT NULL CHECK ("pagina" IN ('PAINEL', 'PROJETOS', 'PROJETO', 'RELATORIOS', 'RELATORIO_PDF', 'RESUMO_PDF')),
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "visualizacoes_como_cliente_clienteId_criadoEm_idx" ON "visualizacoes_como_cliente" ("clienteId", "criadoEm" DESC);

-- A administradora é sempre a da sessão, a data é a do banco e o usuário usado precisa ser CLIENTE da mesma empresa.
CREATE FUNCTION carimbar_visualizacao_como_cliente() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW."administradorId" := app_current_usuario_id();
  NEW."criadoEm" := CURRENT_TIMESTAMP;
  IF NEW."administradorId" IS NULL THEN
    RAISE EXCEPTION 'Visualização sem usuário na sessão.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "usuarios" u
    WHERE u."id" = NEW."usuarioClienteId" AND u."perfil" = 'CLIENTE' AND u."clienteId" = NEW."clienteId"
  ) THEN
    RAISE EXCEPTION 'O usuário da visão precisa ser cliente da mesma empresa.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION carimbar_visualizacao_como_cliente() FROM PUBLIC;
CREATE TRIGGER carimbar_visualizacao_como_cliente BEFORE INSERT ON "visualizacoes_como_cliente"
FOR EACH ROW EXECUTE FUNCTION carimbar_visualizacao_como_cliente();

ALTER TABLE "visualizacoes_como_cliente" ENABLE ROW LEVEL SECURITY;
-- Sem UPDATE nem DELETE: o registro não muda depois de gravado.
GRANT SELECT, INSERT ON "visualizacoes_como_cliente" TO multiplus_app;

CREATE POLICY visualizacoes_como_cliente_select ON "visualizacoes_como_cliente" FOR SELECT USING (
  app_current_perfil() = 'ADMIN'
);
CREATE POLICY visualizacoes_como_cliente_insert ON "visualizacoes_como_cliente" FOR INSERT WITH CHECK (
  app_current_perfil() = 'ADMIN'
);

COMMIT;
