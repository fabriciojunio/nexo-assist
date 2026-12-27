import { describe, expect, it } from 'vitest';
import type { ConversationSummary } from '../shared/types.ts';
import { day, dayAndTime, elapsed, initials, shortDate, situation, ticketStatus } from './format.ts';

const NOW = new Date('2026-12-16T13:00:00Z');
const ago = (minutes: number): string => new Date(NOW.getTime() - minutes * 60_000).toISOString();

describe('datas', () => {
  it('encurta conforme a distância', () => {
    expect(shortDate(ago(30), NOW)).toBe('09:30');
    expect(shortDate(ago(24 * 60), NOW)).toBe('ontem');
    expect(shortDate(ago(5 * 24 * 60), NOW)).toBe('11 dez');
    expect(day(ago(0))).toBe('16 dez');
    expect(dayAndTime(ago(5 * 24 * 60), NOW)).toBe('11 dez, 10:00');
  });

  it.each([
    [0, 'agora'],
    [5, 'há 5 min'],
    [180, 'há 3 h'],
    [24 * 60, 'há 1 dia'],
    [5 * 24 * 60, 'há 5 dias'],
  ])('%i minutos vira "%s"', (minutes, expected) => {
    expect(elapsed(ago(minutes), NOW)).toBe(expected);
  });
});

it('monta iniciais com nome simples e composto', () => {
  expect(initials('Ana Souza')).toBe('AS');
  expect(initials('Ana')).toBe('A');
});

it('descreve o chamado resolvido pela data', () => {
  expect(ticketStatus({ status: 'resolved', updatedAt: ago(0) })).toBe('Resolvido em 16 dez');
  expect(ticketStatus({ status: 'in_progress', updatedAt: ago(0) })).toBe('Em andamento');
});

describe('situação na lista do console', () => {
  const handoff = {
    reason: 'user_request',
    summary: '',
    team: 'Suporte N1',
    confidence: null,
    ticketId: null,
  } as const;
  const base = { state: 'agent', analyst: null, handoff: null } as ConversationSummary;
  const waiting = { ...base, state: 'waiting_analyst' as const };

  it.each([
    [base, 'Agent atendendo'],
    [{ ...base, state: 'with_analyst' as const, analyst: 'Rafael' }, 'Com Rafael'],
    [{ ...base, state: 'resolved' as const }, 'Resolvida pelo agent'],
    [{ ...base, state: 'resolved' as const, analyst: 'Rafael' }, 'Encerrada por Rafael'],
    [waiting, 'Transferida · sem chamado'],
    [{ ...waiting, handoff: { ...handoff, expectedBy: ago(0) } }, 'Transferida · contato até 16 dez, 10:00'],
    [{ ...waiting, handoff: { ...handoff, expectedBy: ago(0), ticketId: 'INC-20311' } }, 'Transferida · INC-20311'],
    [
      { ...waiting, handoff: { ...handoff, reason: 'low_confidence' as const, expectedBy: ago(0), confidence: 41 } },
      'Agent pediu ajuda · confiança 41%',
    ],
  ])('%#', (summary, label) => {
    expect(situation(summary).label).toBe(label);
  });
});
