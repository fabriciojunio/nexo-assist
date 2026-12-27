import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Database } from './index.ts';

/** O módulo só é carregado aqui: a versão publicada usa PostgreSQL e não precisa dele. */
export async function openSqlite(path: string, schema: string): Promise<Database> {
  const { DatabaseSync } = await import('node:sqlite');
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const connection = new DatabaseSync(path);
  connection.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  connection.exec(schema.replaceAll('SERIAL PRIMARY KEY', 'INTEGER PRIMARY KEY AUTOINCREMENT'));

  // `async` faz o erro do SQLite chegar como promessa recusada, igual ao do PostgreSQL.
  return {
    // eslint-disable-next-line @typescript-eslint/require-await
    all: async <Row>(sql: string, ...values: (string | number | null)[]) =>
      connection.prepare(sql).all(...values) as Row[],
    // eslint-disable-next-line @typescript-eslint/require-await
    get: async <Row>(sql: string, ...values: (string | number | null)[]) =>
      connection.prepare(sql).get(...values) as Row | undefined,
    // eslint-disable-next-line @typescript-eslint/require-await
    run: async (sql, ...values) => Number(connection.prepare(sql).run(...values).changes),
    // eslint-disable-next-line @typescript-eslint/require-await
    close: async () => {
      connection.close();
    },
  };
}
