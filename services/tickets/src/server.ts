import { createServer, type IncomingMessage, type Server } from 'node:http';
import { canReopen, isOpen, newTicketSchema, STATUSES, ticketNoteSchema, type Ticket } from '@nexo/core';
import { CORRELATION_HEADER, correlationId, Counter, Registry, secretsMatch, type Logger } from '@nexo/telemetry';
import { z } from 'zod';
import type { TicketRepository } from './repository.ts';

const MAX_BODY_BYTES = 16 * 1024;
const RETRY_AFTER_SECONDS = '2';

const requesterSchema = z.string().regex(/^[\w-]{1,64}$/);
const idempotencyKeySchema = z.string().regex(/^[\w-]{8,64}$/);
const statusChangeSchema = z.object({
  status: z.enum(STATUSES),
  assignee: z.string().trim().min(2).max(80),
  text: z.string().trim().min(3).max(2000),
});

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

type Reply = { status: number; body: unknown };
type Actor = { id: string; isAnalyst: boolean };
type Dependencies = {
  repository: TicketRepository;
  serviceToken: string;
  isDown: () => boolean;
  logger: Logger;
  now?: () => Date;
};

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'body_too_large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, 'invalid_input');
  return result.data;
}

export function createTicketServer(dependencies: Dependencies): Server {
  const { repository, serviceToken, isDown, logger, now = () => new Date() } = dependencies;
  const registry = new Registry();
  const requests = new Counter({
    name: 'nexo_tickets_requests_total',
    help: 'Requisições por método e status',
    labelNames: ['method', 'status'] as const,
    registers: [registry],
  });

  function authenticate(request: IncomingMessage): Actor {
    const token = request.headers.authorization?.replace(/^Bearer /, '') ?? '';
    if (!secretsMatch(token, serviceToken)) throw new HttpError(401, 'unauthorized');
    const id = parse(requesterSchema, request.headers['x-actor-id']);
    return { id, isAnalyst: request.headers['x-actor-role'] === 'analyst' };
  }

  /** Chamado de outra pessoa responde igual a chamado inexistente, para não revelar que existe. */
  async function findFor(actor: Actor, id: string): Promise<Ticket> {
    const ticket = await repository.find(id);
    if (!ticket || (!actor.isAnalyst && ticket.requesterId !== actor.id)) {
      throw new HttpError(404, 'ticket_not_found');
    }
    return ticket;
  }

  async function handle(request: IncomingMessage, url: URL): Promise<Reply> {
    const actor = authenticate(request);
    if (isDown()) throw new HttpError(503, 'unavailable');

    const [resource, id = '', action, ...rest] = url.pathname.split('/').filter(Boolean);
    if (resource !== 'tickets' || rest.length > 0) throw new HttpError(404, 'not_found');
    const route = `${request.method} ${id ? 'ticket' : 'tickets'}${action ? `/${action}` : ''}`;
    const at = now().toISOString();

    switch (route) {
      case 'GET tickets': {
        const requested = url.searchParams.get('requesterId');
        const requesterId = actor.isAnalyst && requested ? parse(requesterSchema, requested) : actor.id;
        return { status: 200, body: await repository.listByRequester(requesterId) };
      }
      case 'POST tickets': {
        const key = parse(idempotencyKeySchema, request.headers['idempotency-key']);
        const input = parse(newTicketSchema, await readJson(request));
        return { status: 201, body: await repository.create(input, actor.id, key, now()) };
      }
      case 'GET ticket':
        return { status: 200, body: await findFor(actor, id) };
      case 'POST ticket/notes': {
        const ticket = await findFor(actor, id);
        const { text } = parse(ticketNoteSchema, await readJson(request));
        if (!isOpen(ticket)) throw new HttpError(409, 'ticket_resolved');
        return { status: 200, body: await repository.change(ticket, {}, { at, author: actor.id, text }) };
      }
      case 'POST ticket/reopen': {
        const ticket = await findFor(actor, id);
        const { text } = parse(ticketNoteSchema, await readJson(request));
        if (!canReopen(ticket, now())) throw new HttpError(409, 'reopen_window_closed');
        const changes = { status: 'open', resolvedAt: null } as const;
        return {
          status: 200,
          body: await repository.change(ticket, changes, { at, author: actor.id, text }),
        };
      }
      case 'POST ticket/status': {
        if (!actor.isAnalyst) throw new HttpError(403, 'analyst_only');
        const ticket = await findFor(actor, id);
        const { status, assignee, text } = parse(statusChangeSchema, await readJson(request));
        const changes = { status, assignee, resolvedAt: status === 'resolved' ? at : null };
        return {
          status: 200,
          body: await repository.change(ticket, changes, { at, author: actor.id, text }),
        };
      }
      default:
        throw new HttpError(id || action ? 404 : 405, 'not_found');
    }
  }

  return createServer((request, response) => {
    const startedAt = performance.now();
    const requestId = correlationId(request.headers[CORRELATION_HEADER] as string | undefined);
    const send = ({ status, body }: Reply): void => {
      const headers: Record<string, string> = {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        [CORRELATION_HEADER]: requestId,
      };
      if (status === 503) headers['retry-after'] = RETRY_AFTER_SECONDS;
      response.writeHead(status, headers).end(JSON.stringify(body));
      requests.inc({ method: request.method ?? 'OTHER', status: String(status) });
      logger.info('http_request', {
        correlationId: requestId,
        method: request.method,
        status,
        ms: Math.round(performance.now() - startedAt),
      });
    };

    const url = new URL(request.url ?? '/', 'http://tickets.local');
    if (url.pathname === '/health' || url.pathname === '/ready') {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}');
      return;
    }
    if (url.pathname === '/metrics') {
      void registry.metrics().then((body) => {
        response.writeHead(200, { 'content-type': registry.contentType }).end(body);
      });
      return;
    }
    handle(request, url).then(send, (error: unknown) => {
      if (error instanceof HttpError) {
        send({ status: error.status, body: { error: error.code } });
        return;
      }
      logger.error('unexpected_error', { correlationId: requestId, error });
      send({ status: 500, body: { error: 'internal_error' } });
    });
  });
}
