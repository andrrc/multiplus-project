-- Fase 6.1: evento do aviso de atraso e da escalada. Fica sozinho porque o valor só pode ser usado depois desta transação.
ALTER TYPE "EventoNotificacao" ADD VALUE IF NOT EXISTS 'PRAZO_VENCIDO';
