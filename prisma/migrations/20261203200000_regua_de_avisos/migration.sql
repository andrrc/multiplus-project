-- Fase 6.1: régua de avisos de prazo (docs/analises/fase6-avisos-e-preferencias.md, decisões 1a, 2a, 3a e 5a).
-- A configuração ganha o lembrete na véspera, o aviso de atraso a cada N dias, a escalada à administração após N dias de atraso
-- e o horário do envio. A regra de quem recebe o quê fica na aplicação (src/lib/regua-prazo.ts e src/lib/notificacoes.ts).

ALTER TABLE "configuracoes_notificacao"
  ADD COLUMN "lembreteVespera" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "avisoAtrasoACadaDias" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "escalarAdminAposDias" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "horarioEnvio" INTEGER NOT NULL DEFAULT 8,
  ADD COLUMN "reguaIniciadaEm" TIMESTAMP(3);

-- Os mesmos limites que a tela e o servidor conferem. Um valor antigo acima do novo teto é trazido para o teto antes da CHECK.
UPDATE "configuracoes_notificacao" SET "diasAntecedenciaPadrao" = 60 WHERE "diasAntecedenciaPadrao" > 60;
ALTER TABLE "configuracoes_notificacao"
  ADD CONSTRAINT "configuracoes_notificacao_antecedencia_valida" CHECK ("diasAntecedenciaPadrao" BETWEEN 1 AND 60),
  ADD CONSTRAINT "configuracoes_notificacao_atraso_valido" CHECK ("avisoAtrasoACadaDias" BETWEEN 1 AND 30),
  ADD CONSTRAINT "configuracoes_notificacao_escalada_valida" CHECK ("escalarAdminAposDias" BETWEEN 1 AND 60),
  ADD CONSTRAINT "configuracoes_notificacao_horario_valido" CHECK ("horarioEnvio" IN (7, 8, 9));

-- Prazo vencido: e-mail e sistema para administração, interno e externo; desligado para o cliente (o escalonamento ao cliente
-- fica para a Fase 5, decisão 4a).
INSERT INTO "preferencias_notificacao" ("id", "perfil", "evento", "email", "inApp", "atualizadoEm")
SELECT gen_random_uuid()::text, perfil, 'PRAZO_VENCIDO'::"EventoNotificacao", perfil <> 'CLIENTE', perfil <> 'CLIENTE', CURRENT_TIMESTAMP
FROM unnest(enum_range(NULL::"Perfil")) AS perfil
ON CONFLICT ("perfil", "evento") DO NOTHING;
