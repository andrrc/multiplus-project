CREATE TABLE "configuracoes_instrucoes" (
  "id" INTEGER NOT NULL DEFAULT 1 PRIMARY KEY CHECK ("id" = 1),
  "videoUrl" TEXT,
  "contatoGeralNome" TEXT,
  "contatoGeralTelefone" TEXT,
  "contatoGeralEmail" TEXT,
  "politicaPrivacidadeUrl" TEXT,
  "atualizadoEm" TIMESTAMP(3) NOT NULL
);

INSERT INTO "configuracoes_instrucoes" ("id", "atualizadoEm") VALUES (1, CURRENT_TIMESTAMP);

CREATE TABLE "modelos_instrucao" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "titulo" TEXT NOT NULL CHECK (char_length(btrim("titulo")) BETWEEN 1 AND 120),
  "chave" TEXT NOT NULL UNIQUE,
  "nomeOriginal" TEXT NOT NULL,
  "tipo" TEXT NOT NULL CHECK ("tipo" IN (
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword'
  )),
  "tamanhoBytes" INTEGER NOT NULL CHECK ("tamanhoBytes" BETWEEN 1 AND 10485760),
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "criadoPorId" TEXT NOT NULL REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "modelos_instrucao_criadoPorId_idx" ON "modelos_instrucao"("criadoPorId");

ALTER TABLE "configuracoes_instrucoes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "modelos_instrucao" ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON "configuracoes_instrucoes" TO multiplus_app;
GRANT SELECT, INSERT ON "modelos_instrucao" TO multiplus_app;
GRANT UPDATE ("ativo") ON "modelos_instrucao" TO multiplus_app;

CREATE POLICY configuracoes_instrucoes_select ON "configuracoes_instrucoes" FOR SELECT TO multiplus_app
  USING (app_current_perfil() IN ('ADMIN', 'ADMIN_EXTERNO'));
CREATE POLICY configuracoes_instrucoes_update ON "configuracoes_instrucoes" FOR UPDATE TO multiplus_app
  USING (app_current_perfil() = 'ADMIN') WITH CHECK (app_current_perfil() = 'ADMIN');
CREATE POLICY modelos_instrucao_select ON "modelos_instrucao" FOR SELECT TO multiplus_app
  USING (app_current_perfil() = 'ADMIN' OR (app_current_perfil() = 'ADMIN_EXTERNO' AND "ativo"));
CREATE POLICY modelos_instrucao_insert ON "modelos_instrucao" FOR INSERT TO multiplus_app
  WITH CHECK (app_current_perfil() = 'ADMIN' AND "criadoPorId" = app_current_usuario_id() AND "ativo");
CREATE POLICY modelos_instrucao_update ON "modelos_instrucao" FOR UPDATE TO multiplus_app
  USING (app_current_perfil() = 'ADMIN' AND "ativo")
  WITH CHECK (app_current_perfil() = 'ADMIN' AND NOT "ativo");

-- Serializa cadastros concorrentes pela linha única antes de contar os modelos ativos.
-- A atualização da linha também impede que uma transação com snapshot antigo ultrapasse o limite.
CREATE FUNCTION limitar_modelos_instrucao() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF app_current_perfil() = 'ADMIN' AND NEW."ativo" THEN
    UPDATE "configuracoes_instrucoes" SET "atualizadoEm" = "atualizadoEm" WHERE "id" = 1;
    IF (SELECT count(*) FROM "modelos_instrucao" WHERE "ativo") >= 10 THEN
      RAISE EXCEPTION 'As Instruções aceitam no máximo 10 modelos ativos.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER modelos_instrucao_limite BEFORE INSERT ON "modelos_instrucao"
  FOR EACH ROW EXECUTE FUNCTION limitar_modelos_instrucao();
REVOKE ALL ON FUNCTION limitar_modelos_instrucao() FROM PUBLIC;

-- Cada subtarefa precisa pertencer ao próprio externo, mesmo quando ele tem acesso à tarefa pai.
CREATE FUNCTION contatos_do_externo()
RETURNS TABLE (nome TEXT, telefone TEXT, itens JSONB)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH externo AS (
    SELECT u."id", u."pessoaEnvolvidaId"
    FROM "usuarios" u
    WHERE app_current_perfil() = 'ADMIN_EXTERNO' AND u."id" = app_current_usuario_id()
      AND u."perfil" = 'ADMIN_EXTERNO' AND u."ativo"
  ),
  itens_do_externo AS (
    SELECT t."id", t."nome", t."projetoId"
    FROM externo e
    JOIN "tarefas" t ON t."ativo" AND t."status" NOT IN ('Concluído', 'Cancelado') AND (
      t."responsavelUsuarioId" = e."id" OR t."responsavelId" = e."pessoaEnvolvidaId"
      OR EXISTS (
        SELECT 1 FROM "atribuicoes" a
        WHERE a."usuarioId" = e."id" AND a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = t."id"
      )
    )
    UNION ALL
    SELECT s."id", s."titulo", t."projetoId"
    FROM externo e
    JOIN "subtarefas" s ON s."ativo" AND s."status" NOT IN ('CONCLUIDO', 'CANCELADO')
      AND (s."atribuidoAUsuarioId" = e."id" OR s."atribuidoAId" = e."pessoaEnvolvidaId")
    JOIN "tarefas" t ON t."id" = s."tarefaId" AND t."ativo"
  )
  SELECT u."nome", u."telefone", jsonb_agg(jsonb_build_object('id', i."id", 'nome', i."nome") ORDER BY i."nome", i."id")
  FROM itens_do_externo i
  JOIN "projetos" p ON p."id" = i."projetoId" AND p."ativo"
  JOIN "clientes" c ON c."id" = p."clienteId" AND c."ativo"
  JOIN "atribuicoes" a ON a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = i."projetoId"
  JOIN "usuarios" u ON u."id" = a."usuarioId" AND u."perfil" = 'ADMIN_INTERNO' AND u."ativo"
  GROUP BY u."id"
  ORDER BY u."nome", u."id";
$$;

REVOKE ALL ON FUNCTION contatos_do_externo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION contatos_do_externo() TO multiplus_app;
