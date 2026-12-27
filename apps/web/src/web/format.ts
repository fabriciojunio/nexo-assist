import { isOpen, STATUS_LABEL, type Priority, type TicketStatus } from '@nexo/core';
import type { ConversationSummary } from '../shared/types.ts';

const ZONE = { timeZone: 'America/Sao_Paulo' } as const;
const TIME = new Intl.DateTimeFormat('pt-BR', { ...ZONE, hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('pt-BR', { ...ZONE, day: '2-digit', month: 'short' });
const DAY_MS = 24 * 60 * 60 * 1000;

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const time = (iso: string): string => TIME.format(new Date(iso));
export const day = (iso: string): string =>
  DAY.format(new Date(iso)).replace(/ de |\./g, (part) => (part === '.' ? '' : ' '));

const isSameDay = (a: Date, b: Date): boolean => DAY.format(a) === DAY.format(b);

/** "14:20" hoje, "ontem" ou "16 out". */
export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (isSameDay(date, now)) return time(iso);
  return isSameDay(date, new Date(now.getTime() - DAY_MS)) ? 'ontem' : day(iso);
}

export const dayAndTime = (iso: string, now = new Date()): string =>
  isSameDay(new Date(iso), now) ? time(iso) : `${day(iso)}, ${time(iso)}`;

export function elapsed(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

export const initials = (name: string): string => {
  const parts = name.split(' ');
  return `${parts[0]?.[0] ?? ''}${parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : ''}`.toUpperCase();
};
export const firstName = (name: string): string => name.split(' ')[0] ?? name;

export const PRIORITY_TONE: Record<Priority, Tone> = {
  critical: 'danger',
  high: 'warning',
  medium: 'neutral',
  low: 'neutral',
};
export const STATUS_TONE: Record<TicketStatus, Tone> = {
  open: 'info',
  waiting_analyst: 'warning',
  in_progress: 'info',
  approved: 'success',
  resolved: 'neutral',
};

export const ticketStatus = (ticket: { status: TicketStatus; updatedAt: string }): string =>
  isOpen(ticket) ? STATUS_LABEL[ticket.status] : `Resolvido em ${day(ticket.updatedAt)}`;

/** Linha de situação da lista do console, com o motivo que mais ajuda a escolher quem atender. */
export function situation({ state, handoff, analyst }: ConversationSummary): { label: string; tone: Tone } {
  switch (state) {
    case 'agent':
      return { label: 'Agent atendendo', tone: 'success' };
    case 'with_analyst':
      return { label: `Com ${analyst ?? 'analista'}`, tone: 'info' };
    case 'resolved':
      return { label: analyst ? `Encerrada por ${analyst}` : 'Resolvida pelo agent', tone: 'neutral' };
    case 'waiting_analyst':
      if (handoff?.reason === 'low_confidence') {
        return { label: `Agent pediu ajuda · confiança ${handoff.confidence ?? 0}%`, tone: 'warning' };
      }
      return {
        label: `Transferida · ${handoff?.ticketId ?? (handoff ? `contato até ${dayAndTime(handoff.expectedBy)}` : 'sem chamado')}`,
        tone: 'danger',
      };
  }
}
