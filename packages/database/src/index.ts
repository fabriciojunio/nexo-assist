import { openPostgres } from './postgres.ts';
import { openSqlite } from './sqlite.ts';

export { RateLimiter } from './rate-limit.ts';
export { claimSeed, reservePurpose, SEEDS_SCHEMA } from './seed.ts';

export type Value = string | number | null;

/**
 * O pouco de SQL que o projeto usa, igual nos dois bancos. Cada comando é atômico sozinho e não há
 * transação na interface: o que precisa ser indivisível cabe em um comando só.
 */
export type Database = {
  all<Row>(sql: string, ...values: Value[]): Promise<Row[]>;
  get<Row>(sql: string, ...values: Value[]): Promise<Row | undefined>;
  /** Devolve quantas linhas mudaram. */
  run(sql: string, ...values: Value[]): Promise<number>;
  close(): Promise<void>;
};

/** `postgres://...` usa PostgreSQL. Qualquer outro texto é o caminho de um arquivo SQLite, ou `:memory:`. */
export const openDatabase = (location: string, schema: string): Promise<Database> =>
  /^postgres(ql)?:/.test(location) ? openPostgres(location, schema) : openSqlite(location, schema);
