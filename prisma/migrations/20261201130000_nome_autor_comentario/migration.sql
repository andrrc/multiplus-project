-- Fase 3: o interno lê comentários escritos por outras pessoas (administração e colegas), mas a política de usuarios_select
-- só lhe mostra a própria linha. A consulta que traz o autor pela relação voltava null e a tela quebrava.
-- Esta função devolve só o NOME do autor, e só dos comentários que quem chama já pode ler (mesma regra da leitura do comentário).
-- Não abre usuarios_select: e-mail, telefone e perfil continuam fora do alcance.

CREATE FUNCTION nomes_dos_autores_de_comentarios(p_ids TEXT[])
RETURNS TABLE (comentario_id TEXT, nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c."id", u."nome"
  FROM "comentarios" c
  JOIN "usuarios" u ON u."id" = c."autorId"
  WHERE c."id" = ANY(p_ids)
    AND comentario_alvo_acessivel(c."projetoId", c."tarefaId", c."subtarefaId");
$$;

REVOKE ALL ON FUNCTION nomes_dos_autores_de_comentarios(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nomes_dos_autores_de_comentarios(TEXT[]) TO multiplus_app;
