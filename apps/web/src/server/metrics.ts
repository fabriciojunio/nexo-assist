import type { HandoffReason, Usage } from '@nexo/agent';
import { Counter, Histogram, Registry } from '@nexo/telemetry';

type Outcome = 'answered' | 'handoff' | 'model_unavailable';
export type Metrics = ReturnType<typeof createMetrics>;

export function createMetrics() {
  const registry = new Registry();
  const registers = [registry];
  const turns = new Histogram({
    name: 'nexo_turn_seconds',
    help: 'Duração do turno do agent, por resultado',
    labelNames: ['outcome'] as const,
    buckets: [0.25, 0.5, 1, 2, 4, 8, 15, 30, 60],
    registers,
  });
  const tokens = new Counter({
    name: 'nexo_model_tokens_total',
    help: 'Tokens consumidos no modelo',
    labelNames: ['direction'] as const,
    registers,
  });
  const handoffs = new Counter({
    name: 'nexo_handoffs_total',
    help: 'Transferências para analista, por motivo',
    labelNames: ['reason'] as const,
    registers,
  });
  const drafts = new Counter({
    name: 'nexo_drafts_confirmed_total',
    help: 'Rascunhos confirmados pelo funcionário',
    labelNames: ['kind'] as const,
    registers,
  });
  const retries = new Counter({
    name: 'nexo_tickets_retries_total',
    help: 'Novas tentativas no sistema de chamados',
    registers,
  });

  return {
    registry,
    turnFinished(outcome: Outcome, ms: number, usage?: Usage): void {
      turns.observe({ outcome }, ms / 1000);
      if (!usage) return;
      tokens.inc({ direction: 'input' }, usage.inputTokens);
      tokens.inc({ direction: 'output' }, usage.outputTokens);
    },
    handoff: (reason: HandoffReason): void => {
      handoffs.inc({ reason });
    },
    draftConfirmed: (kind: string): void => {
      drafts.inc({ kind });
    },
    ticketsRetry: (): void => {
      retries.inc();
    },
  };
}
