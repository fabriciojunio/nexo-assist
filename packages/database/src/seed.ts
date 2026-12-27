import type { Database } from './index.ts';

export const SEEDS_SCHEMA = `CREATE TABLE IF NOT EXISTS seeds (name TEXT PRIMARY KEY, at TEXT NOT NULL);`;

const HOUR_MS = 60 * 60 * 1000;

/**
 * Diz se é a vez deste processo de gravar os dados de demonstração: na primeira partida e, com
 * `resetHours` acima de zero, quando os últimos já passaram desse tempo. Entre várias instâncias
 * partindo juntas, só uma recebe `true`.
 */
export async function claimSeed(database: Database, name: string, now: Date, resetHours = 0): Promise<boolean> {
  const cutoff = resetHours > 0 ? new Date(now.getTime() - resetHours * HOUR_MS).toISOString() : '';
  const changed = await database.run(
    `INSERT INTO seeds (name, at) VALUES (?, ?)
     ON CONFLICT (name) DO UPDATE SET at = excluded.at WHERE seeds.at < ?`,
    name,
    now.toISOString(),
    cutoff,
  );
  return changed === 1;
}
