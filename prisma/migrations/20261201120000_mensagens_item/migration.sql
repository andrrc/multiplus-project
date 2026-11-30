BEGIN;
ALTER TYPE "EventoNotificacao" ADD VALUE IF NOT EXISTS 'MENSAGEM_ITEM';
COMMIT;

BEGIN;

-- Conversa de um colaborador externo com a equipe, por item (tarefa ou subtarefa). Cada conversa pertence a um
-- externo ("externoId"): ele escreve e lê só a dele, e a equipe responde a ele. Separada dos comentários internos.
CREATE TABLE "mensagens_item" (
  "id" TEXT PRIMARY KEY,
  "tarefaId" TEXT REFERENCES "tarefas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "subtarefaId" TEXT REFERENCES "subtarefas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "externoId" TEXT NOT NULL REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "externoNome" TEXT NOT NULL,
  "autorId" TEXT REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "autorNome" TEXT NOT NULL,
  "texto" TEXT NOT NULL CHECK (char_length("texto") BETWEEN 1 AND 2000 AND btrim("texto") <> ''),
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls("tarefaId", "subtarefaId") = 1)
);

CREATE INDEX "mensagens_item_tarefaId_externoId_criadoEm_idx" ON "mensagens_item"("tarefaId", "externoId", "criadoEm");
CREATE INDEX "mensagens_item_subtarefaId_externoId_criadoEm_idx" ON "mensagens_item"("subtarefaId", "externoId", "criadoEm");
CREATE INDEX "mensagens_item_externoId_idx" ON "mensagens_item"("externoId");

-- Imutável: sem UPDATE nem DELETE para a role da aplicação (nem GRANT) e um gatilho que recusa o UPDATE de quem
-- ignora o RLS. A escrita só acontece por enviar_mensagem_item.
ALTER TABLE "mensagens_item" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "mensagens_item" FROM multiplus_app;
GRANT SELECT ON "mensagens_item" TO multiplus_app;

CREATE FUNCTION mensagens_item_imutavel() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Mensagem imutável.';
END;
$$;
CREATE TRIGGER mensagens_item_imutavel BEFORE UPDATE ON "mensagens_item"
FOR EACH ROW EXECUTE FUNCTION mensagens_item_imutavel();
REVOKE ALL ON FUNCTION mensagens_item_imutavel() FROM PUBLIC;

-- ADMIN lê tudo; o interno atribuído ao projeto lê as do projeto; o externo lê só a conversa dele, e só enquanto
-- for o responsável pelo item e continuar com o perfil externo (depois de uma troca de responsável, o novo não vê a
-- conversa do anterior; quem passou a ser interno não lê mais o histórico que tinha como externo).
CREATE POLICY mensagens_item_select ON "mensagens_item" FOR SELECT TO multiplus_app USING (
  app_current_perfil() = 'ADMIN'
  OR interno_atribuido_ao_item_do_comprovante("tarefaId", "subtarefaId")
  OR ("externoId" = app_current_usuario_id() AND app_current_perfil() = 'ADMIN_EXTERNO' AND colaborador_responsavel_pelo_item(
    CASE WHEN "tarefaId" IS NOT NULL THEN 'TAREFA' ELSE 'SUBTAREFA' END, COALESCE("tarefaId", "subtarefaId")))
);

-- O mesmo critério de colaborador_responsavel_pelo_item para o perfil externo, mas para um usuário informado
-- (a equipe precisa saber a quem a conversa pertence). Uso interno das funções abaixo: sem GRANT.
CREATE FUNCTION externo_responsavel_pelo_item(p_tipo TEXT, p_item_id TEXT, p_usuario_id TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM "usuarios" u
    WHERE u."id" = p_usuario_id AND u."ativo" AND u."perfil" = 'ADMIN_EXTERNO' AND (
      (p_tipo = 'TAREFA' AND EXISTS (
        SELECT 1 FROM "tarefas" t WHERE t."id" = p_item_id AND (
          EXISTS (SELECT 1 FROM "atribuicoes" a WHERE a."entidadeTipo" = 'TAREFA' AND a."entidadeId" = t."id" AND a."usuarioId" = u."id")
          OR t."responsavelUsuarioId" = u."id"
          OR (t."responsavelId" IS NOT NULL AND u."pessoaEnvolvidaId" IS NOT NULL AND t."responsavelId" = u."pessoaEnvolvidaId")
        )
      ))
      OR (p_tipo = 'SUBTAREFA' AND EXISTS (
        SELECT 1 FROM "subtarefas" s WHERE s."id" = p_item_id AND (
          s."atribuidoAUsuarioId" = u."id"
          OR (s."atribuidoAId" IS NOT NULL AND u."pessoaEnvolvidaId" IS NOT NULL AND s."atribuidoAId" = u."pessoaEnvolvidaId")
        )
      ))
    )
  );
