import pg from 'pg';
import type { Database } from './index.ts';

/** Qualquer número fixo serve: impede duas instâncias de criarem as tabelas ao mesmo tempo. */
const SCHEMA_LOCK = 4071;

/** Troca `?` por `$1`, `$2`... Nenhum comando do projeto tem interrogação dentro de texto. */
export function numbered(sql: string): string {
  let position = 0;
  return sql.replaceAll('?', () => `$${++position}`);
}

export async function openPostgres(url: string, schema: string): Promise<Database> {
  const pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10_000 });
  // Conexão ociosa derrubada pelo servidor: o pool abre outra. Sem isto, o processo cairia.
  pool.on('error', () => undefined);
  await pool.query(`BEGIN; SELECT pg_advisory_xact_lock(${SCHEMA_LOCK}); ${schema}; COMMIT;`);

  const query = (sql: string, values: unknown[]) => pool.query(numbered(sql), values);
  return {
    all: async <Row>(sql: string, ...values: unknown[]) => (await query(sql, values)).rows as Row[],
    get: async <Row>(sql: string, ...values: unknown[]) => (await query(sql, values)).rows[0] as Row | undefined,
    run: async (sql, ...values) => (await query(sql, values)).rowCount ?? 0,
    close: () => pool.end(),
  };
}
