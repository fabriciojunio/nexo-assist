import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { claimSeed, openDatabase, RateLimiter, reservePurpose, SEEDS_SCHEMA, type Database } from './index.ts';
import { numbered } from './postgres.ts';

const SCHEMA = `CREATE TABLE IF NOT EXISTS notes (id SERIAL PRIMARY KEY, text TEXT);
  ${RateLimiter.schema} ${SEEDS_SCHEMA}`;
const HOUR = 3_600_000;
const at = (hour: number) => new Date(Date.UTC(2026, 11, 27, hour));

/** Com TEST_DATABASE_URL a mesma bateria roda no PostgreSQL, como na esteira. */
describe(process.env.TEST_DATABASE_URL ? 'postgres' : 'sqlite', () => {
  let database: Database;
  beforeAll(async () => {
    database = await openDatabase(process.env.TEST_DATABASE_URL ?? ':memory:', SCHEMA);
    await database.run('DELETE FROM notes');
    await database.run('DELETE FROM seeds');
  });
  afterAll(() => database.close());

  it('grava, lê e conta o que mudou', async () => {
    const created = await database.get<{ id: number }>('INSERT INTO notes (text) VALUES (?) RETURNING id', 'um');
    expect(typeof created?.id).toBe('number');
    expect(await database.run('INSERT INTO notes (text) VALUES (?), (?)', 'dois', null)).toBe(2);
    expect(await database.all('SELECT text FROM notes ORDER BY id')).toEqual([
      { text: 'um' },
      { text: 'dois' },
      { text: null },
    ]);
    expect(await database.get('SELECT text FROM notes WHERE text = ?', 'nada')).toBeUndefined();
  });

  it('trata valor como dado, nunca como comando', async () => {
    const attack = "x'; DROP TABLE notes; --";
    await database.run('INSERT INTO notes (text) VALUES (?)', attack);
    expect(await database.get('SELECT text FROM notes WHERE text = ?', attack)).toEqual({ text: attack });
  });

  it('separa o banco da empresa do banco da demonstração', async () => {
    await claimSeed(database, 'chat', at(1));
    await expect(reservePurpose(database, false, at(2))).rejects.toThrow('dados de demonstração');
    await reservePurpose(database, true, at(2));

    await database.run('DELETE FROM seeds');
    await reservePurpose(database, false, at(3));
    await reservePurpose(database, false, at(4));
    await expect(reservePurpose(database, true, at(5))).rejects.toThrow('é de uma empresa');
    await database.run('DELETE FROM seeds');
  });

  it('recusa comando inválido como promessa', async () => {
    await expect(database.run('SELECT * FROM inexistente')).rejects.toThrow();
  });

  it('entrega a carga inicial a um só, e de novo só depois do prazo', async () => {
    const claims = await Promise.all([1, 2, 3].map(() => claimSeed(database, 'a', at(0), 12 * HOUR)));
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await claimSeed(database, 'a', at(11), 12 * HOUR)).toBe(false);
    expect(await claimSeed(database, 'a', at(13), 12 * HOUR)).toBe(true);
    expect(await claimSeed(database, 'a', at(23))).toBe(false);
  });
});

it('numera os parâmetros para o PostgreSQL', () => {
  expect(numbered('UPDATE t SET a = ? WHERE b = ?')).toBe('UPDATE t SET a = $1 WHERE b = $2');
});
