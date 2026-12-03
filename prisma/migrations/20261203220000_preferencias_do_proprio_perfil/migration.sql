-- Fase 6.3 (docs/analises/fase6-avisos-e-preferencias.md): "Avisos que você recebe", em Meu perfil. Cada perfil passa a LER as
-- preferências do próprio perfil (o que a administração configurou para ele). Alterar continua só com a administração, pela
-- política "preferencias_notificacao_admin" (FOR ALL), que não muda.
CREATE POLICY preferencias_notificacao_proprio_perfil ON "preferencias_notificacao"
  FOR SELECT
  USING ("perfil"::text = app_current_perfil());
