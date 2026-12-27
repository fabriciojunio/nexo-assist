import type { Affected, Category, NewTicket, Priority, Ticket } from '@nexo/core';

export type Employee = {
  id: string;
  name: string;
  department: string;
  operatingSystem: string;
};

/** Uma ação do agent, na linguagem de quem lê: o que fez, por quê e o que encontrou. */
export type Step = {
  label: string;
  reason: string;
  result: string;
  status: 'ok' | 'failed';
  ms: number;
};

export type DraftPayload =
  | ({ kind: 'create'; deadline: string; priorityReason: string } & NewTicket)
  | { kind: 'update'; ticketId: string; ticketTitle: string; text: string }
  | { kind: 'reopen'; ticketId: string; ticketTitle: string; text: string };

export type DraftStatus = 'pending' | 'confirmed' | 'cancelled';
export type Draft = { id: string; status: DraftStatus; payload: DraftPayload; ticketId: string | null };

export const HANDOFF_REASONS = ['user_request', 'critical', 'overdue', 'low_confidence'] as const;
export type HandoffReason = (typeof HANDOFF_REASONS)[number];
export type Handoff = {
  reason: HandoffReason;
  summary: string;
  team: 'Suporte N1' | 'Suporte N2';
  expectedBy: string;
  confidence: number | null;
  ticketId: string | null;
};

export type TicketView = Pick<
  Ticket,
  'id' | 'title' | 'description' | 'category' | 'status' | 'createdAt' | 'updatedAt' | 'assignee'
> & { priority: Priority; deadline: string; overdue: boolean };

export type Card =
  | { kind: 'options'; question: string; options: string[] }
  | { kind: 'ticket-choice'; tickets: TicketView[] }
  | { kind: 'ticket'; ticket: TicketView }
  | { kind: 'draft'; draftId: string }
  | { kind: 'sources'; articles: { id: string; title: string }[] }
  | { kind: 'handoff'; handoff: Handoff };

export type HistoryMessage = { role: 'employee' | 'agent' | 'analyst'; text: string; cards: Card[] };

/** Portas: o agent só conhece estas interfaces, nunca HTTP nem banco. */
export type TicketGateway = {
  list: () => Promise<Ticket[]>;
  get: (id: string) => Promise<Ticket | null>;
};
export type DraftStore = { create: (payload: DraftPayload) => Draft | Promise<Draft> };

export class TicketsUnavailableError extends Error {
  override name = 'TicketsUnavailableError';
}

export type { Affected, Category };
