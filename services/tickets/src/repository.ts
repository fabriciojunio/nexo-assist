import { ticketSchema, type NewTicket, type Ticket, type TicketEntry } from '@nexo/core';
import { SEEDS_SCHEMA, type Database } from '@nexo/database';

export const TICKETS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    idempotency_key TEXT UNIQUE,
    body TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS tickets_by_requester ON tickets (requester_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
  INSERT INTO counters VALUES ('ticket', 20519) ON CONFLICT (name) DO NOTHING;
  ${SEEDS_SCHEMA}
`;

type Row = { body: string };
const parse = (row: Row): Ticket => ticketSchema.parse(JSON.parse(row.body));

export class TicketRepository {
  readonly #db: Database;

  constructor(database: Database) {
    this.#db = database;
  }

  /** Troca tudo pelos chamados de demonstração. */
  async reset(tickets: Ticket[]): Promise<void> {
    await this.#db.run('DELETE FROM tickets');
    for (const ticket of tickets) await this.#insert(ticket, null);
  }

  async find(id: string): Promise<Ticket | null> {
    const row = await this.#db.get<Row>('SELECT body FROM tickets WHERE id = ?', id);
    return row ? parse(row) : null;
  }

  async listByRequester(requesterId: string): Promise<Ticket[]> {
    const rows = await this.#db.all<Row>(
      'SELECT body FROM tickets WHERE requester_id = ? ORDER BY updated_at DESC',
      requesterId,
    );
    return rows.map(parse);
  }

  /**
   * Cria uma única vez por chave. Se a resposta se perder na rede e o cliente repetir o pedido,
   * recebe o mesmo chamado em vez de abrir outro. Pedido repetido pode pular um número.
   */
  async create(input: NewTicket, requesterId: string, key: string, now: Date): Promise<Ticket> {
    const scopedKey = `${requesterId}:${key}`;
    const counter = await this.#db.get<{ value: number }>(
      `UPDATE counters SET value = value + 1 WHERE name = 'ticket' RETURNING value`,
    );
    const at = now.toISOString();
    const ticket: Ticket = {
      ...input,
      id: `${input.type === 'incident' ? 'INC' : 'REQ'}-${counter?.value}`,
      requesterId,
      status: 'open',
      assignee: null,
      createdAt: at,
      updatedAt: at,
      resolvedAt: null,
      entries: [],
    };
    if (await this.#insert(ticket, scopedKey)) return ticket;
    const known = await this.#db.get<Row>('SELECT body FROM tickets WHERE idempotency_key = ?', scopedKey);
    if (!known) throw new Error('Chamado recusado sem outro com a mesma chave');
    return parse(known);
  }

  async change(ticket: Ticket, changes: Partial<Ticket>, entry: TicketEntry): Promise<Ticket> {
    const next = { ...ticket, ...changes, updatedAt: entry.at, entries: [...ticket.entries, entry] };
    const body = JSON.stringify(next);
    await this.#db.run('UPDATE tickets SET updated_at = ?, body = ? WHERE id = ?', next.updatedAt, body, ticket.id);
    return next;
  }

  async #insert(ticket: Ticket, idempotencyKey: string | null): Promise<boolean> {
    const inserted = await this.#db.run(
      `INSERT INTO tickets (id, requester_id, updated_at, idempotency_key, body) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      ticket.id,
      ticket.requesterId,
      ticket.updatedAt,
      idempotencyKey,
      JSON.stringify(ticket),
    );
    return inserted === 1;
  }
}
