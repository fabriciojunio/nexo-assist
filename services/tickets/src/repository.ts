import { DatabaseSync } from 'node:sqlite';
import { ticketSchema, type NewTicket, type Ticket, type TicketEntry } from '@nexo/core';

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    body TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS tickets_by_requester ON tickets (requester_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS idempotency (
    key TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL REFERENCES tickets (id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT;
  INSERT OR IGNORE INTO counters VALUES ('ticket', 20519);
`;

type Row = { body: string };
const parse = (row: unknown): Ticket => ticketSchema.parse(JSON.parse((row as Row).body));

export class TicketRepository {
  readonly #db: DatabaseSync;

  constructor(path: string) {
    this.#db = new DatabaseSync(path);
    this.#db.exec(SCHEMA);
  }

  isEmpty(): boolean {
    return this.#db.prepare('SELECT 1 FROM tickets LIMIT 1').get() === undefined;
  }

  save(ticket: Ticket): void {
    this.#db
      .prepare(
        `INSERT INTO tickets (id, requester_id, updated_at, body) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, body = excluded.body`,
      )
      .run(ticket.id, ticket.requesterId, ticket.updatedAt, JSON.stringify(ticket));
  }

  find(id: string): Ticket | null {
    const row = this.#db.prepare('SELECT body FROM tickets WHERE id = ?').get(id);
    return row ? parse(row) : null;
  }

  listByRequester(requesterId: string): Ticket[] {
    return this.#db
      .prepare('SELECT body FROM tickets WHERE requester_id = ? ORDER BY updated_at DESC')
      .all(requesterId)
      .map(parse);
  }

  /**
   * Cria uma única vez por chave. Se a resposta se perder na rede e o cliente repetir o pedido,
   * recebe o mesmo chamado em vez de abrir outro.
   */
  create(input: NewTicket, requesterId: string, key: string, now: Date): Ticket {
    const scopedKey = `${requesterId}:${key}`;
    const known = this.#db.prepare('SELECT ticket_id FROM idempotency WHERE key = ?').get(scopedKey) as
      { ticket_id: string } | undefined;
    if (known) return this.#mustFind(known.ticket_id);

    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const { value } = this.#db
        .prepare(`UPDATE counters SET value = value + 1 WHERE name = 'ticket' RETURNING value`)
        .get() as { value: number };
      const at = now.toISOString();
      const ticket: Ticket = {
        ...input,
        id: `${input.type === 'incident' ? 'INC' : 'REQ'}-${value}`,
        requesterId,
        status: 'open',
        assignee: null,
        createdAt: at,
        updatedAt: at,
        resolvedAt: null,
        entries: [],
      };
      this.save(ticket);
      this.#db.prepare('INSERT INTO idempotency VALUES (?, ?)').run(scopedKey, ticket.id);
      this.#db.exec('COMMIT');
      return ticket;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  change(ticket: Ticket, changes: Partial<Ticket>, entry: TicketEntry): Ticket {
    const next = { ...ticket, ...changes, updatedAt: entry.at, entries: [...ticket.entries, entry] };
    this.save(next);
    return next;
  }

  close(): void {
    this.#db.close();
  }

  #mustFind(id: string): Ticket {
    const ticket = this.find(id);
    if (!ticket) throw new Error(`Chamado ${id} registrado na idempotência, mas ausente`);
    return ticket;
  }
}
