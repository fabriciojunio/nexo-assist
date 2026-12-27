import { isOverdue, ticketDeadline, type Ticket } from '@nexo/core';
import type { TicketView } from './types.ts';

export function toTicketView(ticket: Ticket, now: Date): TicketView {
  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description,
    category: ticket.category,
    status: ticket.status,
    priority: ticket.priority,
    assignee: ticket.assignee,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    deadline: ticketDeadline(ticket).toISOString(),
    overdue: isOverdue(ticket, now),
  };
}