$$;
REVOKE ALL ON FUNCTION externo_responsavel_pelo_item(TEXT, TEXT, TEXT) FROM PUBLIC;

-- Os externos responsáveis pelo item, para a equipe saber a quem a mensagem vai. Só administração e interno atribuído.
CREATE FUNCTION externos_responsaveis_do_item(p_tipo TEXT, p_id TEXT)
RETURNS TABLE (id TEXT, nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u."id", u."nome" FROM "usuarios" u
  WHERE u."perfil" = 'ADMIN_EXTERNO' AND u."ativo"
    AND (app_current_perfil() = 'ADMIN' OR interno_atribuido_ao_item_do_comprovante(
      CASE WHEN p_tipo = 'TAREFA' THEN p_id END, CASE WHEN p_tipo = 'SUBTAREFA' THEN p_id END))
    AND externo_responsavel_pelo_item(p_tipo, p_id, u."id")
  ORDER BY u."nome", u."id";
$$;
REVOKE ALL ON FUNCTION externos_responsaveis_do_item(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION externos_responsaveis_do_item(TEXT, TEXT) TO multiplus_app;

CREATE FUNCTION enviar_mensagem_item(p_tipo TEXT, p_id TEXT, p_externo_id TEXT, p_texto TEXT)
RETURNS "mensagens_item" LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  autor "usuarios"%ROWTYPE;
  item RECORD;
  criada "mensagens_item"%ROWTYPE;
  id_tarefa TEXT;
  id_subtarefa TEXT;
  externo TEXT;
  externo_nome TEXT;
  texto TEXT := regexp_replace(COALESCE(p_texto, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
BEGIN
  SELECT * INTO autor FROM "usuarios"
  WHERE "id" = app_current_usuario_id() AND "ativo" AND "perfil"::text = app_current_perfil()
    AND "perfil" IN ('ADMIN', 'ADMIN_INTERNO', 'ADMIN_EXTERNO');
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para enviar mensagem neste item.'; END IF;

  IF p_tipo = 'TAREFA' THEN id_tarefa := p_id;
  ELSIF p_tipo = 'SUBTAREFA' THEN id_subtarefa := p_id;
  ELSE RAISE EXCEPTION 'Informe um item válido.';
  END IF;

  -- 1) Acesso, sem travar nada: quem não tem acesso (ou pede um item que não existe) recebe sempre o mesmo erro, antes de
  --    qualquer outra resposta (texto, estado do item), e não consegue segurar a trava de um item alheio.
  IF autor."perfil" = 'ADMIN_EXTERNO' THEN
    IF (p_externo_id IS NOT NULL AND p_externo_id <> autor."id")
      OR NOT externo_responsavel_pelo_item(p_tipo, p_id, autor."id")
    THEN RAISE EXCEPTION 'Sem permissão para enviar mensagem neste item.'; END IF;
  ELSIF autor."perfil" = 'ADMIN_INTERNO' AND NOT interno_atribuido_ao_item_do_comprovante(id_tarefa, id_subtarefa) THEN
    RAISE EXCEPTION 'Sem permissão para enviar mensagem neste item.';
  END IF;

  -- 2) O texto, só para quem tem acesso.
  IF char_length(texto) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Escreva uma mensagem de até 2.000 caracteres.';
  END IF;

  -- 3) Trava o item (a mesma da etapa 3): o fechamento e a troca de responsável concorrentes esperam este envio.
  SELECT * INTO item FROM item_do_pedido_prazo(p_tipo, p_id, true);
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para enviar mensagem neste item.'; END IF;

  -- 4) Revalida o vínculo já com o item travado e aplica as regras de estado.
  IF autor."perfil" = 'ADMIN_EXTERNO' THEN
    IF NOT externo_responsavel_pelo_item(p_tipo, p_id, autor."id") THEN
      RAISE EXCEPTION 'Sem permissão para enviar mensagem neste item.';
    END IF;
    IF item.fechado THEN
      RAISE EXCEPTION 'O item está fechado. Para falar com a Múltiplus, use os contatos das Instruções.';
    END IF;
    externo := autor."id";
    externo_nome := autor."nome";
  ELSE
    -- A equipe responde ao externo responsável (inclusive com o item fechado).
    IF autor."perfil" = 'ADMIN_INTERNO' AND NOT interno_atribuido_ao_item_do_comprovante(id_tarefa, id_subtarefa) THEN
      RAISE EXCEPTION 'Sem permissão para enviar mensagem neste item.';
    END IF;
    IF p_externo_id IS NULL OR NOT externo_responsavel_pelo_item(p_tipo, p_id, p_externo_id) THEN
      RAISE EXCEPTION 'Escolha o colaborador externo responsável por este item.';
    END IF;
    externo := p_externo_id;
    SELECT "nome" INTO externo_nome FROM "usuarios" WHERE "id" = p_externo_id;
  END IF;

  INSERT INTO "mensagens_item" ("id", "tarefaId", "subtarefaId", "externoId", "externoNome", "autorId", "autorNome", "texto")
  VALUES (gen_random_uuid()::text, id_tarefa, id_subtarefa, externo, externo_nome, autor."id", autor."nome", texto)
  RETURNING * INTO criada;
  RETURN criada;
