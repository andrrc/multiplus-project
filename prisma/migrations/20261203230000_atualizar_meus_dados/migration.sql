-- Fase 6.4: nome e telefone da conta autenticada, sem ampliar a política de escrita em usuarios.
-- NULL mantém o campo. Uma string vazia no telefone remove o número.
CREATE FUNCTION public.atualizar_meus_dados(p_nome TEXT, p_telefone TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (p_nome IS NULL AND p_telefone IS NULL)
    OR (p_nome IS NOT NULL AND p_nome !~ '[^[:space:]]')
    OR (p_telefone IS NOT NULL AND p_telefone <> '' AND p_telefone !~ '^[(][0-9]{2}[)] [0-9]{5}-[0-9]{4}$')
  THEN
    RETURN FALSE;
  END IF;

  UPDATE public."usuarios"
  SET "nome" = COALESCE(btrim(p_nome), "nome"),
      "telefone" = CASE WHEN p_telefone IS NULL THEN "telefone" ELSE NULLIF(p_telefone, '') END,
      "atualizadoEm" = CURRENT_TIMESTAMP
  WHERE "id" = public.app_current_usuario_id()
    AND "ativo"
    AND "perfil"::TEXT = public.app_current_perfil();

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.atualizar_meus_dados(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.atualizar_meus_dados(TEXT, TEXT) TO multiplus_app;
