import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '@nexo/telemetry';
import { openDatabase, type Database } from '@nexo/database';
import { ticketSchema, type NewTicket, type Ticket } from '@nexo/core';
import { createInstability } from './instability.ts';
import { TicketRepository, TICKETS_SCHEMA } from './repository.ts';
import { seedTickets } from './seed.ts';
import { createTicketServer } from './server.ts';

const TOKEN = 'token-de-teste-com-32-caracteres!!';
const NOW = new Date('2026-12-23T13:00:00.000Z');

const NEW_TICKET: NewTicket = {
  type: 'incident',
  category: 'network',
  priority: 'high',
  affected: 'self',
  title: 'VPN não conecta',
  description: 'Erro 809 desde ontem no Windows 11',
};

let server: Server;
let repository: TicketRepository;
let database: Database;
let down = false;

beforeEach(async () => {
  down = false;
  database = await openDatabase(process.env.TEST_DATABASE_URL ?? ':memory:', TICKETS_SCHEMA);
  repository = new TicketRepository(database);
  await repository.reset(seedTickets(NOW));
  server = createTicketServer({
    repository,
    serviceToken: TOKEN,
    isDown: () => down,
    now: () => NOW,
    logger: createLogger({ service: 'teste', write: () => {} }),
  });
  await new Promise<void>((resolve) => void server.listen(0, '127.0.0.1', resolve));
});
afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  await database.close();
});

type Call = { as?: string; analyst?: boolean; method?: string; body?: unknown; headers?: Record<string, string> };
async function call(path: string, options: Call = {}) {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers: {
      authorization: `Bearer ${TOKEN}`,
      'x-actor-id': options.as ?? 'ana',
      ...(options.analyst ? { 'x-actor-role': 'analyst' } : {}),
      ...options.headers,
    },
    ...(options.body === undefined
      ? {}
      : { body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body) }),
  });
  const text = await response.text();
  const json: unknown = response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text;
  return { status: response.status, json, headers: response.headers };
}
const create = (key: string, as = 'ana') =>
  call('/tickets', { as, body: NEW_TICKET, headers: { 'idempotency-key': key } });

describe('privacidade', () => {
  it('lista só os chamados de quem pede, mesmo tentando o id de outra pessoa', async () => {
    const { json } = await call('/tickets?requesterId=bruno');
    expect((json as Ticket[]).every((ticket) => ticket.requesterId === 'ana')).toBe(true);
    expect(json as Ticket[]).toHaveLength(5);
  });
  it('chamado de outra pessoa responde igual a chamado inexistente', async () => {
    const other = await call('/tickets/INC-20402');
    const missing = await call('/tickets/INC-99999');
    expect(other.status).toBe(404);
    expect(other.json).toEqual(missing.json);
  });
  it.each(['notes', 'reopen'])('não deixa escrever em chamado alheio (%s)', async (action) => {
    expect((await call(`/tickets/INC-20402/${action}`, { body: { text: 'invasão' } })).status).toBe(404);
  });
  it('analista enxerga os chamados do funcionário', async () => {
    const { json } = await call('/tickets?requesterId=bruno', { as: 'rafael', analyst: true });
    expect((json as Ticket[]).map((ticket) => ticket.id)).toEqual(['INC-20402']);
  });
});

describe('autenticação e entrada', () => {
  it('recusa token errado ou ausente', async () => {
    expect((await call('/tickets', { headers: { authorization: 'Bearer errado' } })).status).toBe(401);
    expect((await call('/tickets', { headers: { authorization: '' } })).status).toBe(401);
  });
  it('recusa identidade malformada', async () => {
    expect((await call('/tickets', { as: 'ana;drop' })).status).toBe(400);
  });
  it('recusa corpo inválido, JSON quebrado e corpo grande', async () => {
    const headers = { 'idempotency-key': 'chave-0001' };
    expect((await call('/tickets', { body: { ...NEW_TICKET, priority: 'urgente' }, headers })).status).toBe(400);
    expect((await call('/tickets', { body: '{', headers })).status).toBe(400);
    expect((await call('/tickets', { body: 'x'.repeat(20_000), headers })).status).toBe(413);
    expect((await call('/tickets', { body: NEW_TICKET })).status).toBe(400);
  });
  it('rota desconhecida é 404 e método errado é 405', async () => {
    expect((await call('/outra')).status).toBe(404);
    expect((await call('/tickets/INC-20311/apagar', { body: {} })).status).toBe(404);
    expect((await call('/tickets', { method: 'DELETE' })).status).toBe(405);
  });
});

