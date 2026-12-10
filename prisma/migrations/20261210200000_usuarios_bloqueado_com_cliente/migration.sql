-- Bloquear os acessos da empresa ao desativar o cliente (docs/analises/desativar-cliente-bloquear-acessos.md).
--
-- Marca o usuário (perfil Cliente ou colaborador externo da empresa) que foi bloqueado junto com a desativação do
-- cliente. Na reativação, só os marcados voltam; quem já estava bloqueado antes continua bloqueado.
--
-- Não altera nenhum usuário existente (decisão 5 da análise) nem a RLS: `usuarios_write` já é só da administração.

ALTER TABLE "usuarios" ADD COLUMN "bloqueadoComCliente" BOOLEAN NOT NULL DEFAULT false;
