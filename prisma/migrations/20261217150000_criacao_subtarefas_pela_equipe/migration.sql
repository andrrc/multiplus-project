-- A criação pelo interno exige atribuição ao projeto, inclusive em tarefas com a opção antiga habilitada.
DROP POLICY subtarefas_insert ON "subtarefas";
CREATE POLICY subtarefas_insert ON "subtarefas" FOR INSERT WITH CHECK (
  "criadoPorId" = app_current_usuario_id()
  AND cliente_da_tarefa_esta_ativo("tarefaId")
  AND (
    app_current_perfil() = 'ADMIN'
    OR (
      app_current_perfil() = 'ADMIN_INTERNO'
      AND interno_atribuido_ao_item_do_comprovante("tarefaId", NULL)
      AND EXISTS (
        SELECT 1 FROM "tarefas" t
        WHERE t."id" = "subtarefas"."tarefaId" AND t."ativo" AND t."status"::text NOT IN ('Concluído', 'Cancelado')
          AND responsavel_valido_no_projeto(t."projetoId", "subtarefas"."atribuidoAUsuarioId", "subtarefas"."atribuidoAId")
      )
      AND ("atribuidoAUsuarioId" IS NOT NULL OR "atribuidoAId" IS NOT NULL)
      AND "ativo"
      AND "status"::text = 'A_INICIAR'
      AND NOT "comprovanteExigido" AND "comprovanteQuantidade" IS NULL AND cardinality("comprovanteInstrucoes") = 0 AND "comprovanteExemploChave" IS NULL
    )
  )
);
