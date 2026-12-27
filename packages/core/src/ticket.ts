import { z } from 'zod';

export const TICKET_TYPES = ['incident', 'request'] as const;
export const CATEGORIES = ['access', 'network', 'hardware', 'software', 'email', 'other'] as const;
export const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
export const AFFECTED = ['self', 'team', 'company'] as const;
export const STATUSES = ['open', 'waiting_analyst', 'in_progress', 'approved', 'resolved'] as const;

export type TicketType = (typeof TICKET_TYPES)[number];
export type Category = (typeof CATEGORIES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Affected = (typeof AFFECTED)[number];
export type TicketStatus = (typeof STATUSES)[number];

export const TICKET_ID = /^(INC|REQ)-\d{5}$/;
export const ticketIdSchema = z.string().regex(TICKET_ID, 'Número de chamado inválido');

/** Campos que todo chamado precisa ter para ser aberto (Anexo A, "Abertura"). */
export const newTicketSchema = z.object({
  type: z.enum(TICKET_TYPES),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(10).max(2000),
  affected: z.enum(AFFECTED),
});
export type NewTicket = z.infer<typeof newTicketSchema>;

export const ticketNoteSchema = z.object({ text: z.string().trim().min(3).max(2000) });

export const ticketEntrySchema = z.object({
  at: z.iso.datetime(),
  author: z.string(),
  text: z.string(),
});
export type TicketEntry = z.infer<typeof ticketEntrySchema>;

export const ticketSchema = newTicketSchema.extend({
  id: ticketIdSchema,
  requesterId: z.string(),
  status: z.enum(STATUSES),
  assignee: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  resolvedAt: z.iso.datetime().nullable(),
  entries: z.array(ticketEntrySchema),
});
export type Ticket = z.infer<typeof ticketSchema>;

export const isOpen = (ticket: Pick<Ticket, 'status'>): boolean => ticket.status !== 'resolved';

const DAY_MS = 24 * 60 * 60 * 1000;
export const REOPEN_WINDOW_DAYS = 7;

/** Chamado resolvido há até 7 dias pode ser reaberto. */
export function canReopen(ticket: Pick<Ticket, 'status' | 'resolvedAt'>, now: Date): boolean {
  if (ticket.status !== 'resolved' || !ticket.resolvedAt) return false;
  return now.getTime() - Date.parse(ticket.resolvedAt) <= REOPEN_WINDOW_DAYS * DAY_MS;
}
