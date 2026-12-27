import { describe, expect, it } from 'vitest';
import {
  addBusinessMinutes,
  canReopen,
  classifyPriority,
  deadlineFor,
  findDuplicate,
  isBusinessTime,
  isOverdue,
  normalize,
  similarity,
  terms,
  ticketSchema,
  type Ticket,
} from './index.ts';

/** 23/12/2026 é uma quarta-feira. */
const at = (local: string): Date => new Date(`${local}:00-03:00`);

const ticket = (over: Partial<Ticket> = {}): Ticket => ({
  id: 'INC-20311',
  type: 'incident',
  category: 'network',
  priority: 'medium',
  title: 'VPN não conecta no notebook',
  description: 'Erro 809 ao conectar na VPN',
  affected: 'self',
  requesterId: 'ana',
  status: 'open',
  assignee: null,
  createdAt: at('2026-12-21T09:00').toISOString(),
  updatedAt: at('2026-12-21T09:00').toISOString(),
  resolvedAt: null,
  entries: [],
  ...over,
});

describe('prioridade', () => {
  it.each([
    ['team', 'stopped', false, 'critical'],
    ['company', 'stopped', true, 'critical'],
    ['self', 'stopped', false, 'high'],
    ['self', 'degraded', true, 'high'],
    ['team', 'degraded', false, 'medium'],
    ['self', 'planned', false, 'low'],
    ['self', 'planned', true, 'high'],
  ] as const)('%s, %s, compromisso hoje %s: %s', (affected, workImpact, commitmentToday, priority) => {
    const decision = classifyPriority({ affected, workImpact, commitmentToday });
    expect(decision.priority).toBe(priority);
    expect(decision.reason).not.toBe('');
  });
});

describe('prazo em horas úteis', () => {
  it('conta dentro do mesmo dia', () => {
    expect(deadlineFor('high', at('2026-12-23T09:43'))).toEqual(at('2026-12-23T13:43'));
  });
  it('passa para o dia seguinte quando o expediente acaba', () => {
    expect(deadlineFor('high', at('2026-12-23T16:00'))).toEqual(at('2026-12-24T10:00'));
  });
  it('pula o fim de semana', () => {
    expect(deadlineFor('high', at('2026-12-18T17:00'))).toEqual(at('2026-12-21T11:00'));
    expect(deadlineFor('medium', at('2026-12-17T10:00'))).toEqual(at('2026-12-22T10:00'));
  });
  it('começa a contar na abertura quando o pedido chega antes ou fora do expediente', () => {
    expect(addBusinessMinutes(at('2026-12-23T06:00'), 60)).toEqual(at('2026-12-23T09:00'));
    expect(addBusinessMinutes(at('2026-12-19T15:00'), 60)).toEqual(at('2026-12-21T09:00'));
  });
  it('crítico conta hora corrida, inclusive de madrugada', () => {
    expect(deadlineFor('critical', at('2026-12-19T23:30'))).toEqual(at('2026-12-20T00:30'));
  });
  it('sabe se o service desk está aberto', () => {
    expect(isBusinessTime(at('2026-12-23T08:00'))).toBe(true);
    expect(isBusinessTime(at('2026-12-23T18:00'))).toBe(false);
    expect(isBusinessTime(at('2026-12-20T10:00'))).toBe(false);
  });
  it('só chamado aberto vence', () => {
    const now = at('2026-12-28T09:00');
    expect(isOverdue(ticket(), now)).toBe(true);
    expect(isOverdue(ticket({ status: 'resolved' }), now)).toBe(false);
    expect(isOverdue(ticket(), at('2026-12-22T09:00'))).toBe(false);
  });
});

describe('reabertura', () => {
  const resolved = (local: string) => ticket({ status: 'resolved', resolvedAt: at(local).toISOString() });
  it('vale até 7 dias depois de resolvido', () => {
    expect(canReopen(resolved('2026-12-16T10:00'), at('2026-12-23T10:00'))).toBe(true);
    expect(canReopen(resolved('2026-12-16T10:00'), at('2026-12-23T10:01'))).toBe(false);
  });
  it('não vale para chamado aberto', () => {
    expect(canReopen(ticket(), at('2026-12-23T10:00'))).toBe(false);
  });
});

describe('texto e duplicidade', () => {
  const now = at('2026-12-23T10:00');
  it('normaliza acento, caixa, pontuação e plural', () => {
    expect(normalize('Conexão, VPN!')).toBe('conexao vpn');
    expect([...terms('As senhas do e-mail')]).toEqual(['senha', 'mail']);
  });
  it('texto sem termo relevante não se parece com nada', () => {
    expect(similarity('oi', 'VPN')).toBe(0);
  });
  it('acha o chamado aberto do mesmo problema', () => {
    const found = findDuplicate([ticket()], { category: 'network', title: 'VPN com erro 809' }, now);
    expect(found).toMatchObject({ action: 'update', ticket: { id: 'INC-20311' } });
  });
  it('prefere o aberto ao resolvido e propõe reabrir quando só há o resolvido', () => {
    const resolved = ticket({
      id: 'INC-20150',
      status: 'resolved',
      resolvedAt: at('2026-12-20T10:00').toISOString(),
    });
    const candidate = { category: 'network', title: 'VPN não conecta' } as const;
    expect(findDuplicate([resolved, ticket()], candidate, now)?.ticket.id).toBe('INC-20311');
    expect(findDuplicate([resolved], candidate, now)?.action).toBe('reopen');
  });
  it('não confunde outra categoria, outro assunto nem chamado antigo', () => {
    expect(findDuplicate([ticket()], { category: 'hardware', title: 'VPN' }, now)).toBeNull();
    expect(findDuplicate([ticket()], { category: 'network', title: 'Wi-Fi da sala 4 caiu' }, now)).toBeNull();
    const old = ticket({ status: 'resolved', resolvedAt: at('2026-11-20T10:00').toISOString() });
    expect(findDuplicate([old], { category: 'network', title: 'VPN não conecta' }, now)).toBeNull();
  });
});

describe('contrato do chamado', () => {
  it('aceita o chamado completo e recusa número fora do padrão', () => {
    expect(ticketSchema.safeParse(ticket()).success).toBe(true);
    expect(ticketSchema.safeParse(ticket({ id: '../etc' })).success).toBe(false);
  });
});
