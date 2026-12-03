-- Fase 4b-2: avisos com contexto e ações diretas. Análise aprovada: docs/analises/fase4-avisos-com-contexto.md.
--
-- O aviso passa a guardar a qual item (projeto, tarefa ou subtarefa) ele se refere, só com o id. O cliente, o projeto e o trecho
-- do comentário são lidos na hora, na consulta de quem abre a caixa, e por isso seguem o RLS dessa pessoa: nenhum nome ou texto é
-- copiado para o aviso. Os avisos já existentes ficam sem alvo (a caixa mostra só os últimos 90 dias).
-- A tabela já tem RLS e GRANT (migration 20260917160000); colunas novas herdam os dois.

CREATE TYPE "AlvoAviso" AS ENUM ('PROJETO', 'TAREFA', 'SUBTAREFA');

ALTER TABLE "notificacoes"
  ADD COLUMN "alvoTipo" "AlvoAviso",
  ADD COLUMN "alvoId" TEXT;

-- Tipo e id andam juntos: ou o aviso tem alvo completo, ou não tem alvo.
ALTER TABLE "notificacoes"
  ADD CONSTRAINT "notificacoes_alvo_completo" CHECK (("alvoTipo" IS NULL) = ("alvoId" IS NULL));