END;
$$;
REVOKE ALL ON FUNCTION enviar_mensagem_item(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enviar_mensagem_item(TEXT, TEXT, TEXT, TEXT) TO multiplus_app;

-- O externo deixa de ler e de escrever comentários (e de ser mencionado): a conversa dele é a de mensagens_item.
-- Parte do corpo de 20261002100000_area_exclusiva_cliente_sprint6, a mais recente que define a função; o ramo
-- ADMIN_EXTERNO sai dos três níveis (projeto, tarefa e subtarefa). As permissões da função (GRANT) não mudam.
CREATE OR REPLACE FUNCTION comentario_alvo_acessivel(
  p_projeto_id TEXT,
  p_tarefa_id TEXT,
  p_subtarefa_id TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public AS $$
BEGIN
  IF app_current_perfil() = 'CLIENTE' OR app_current_perfil() = 'ADMIN_EXTERNO' THEN RETURN false; END IF;
  IF app_current_perfil() = 'ADMIN' THEN RETURN true; END IF;

  IF p_projeto_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM "projetos" p
      WHERE p."id" = p_projeto_id AND p."ativo" AND cliente_esta_ativo(p."clienteId")
        AND app_current_perfil() = 'ADMIN_INTERNO'
        AND EXISTS (SELECT 1 FROM "atribuicoes" a WHERE a."usuarioId" = app_current_usuario_id() AND a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p."id")
    );
  END IF;

  IF p_tarefa_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM "tarefas" t JOIN "projetos" p ON p."id" = t."projetoId"
      WHERE t."id" = p_tarefa_id AND t."ativo" AND p."ativo" AND cliente_do_projeto_esta_ativo(t."projetoId")
        AND app_current_perfil() = 'ADMIN_INTERNO'
        AND EXISTS (SELECT 1 FROM "atribuicoes" a WHERE a."usuarioId" = app_current_usuario_id() AND a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p."id")
    );
  END IF;

  IF p_subtarefa_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM "subtarefas" s
      JOIN "tarefas" t ON t."id" = s."tarefaId"
      JOIN "projetos" p ON p."id" = t."projetoId"
      WHERE s."id" = p_subtarefa_id AND s."ativo" AND t."ativo" AND p."ativo"
        AND cliente_da_tarefa_esta_ativo(t."id")
        AND app_current_perfil() = 'ADMIN_INTERNO'
        AND EXISTS (SELECT 1 FROM "atribuicoes" a WHERE a."usuarioId" = app_current_usuario_id() AND a."entidadeTipo" = 'PROJETO' AND a."entidadeId" = p."id")
    );
  END IF;
  RETURN false;
END;
$$;

-- Aviso de mensagem (não leva o texto, só o link): e-mail e aviso no sistema ligados para os quatro perfis.
INSERT INTO "preferencias_notificacao" ("id", "perfil", "evento", "email", "inApp", "atualizadoEm")
SELECT gen_random_uuid()::text, perfil, 'MENSAGEM_ITEM'::"EventoNotificacao", TRUE, TRUE, CURRENT_TIMESTAMP
FROM unnest(enum_range(NULL::"Perfil")) AS perfil
ON CONFLICT ("perfil", "evento") DO NOTHING;

COMMIT;