describe('escrita', () => {
  it('cria com número do tipo certo e aberto', async () => {
    const { status, json } = await create('chave-0001');
    expect(status).toBe(201);
    expect(ticketSchema.parse(json)).toMatchObject({
      id: expect.stringMatching(/^INC-\d{5}$/) as string,
      status: 'open',
      requesterId: 'ana',
    });
  });
  it('repetir a chave devolve o mesmo chamado; outra pessoa com a mesma chave cria o seu', async () => {
    const first = (await create('chave-0001')).json as Ticket;
    const retry = (await create('chave-0001')).json as Ticket;
    const other = (await create('chave-0001', 'bruno')).json as Ticket;
    expect(retry.id).toBe(first.id);
    expect(other.id).not.toBe(first.id);
  });
  it('acrescenta informação ao chamado aberto e recusa no resolvido', async () => {
    const { json } = await call('/tickets/INC-20311/notes', { body: { text: 'Piorou hoje' } });
    expect((json as Ticket).entries.at(-1)?.text).toBe('Piorou hoje');
    expect((json as Ticket).updatedAt).toBe(NOW.toISOString());
    expect((await call('/tickets/INC-20150/notes', { body: { text: 'Piorou hoje' } })).status).toBe(409);
  });
  it('reabre até 7 dias depois, não mais que isso', async () => {
    const { json } = await call('/tickets/INC-20150/reopen', { body: { text: 'Bloqueou de novo' } });
    expect(json).toMatchObject({ status: 'open', resolvedAt: null });
    expect((await call('/tickets/INC-19877/reopen', { body: { text: 'Voltou' } })).status).toBe(409);
  });
  it('só analista muda o status', async () => {
    const body = { status: 'resolved', assignee: 'Rafael Lima', text: 'Driver atualizado' };
    expect((await call('/tickets/INC-20311/status', { body })).status).toBe(403);
    const { json } = await call('/tickets/INC-20311/status', { body, as: 'rafael', analyst: true });
    expect(json).toMatchObject({ status: 'resolved', assignee: 'Rafael Lima', resolvedAt: NOW.toISOString() });
  });
});

describe('operação', () => {
  it('durante a queda responde 503 com Retry-After, e a saúde continua respondendo', async () => {
    down = true;
    const { status, headers } = await call('/tickets');
    expect(status).toBe(503);
    expect(headers.get('retry-after')).toBe('2');
    expect((await call('/health')).status).toBe(200);
  });
  it('devolve o id de correlação recebido e publica métricas', async () => {
    const { headers } = await call('/tickets', { headers: { 'x-correlation-id': 'turno-1234' } });
    expect(headers.get('x-correlation-id')).toBe('turno-1234');
    expect((await call('/metrics')).json).toContain('nexo_tickets_requests_total{method="GET",status="200"} 1');
  });
  it('erro inesperado vira 500 sem detalhe interno', async () => {
    repository.listByRequester = () => {
      throw new Error('caminho /segredo');
    };
    const { status, json } = await call('/tickets');
    expect(status).toBe(500);
    expect(json).toEqual({ error: 'internal_error' });
  });
  it('a queda dura o tempo configurado e depois passa', () => {
    let clock = 0;
    const draws = [0.9, 0.01, 0.9];
    const isDown = createInstability({
      outageRate: 0.05,
      outageMs: 1000,
      now: () => clock,
      random: () => draws.shift() ?? 1,
    });
    expect(isDown()).toBe(false);
    expect(isDown()).toBe(true);
    clock = 999;
    expect(isDown()).toBe(true);
    clock = 1000;
    expect(isDown()).toBe(false);
  });
});
