import { setTimeout as sleep } from 'node:timers/promises';
import { TicketsUnavailableError } from '@nexo/agent';
import { ticketSchema, type NewTicket, type Ticket, type TicketStatus } from '@nexo/core';
import { CORRELATION_HEADER } from '@nexo/telemetry';
import { z } from 'zod';

const TIMEOUT_MS = 2000;
/** Somadas, as esperas passam da queda típica do sistema legado (2,5 s). */
const RETRY_DELAYS_MS = [300, 900, 1800];

export type Actor = { id: string; role: 'employee' | 'analyst' };
type Options = {
  baseUrl: string;
  token: string;
  onRetry?: () => void;
  retryDelaysMs?: number[];
  timeoutMs?: number;
};
type Call = { actor: Actor; correlationId: string };
type Request = { method?: 'GET' | 'POST'; body?: unknown; idempotencyKey?: string };

/** O chamado mudou (foi resolvido, passou do prazo de reabrir) desde que o rascunho foi montado. */
export class TicketConflictError extends Error {
  override name = 'TicketConflictError';
}

export type TicketsClient = ReturnType<typeof createTicketsClient>;

export function createTicketsClient(options: Options) {
  const { baseUrl, token, onRetry, retryDelaysMs = RETRY_DELAYS_MS, timeoutMs = TIMEOUT_MS } = options;

  async function attempt(call: Call, path: string, request: Request): Promise<Response | null> {
    const { method = 'GET', body, idempotencyKey } = request;
    try {
      const response = await fetch(new URL(path, baseUrl), {
        method,
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          authorization: `Bearer ${token}`,
          'x-actor-id': call.actor.id,
          'x-actor-role': call.actor.role,
          [CORRELATION_HEADER]: call.correlationId,
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return response.status >= 500 ? null : response;
    } catch {
      return null;
    }
  }

  async function send(call: Call, path: string, request: Request = {}): Promise<Response> {
    for (const delay of [0, ...retryDelaysMs]) {
      if (delay > 0) {
        onRetry?.();
        await sleep(delay);
      }
      const response = await attempt(call, path, request);
      if (response) return response;
    }
    throw new TicketsUnavailableError('O sistema de chamados não respondeu');
  }

  async function read(response: Response): Promise<Ticket> {
    if (response.status === 404 || response.status === 409) throw new TicketConflictError();
    if (!response.ok) throw new Error(`Sistema de chamados respondeu ${response.status}`);
    return ticketSchema.parse(await response.json());
  }

  return {
    async list(call: Call, requesterId?: string): Promise<Ticket[]> {
      const query = requesterId ? `?requesterId=${encodeURIComponent(requesterId)}` : '';
      const response = await send(call, `/tickets${query}`);
      if (!response.ok) throw new Error(`Sistema de chamados respondeu ${response.status}`);
      return z.array(ticketSchema).parse(await response.json());
    },
    async get(call: Call, id: string): Promise<Ticket | null> {
      const response = await send(call, `/tickets/${encodeURIComponent(id)}`);
      return response.status === 404 ? null : read(response);
    },
    /** A chave é o rascunho: repetir a chamada devolve o mesmo chamado em vez de abrir outro. */
    create: async (call: Call, ticket: NewTicket, idempotencyKey: string): Promise<Ticket> =>
      read(await send(call, '/tickets', { method: 'POST', body: ticket, idempotencyKey })),
    addNote: async (call: Call, id: string, text: string): Promise<Ticket> =>
      read(await send(call, `/tickets/${encodeURIComponent(id)}/notes`, { method: 'POST', body: { text } })),
    reopen: async (call: Call, id: string, text: string): Promise<Ticket> =>
      read(await send(call, `/tickets/${encodeURIComponent(id)}/reopen`, { method: 'POST', body: { text } })),
    setStatus: async (
      call: Call,
      id: string,
      change: { status: TicketStatus; assignee: string; text: string },
    ): Promise<Ticket> =>
      read(await send(call, `/tickets/${encodeURIComponent(id)}/status`, { method: 'POST', body: change })),
  };
}
