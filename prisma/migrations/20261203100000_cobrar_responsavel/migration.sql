-- Fase 4b-1: "Cobrar responsável". Análise aprovada: docs/analises/fase4-cobrar-responsavel.md.
--
-- Um clique da administração, ou do interno nos projetos dele, avisa quem responde por uma tarefa ou subtarefa abertas. A regra é
-- uma função do banco: confere o perfil e a atribuição, o estado do item, quem são os responsáveis com conta e o limite de uma
-- cobrança por item a cada 24 horas, e grava o evento COBRANCA no histórico. O aviso (sistema e e-mail) sai da aplicação, depois.

BEGIN;
ALTER TYPE "EventoNotificacao" ADD VALUE IF NOT EXISTS 'COBRANCA';
COMMIT;

BEGIN;

-- Aviso de cobrança: sistema e e-mail ligados para todos os perfis (quem recebe é decidido pela função e pela aplicação: o
-- responsável com conta; o cliente nunca).
INSERT INTO "preferencias_notificacao" ("id", "perfil", "evento", "email", "inApp", "atualizadoEm")
SELECT gen_random_uuid()::text, perfil, 'COBRANCA'::"EventoNotificacao", TRUE, TRUE, CURRENT_TIMESTAMP
FROM unnest(enum_range(NULL::"Perfil")) AS perfil
ON CONFLICT ("perfil", "evento") DO NOTHING;

-- O histórico passa a aceitar o evento COBRANCA. Parte da CHECK da migration 20261202180000, a mais recente que a define.
ALTER TABLE "historico_itens" DROP CONSTRAINT "historico_itens_evento_valido";
ALTER TABLE "historico_itens" ADD CONSTRAINT "historico_itens_evento_valido" CHECK ("evento" IN
  ('CRIADO', 'DUPLICADO', 'EDITADO', 'STATUS', 'PRAZO', 'RESPONSAVEL', 'CANCELADO', 'ATIVADO', 'DESATIVADO', 'COBRANCA'));

-- Cobra os responsáveis com conta de uma tarefa ou subtarefa e devolve quem foi cobrado, para a aplicação enviar o aviso.
-- A administração cobra em qualquer item; o interno, só em item de projeto a que está atribuído; ninguém cobra a si mesmo.
-- Quem não tem acesso (ou pede um item que não existe) recebe sempre o mesmo erro, antes de qualquer outra resposta.
CREATE FUNCTION cobrar_responsavel(p_tipo TEXT, p_id TEXT)
RETURNS TABLE (
  destinatario_id TEXT, destinatario_nome TEXT, destinatario_perfil TEXT,
  titulo_do_item TEXT, tarefa_id TEXT, subtarefa_id TEXT, prazo_do_item TIMESTAMP, autor_nome TEXT
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  perfil_atual TEXT := app_current_perfil();
  autor_id TEXT := app_current_usuario_id();
  nome_do_autor TEXT;
  id_tarefa TEXT;
  item RECORD;
  ultima RECORD;
  alvo RECORD;
  titulo TEXT;
BEGIN
  IF perfil_atual IS NULL OR perfil_atual NOT IN ('ADMIN', 'ADMIN_INTERNO') THEN
    RAISE EXCEPTION 'Sem permissão para cobrar neste item.';
  END IF;
  SELECT u."nome" INTO nome_do_autor FROM "usuarios" u WHERE u."id" = autor_id AND u."ativo" AND u."perfil"::text = perfil_atual;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para cobrar neste item.'; END IF;

  IF p_tipo = 'TAREFA' THEN
    id_tarefa := p_id;
  ELSIF p_tipo = 'SUBTAREFA' THEN
    SELECT s."tarefaId" INTO id_tarefa FROM "subtarefas" s WHERE s."id" = p_id;
  ELSE
    RAISE EXCEPTION 'Informe um item válido.';
  END IF;

  -- Acesso do interno, antes de travar qualquer coisa.
  IF perfil_atual = 'ADMIN_INTERNO' AND NOT interno_atribuido_ao_item_do_comprovante(
    CASE WHEN p_tipo = 'TAREFA' THEN p_id END, CASE WHEN p_tipo = 'SUBTAREFA' THEN p_id END
  ) THEN
    RAISE EXCEPTION 'Sem permissão para cobrar neste item.';
  END IF;

  -- Trava a tarefa (e a subtarefa): duas cobranças ao mesmo tempo esperam uma pela outra, e o limite vale para as duas.
  SELECT * INTO item FROM item_do_pedido_prazo(p_tipo, p_id, true);
  IF NOT FOUND THEN RAISE EXCEPTION 'Sem permissão para cobrar neste item.'; END IF;
  IF item.fechado THEN RAISE EXCEPTION 'Este item está fechado: não há o que cobrar.'; END IF;
  IF item.conferencia THEN
    RAISE EXCEPTION 'Este item está em conferência: a próxima resposta é da equipe, não do responsável.';
  END IF;

  -- Responsáveis com conta ativa, menos quem cobra. Pessoa envolvida sem conta não recebe cobrança.
  IF NOT EXISTS (
    SELECT 1 FROM responsaveis_da_equipe(ARRAY[id_tarefa]) r
    WHERE r.tipo = p_tipo AND r.item_id = p_id AND r.usuario_id <> autor_id
  ) THEN
    RAISE EXCEPTION 'Este item não tem responsável com acesso ao sistema para cobrar.';
  END IF;

  -- Limite: uma cobrança por item a cada 24 horas, para todos. Conta pelo próprio histórico.
  SELECT h."criadoEm", h."autorNome" INTO ultima FROM "historico_itens" h
  WHERE h."evento" = 'COBRANCA'
    AND ((p_tipo = 'TAREFA' AND h."tarefaId" = p_id) OR (p_tipo = 'SUBTAREFA' AND h."subtarefaId" = p_id))
    AND h."criadoEm" > clock_timestamp()::timestamp - interval '24 hours'
  ORDER BY h."criadoEm" DESC LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Este item já foi cobrado às % por %. Uma nova cobrança só é possível depois de 24 horas.',
      to_char((ultima."criadoEm" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI'), ultima."autorNome";
  END IF;

  IF p_tipo = 'TAREFA' THEN
    SELECT t."nome" INTO titulo FROM "tarefas" t WHERE t."id" = p_id;
  ELSE
    SELECT s."titulo" INTO titulo FROM "subtarefas" s WHERE s."id" = p_id;
  END IF;

  FOR alvo IN
    SELECT DISTINCT r.usuario_id AS uid, r.nome AS unome, u."perfil"::text AS uperfil
    FROM responsaveis_da_equipe(ARRAY[id_tarefa]) r
    JOIN "usuarios" u ON u."id" = r.usuario_id
    WHERE r.tipo = p_tipo AND r.item_id = p_id AND r.usuario_id <> autor_id
    ORDER BY r.nome, r.usuario_id
  LOOP
    PERFORM registrar_alteracao_automatica(p_tipo, p_id, 'COBRANCA', NULL, alvo.unome);
    destinatario_id := alvo.uid;
    destinatario_nome := alvo.unome;
    destinatario_perfil := alvo.uperfil;
    titulo_do_item := titulo;
    tarefa_id := id_tarefa;
    subtarefa_id := CASE WHEN p_tipo = 'SUBTAREFA' THEN p_id END;
    prazo_do_item := item.prazo;
    autor_nome := nome_do_autor;
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION cobrar_responsavel(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cobrar_responsavel(TEXT, TEXT) TO multiplus_app;

COMMIT;
