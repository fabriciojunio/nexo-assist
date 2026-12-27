import { canReopen, isOpen, type Category, type Ticket } from './ticket.ts';
import { terms } from './text.ts';

export type Duplicate = { ticket: Ticket; action: 'update' | 'reopen' };

const MIN_SIMILARITY = 0.5;

/** Parte dos termos do menor texto que aparece no outro: 1 quando um contém o outro. */
export function similarity(left: string, right: string): number {
  const a = terms(left);
  const b = terms(right);
  const smaller = Math.min(a.size, b.size);
  if (smaller === 0) return 0;
  let shared = 0;
  for (const term of a) if (b.has(term)) shared += 1;
  return shared / smaller;
}

/**
 * Procura chamado do mesmo assunto na mesma categoria. Aberto é atualizado; resolvido há até
 * 7 dias é reaberto. Compara com o título, porque a descrição tem termos demais em comum.
 */
export function findDuplicate(
  tickets: Ticket[],
  candidate: { category: Category; title: string },
  now: Date,
): Duplicate | null {
  const matches = tickets
    .filter((ticket) => ticket.category === candidate.category)
    .filter((ticket) => isOpen(ticket) || canReopen(ticket, now))
    .map((ticket) => ({ ticket, score: similarity(ticket.title, candidate.title) }))
    .filter(({ score }) => score >= MIN_SIMILARITY)
    // Aberto vem antes de resolvido; depois, o mais parecido.
    .sort((x, y) => Number(isOpen(y.ticket)) - Number(isOpen(x.ticket)) || y.score - x.score);
  const best = matches[0]?.ticket;
  return best ? { ticket: best, action: isOpen(best) ? 'update' : 'reopen' } : null;
}
