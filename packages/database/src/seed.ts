import type { Database } from './index.ts';

export const SEEDS_SCHEMA = `CREATE TABLE IF NOT EXISTS seeds (name TEXT PRIMARY KEY, at TEXT NOT NULL);`;

/**
 * Diz se é a vez deste processo de gravar os dados de demonstração: na primeira partida e, com
 * `maxAgeMs` acima de zero, quando os últimos já passaram desse tempo. Entre várias instâncias
 * partindo juntas, só uma recebe `true`.
 */
export async function claimSeed(database: Database, name: string, now: Date, maxAgeMs = 0): Promise<boolean> {
  const cutoff = maxAgeMs > 0 ? new Date(now.getTime() - maxAgeMs).toISOString() : '';
  const changed = await database.run(
    `INSERT INTO seeds (name, at) VALUES (?, ?)
     ON CONFLICT (name) DO UPDATE SET at = excluded.at WHERE seeds.at < ?`,
    name,
    now.toISOString(),
    cutoff,
  );
  return changed === 1;
}

const COMPANY = 'company';

/**
 * Um banco serve à demonstração ou a uma empresa, nunca às duas. Sem esta trava, uma variável apagada
 * criaria contas de senha pública no banco da empresa e apagaria os chamados dela.
 */
export async function reservePurpose(database: Database, isDemo: boolean, now: Date): Promise<void> {
  const names = (await database.all<{ name: string }>('SELECT name FROM seeds')).map(({ name }) => name);
  if (isDemo && names.includes(COMPANY)) {
    throw new Error('Este banco é de uma empresa. Informe COMPANY_FILE ou use outro banco para a demonstração.');
  }
  if (isDemo) return;
  if (names.some((name) => name !== COMPANY)) {
    throw new Error('Este banco tem dados de demonstração. Use um banco novo para a empresa.');
  }
  await claimSeed(database, COMPANY, now);
}
