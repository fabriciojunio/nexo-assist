import { addBusinessMinutes, deadlineFor } from '@nexo/core';
import type { Handoff, HandoffReason } from './types.ts';

const FIRST_CONTACT_MINUTES = 2 * 60;

type Input = {
  reason: HandoffReason;
  summary: string;
  confidence?: number | null | undefined;
  ticketId?: string | null | undefined;
};

/** Caso crítico ou vencido vai direto ao N2; o resto começa no N1. Crítico tem plantão. */
export function buildHandoff({ reason, summary, confidence, ticketId }: Input, now: Date): Handoff {
  const isUrgent = reason === 'critical' || reason === 'overdue';
  const expectedBy =
    reason === 'critical' ? deadlineFor('critical', now) : addBusinessMinutes(now, FIRST_CONTACT_MINUTES);
  return {
    reason,
    summary,
    team: isUrgent ? 'Suporte N2' : 'Suporte N1',
    expectedBy: expectedBy.toISOString(),
    confidence: confidence ?? null,
    ticketId: ticketId ?? null,
  };
}
