import { isOpen, type Priority, type Ticket } from './ticket.ts';

const MINUTE_MS = 60_000;
const HOUR = 60;
const OPENING = 8 * HOUR;
const CLOSING = 18 * HOUR;
export const BUSINESS_DAY_MINUTES = CLOSING - OPENING;
/** São Paulo está em UTC-3 o ano todo desde 2019, sem horário de verão. */
const UTC_OFFSET_MS = -3 * HOUR * MINUTE_MS;

type Sla = { label: string; minutes: number; aroundTheClock: boolean };

/** Prazos do Anexo A. Crítico conta hora corrida, porque tem plantão de 24 horas. */
export const SLA: Record<Priority, Sla> = {
  critical: { label: '1 hora', minutes: HOUR, aroundTheClock: true },
  high: { label: '4 horas úteis', minutes: 4 * HOUR, aroundTheClock: false },
  medium: { label: '3 dias úteis', minutes: 3 * BUSINESS_DAY_MINUTES, aroundTheClock: false },
  low: { label: '5 dias úteis', minutes: 5 * BUSINESS_DAY_MINUTES, aroundTheClock: false },
};

type LocalTime = { midnight: number; minutes: number; weekday: number };

/** Hora local calculada sobre o próprio instante, para não depender do fuso do servidor. */
function toLocal(date: Date): LocalTime {
  const shifted = new Date(date.getTime() + UTC_OFFSET_MS);
  const minutes = shifted.getUTCHours() * HOUR + shifted.getUTCMinutes();
  const midnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  return { midnight: midnight - UTC_OFFSET_MS, minutes, weekday: shifted.getUTCDay() };
}

const isWeekend = (weekday: number): boolean => weekday === 0 || weekday === 6;

export function isBusinessTime(date: Date): boolean {
  const { minutes, weekday } = toLocal(date);
  return !isWeekend(weekday) && minutes >= OPENING && minutes < CLOSING;
}

/** Soma minutos contando só segunda a sexta, das 8h às 18h. Feriados não entram na conta. */
export function addBusinessMinutes(from: Date, minutes: number): Date {
  let cursor = from;
  let remaining = minutes;
  for (;;) {
    const local = toLocal(cursor);
    const closing = new Date(local.midnight + CLOSING * MINUTE_MS);
    if (isWeekend(local.weekday) || cursor >= closing) {
      cursor = new Date(local.midnight + (24 * HOUR + OPENING) * MINUTE_MS);
      continue;
    }
    if (local.minutes < OPENING) cursor = new Date(local.midnight + OPENING * MINUTE_MS);
    const available = (closing.getTime() - cursor.getTime()) / MINUTE_MS;
    if (remaining <= available) return new Date(cursor.getTime() + remaining * MINUTE_MS);
    remaining -= available;
    cursor = closing;
  }
}

export function deadlineFor(priority: Priority, from: Date): Date {
  const sla = SLA[priority];
  return sla.aroundTheClock
    ? new Date(from.getTime() + sla.minutes * MINUTE_MS)
    : addBusinessMinutes(from, sla.minutes);
}

/** O prazo conta da última atualização: passou dele sem novidade, o chamado está vencido. */
export function ticketDeadline(ticket: Pick<Ticket, 'priority' | 'updatedAt'>): Date {
  return deadlineFor(ticket.priority, new Date(ticket.updatedAt));
}

export function isOverdue(ticket: Pick<Ticket, 'priority' | 'updatedAt' | 'status'>, now: Date): boolean {
  return isOpen(ticket) && now > ticketDeadline(ticket);
}
