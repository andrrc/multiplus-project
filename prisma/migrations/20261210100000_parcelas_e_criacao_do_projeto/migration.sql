-- Detalhe do projeto como no protótipo 04-projeto: parcelas do valor contratado e "Criado por".
-- Análise aprovada em 2026-12-09: docs/analises/projeto-parcelas-e-criado-por.md.
--
--  1. valores_projeto ganha quantidadeParcelas (opcional, 1 a 120, parcelas iguais). A tabela já é só do ADMIN pela RLS,
--     então a coluna nova herda a mesma proteção; sem backfill (nulo = não informado).
--  2. A criação do projeto entra no histórico por gatilho AFTER INSERT, seja qual for o caminho da escrita: evento CRIADO,
--     ou DUPLICADO quando a duplicação sinaliza app.projeto_duplicado_de (local à transação) com o id do original.
--     Projetos antigos ficam sem o evento: não há como saber quem os criou.

BEGIN;

ALTER TABLE "valores_projeto" ADD COLUMN "quantidadeParcelas" INTEGER;
ALTER TABLE "valores_projeto" ADD CONSTRAINT "valores_projeto_quantidadeParcelas_intervalo"
  CHECK ("quantidadeParcelas" IS NULL OR "quantidadeParcelas" BETWEEN 1 AND 120);

CREATE FUNCTION historico_criacao_projeto() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  origem_id TEXT := NULLIF(current_setting('app.projeto_duplicado_de', true), '');
  origem_nome TEXT;
BEGIN
  IF origem_id IS NOT NULL THEN
    SELECT p."nome" INTO origem_nome FROM "projetos" p WHERE p."id" = origem_id;
  END IF;
  IF origem_nome IS NOT NULL THEN
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'DUPLICADO', origem_nome, NEW."nome");
  ELSE
    PERFORM registrar_alteracao_automatica('PROJETO', NEW."id", 'CRIADO', NULL, NEW."nome");
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION historico_criacao_projeto() FROM PUBLIC;

CREATE TRIGGER historico_criacao_projeto
AFTER INSERT ON "projetos"
FOR EACH ROW EXECUTE FUNCTION historico_criacao_projeto();

COMMIT;
