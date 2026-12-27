import { RateLimiter, SEEDS_SCHEMA } from '@nexo/database';

export const CHAT_SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, department TEXT NOT NULL,
    operating_system TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('employee', 'analyst')),
    password_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users (id), expires_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES users (id),
    state TEXT NOT NULL CHECK (state IN ('agent', 'waiting_analyst', 'with_analyst', 'resolved')),
    analyst_id TEXT REFERENCES users (id), handoff TEXT, seen_message_id INTEGER NOT NULL DEFAULT 0,
    busy_until TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS conversations_by_employee ON conversations (employee_id, state);
  CREATE TABLE IF NOT EXISTS messages (
    id SERIAL PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations (id),
    role TEXT NOT NULL CHECK (role IN ('employee', 'agent', 'analyst', 'system')), author TEXT,
    text TEXT NOT NULL, cards TEXT NOT NULL, steps TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages (conversation_id, id);
  CREATE TABLE IF NOT EXISTS drafts (
    number SERIAL PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations (id),
    status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled')),
    payload TEXT NOT NULL, ticket_id TEXT
  );
  ${RateLimiter.schema}
  ${SEEDS_SCHEMA}
`;
