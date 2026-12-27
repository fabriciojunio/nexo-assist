import type { Database } from './index.ts';

type Options = { max: number; windowMs: number; now?: () => Date };

/** Janela deslizante no banco, para valer mesmo com várias instâncias. Precisa da tabela `hits`. */
export class RateLimiter {
  static readonly schema = `
    CREATE TABLE IF NOT EXISTS hits (key TEXT NOT NULL, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS hits_by_key ON hits (key, at);`;

  private readonly database: Database;
  private readonly max: number;
  private readonly windowMs: number;
  private readonly now: () => Date;

  constructor(database: Database, { max, windowMs, now = () => new Date() }: Options) {
    this.database = database;
    this.max = max;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Segundos até liberar de novo, ou 0 quando ainda pode. Não conta como uso. */
  async retryAfter(key: string): Promise<number> {
    const blocking = await this.database.get<{ at: string }>(
      'SELECT at FROM hits WHERE key = ? AND at > ? ORDER BY at DESC LIMIT 1 OFFSET ?',
      key,
      this.windowStart(),
      this.max - 1,
    );
    if (!blocking) return 0;
    return Math.ceil((new Date(blocking.at).getTime() + this.windowMs - this.now().getTime()) / 1000);
  }

  async hit(key: string): Promise<void> {
    await this.database.run('DELETE FROM hits WHERE key = ? AND at <= ?', key, this.windowStart());
    await this.database.run('INSERT INTO hits (key, at) VALUES (?, ?)', key, this.now().toISOString());
  }

  async clear(key: string): Promise<void> {
    await this.database.run('DELETE FROM hits WHERE key = ?', key);
  }

  private windowStart(): string {
    return new Date(this.now().getTime() - this.windowMs).toISOString();
  }
}
