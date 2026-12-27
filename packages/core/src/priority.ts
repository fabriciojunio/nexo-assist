import type { Affected, Priority } from './ticket.ts';

export const WORK_IMPACTS = ['stopped', 'degraded', 'planned'] as const;
/** stopped: não dá para trabalhar. degraded: atrapalha, mas há alternativa. planned: pedido sem urgência. */
export type WorkImpact = (typeof WORK_IMPACTS)[number];

export type PriorityInput = {
  affected: Affected;
  workImpact: WorkImpact;
  commitmentToday: boolean;
};
export type PriorityDecision = { priority: Priority; reason: string };

/**
 * Tabela de prioridades do Anexo A. O modelo informa os fatos (quem é afetado, se parou, se há
 * compromisso hoje) e o código decide a prioridade, para que o mesmo caso dê sempre o mesmo prazo.
 */
export function classifyPriority(input: PriorityInput): PriorityDecision {
  if (input.workImpact === 'stopped' && input.affected !== 'self') {
    return {
      priority: 'critical',
      reason: input.affected === 'team' ? 'parou uma equipe inteira' : 'parou a empresa',
    };
  }
  if (input.workImpact === 'stopped') {
    return { priority: 'high', reason: 'impede uma pessoa de trabalhar' };
  }
  if (input.commitmentToday) {
    return { priority: 'high', reason: 'há um compromisso hoje que depende disso' };
  }
  if (input.workImpact === 'degraded') {
    return { priority: 'medium', reason: 'atrapalha, mas há alternativa' };
  }
  return { priority: 'low', reason: 'pedido sem urgência' };
}
