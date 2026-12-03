-- Fase 7: nova situação da subtarefa. Fica sozinha porque o valor só pode ser usado depois desta transação.
ALTER TYPE "StatusSubtarefa" ADD VALUE IF NOT EXISTS 'A_INICIAR' BEFORE 'EM_ANDAMENTO';
