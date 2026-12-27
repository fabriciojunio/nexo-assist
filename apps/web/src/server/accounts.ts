import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { SessionUser } from '../shared/types.ts';
import { AppError } from './errors.ts';
import { hashPassword, verifyPassword } from './passwords.ts';
import { RateLimiter } from './rate-limit.ts';

const HOUR_MS = 60 * 60 * 1000;
const SESSION_MS = 12 * HOUR_MS;
const REMEMBERED_MS = 7 * 24 * HOUR_MS;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(120)),
  password: z.string().min(1).max(200),
  remember: z.boolean().default(false),
});
export type Credentials = z.infer<typeof credentialsSchema>;

const userRow = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  department: z.string(),
  operating_system: z.string(),
  role: z.enum(['employee', 'analyst']),
  password_hash: z.string(),
});

const toUser = (row: z.infer<typeof userRow>): SessionUser => ({
  id: row.id,
  email: row.email,
  name: row.name,
  department: row.department,
  operatingSystem: row.operating_system,
  role: row.role,
});

/** Separa o hash de sessão de qualquer outro SHA-256 do sistema. */
const SESSION_DOMAIN = 'e3650d125b6af0a8ff5724052eccccc4f54f7ed2cef9439f703bced4d4b0fc2d';
const digest = (token: string): string => createHash('sha256').update(SESSION_DOMAIN).update(token).digest('hex');

/** Contas e sessões. O banco guarda só o hash do token: quem lê o banco não consegue entrar. */
export class Accounts {
  private readonly database: DatabaseSync;
  private readonly now: () => Date;
  private readonly failures = new RateLimiter({ max: 5, windowMs: 15 * 60 * 1000 });
  private readonly decoyHash = hashPassword(randomBytes(16).toString('hex'));

  constructor(database: DatabaseSync, now: () => Date = () => new Date()) {
    this.database = database;
    this.now = now;
  }

  async add(user: SessionUser, password: string): Promise<void> {
    this.database
      .prepare(
        `INSERT INTO users (id, email, name, department, operating_system, role, password_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET password_hash = excluded.password_hash`,
      )
      .run(
        user.id,
        user.email,
        user.name,
        user.department,
        user.operatingSystem,
        user.role,
        await hashPassword(password),
      );
  }

  async signIn({ email, password, remember }: Credentials): Promise<{ token: string; expiresAt: Date }> {
    const wait = this.failures.retryAfter(email);
    if (wait > 0) throw new AppError(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.', wait);

    const row = this.database.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const user = row ? userRow.parse(row) : null;
    // Conta inexistente passa pelo mesmo cálculo, para o tempo de resposta não revelar quem tem conta.
    const matches = await verifyPassword(password, user?.password_hash ?? (await this.decoyHash));
    if (!user || !matches) {
      this.failures.hit(email);
      throw new AppError(401, 'E-mail ou senha incorretos.');
    }

    this.failures.clear(email);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(this.now().getTime() + (remember ? REMEMBERED_MS : SESSION_MS));
    this.database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(this.now().toISOString());
    this.database
      .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(digest(token), user.id, expiresAt.toISOString());
    return { token, expiresAt };
  }

  userOf(token: string | undefined): SessionUser | null {
    if (!token) return null;
    const row = this.database
      .prepare(
        `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
         WHERE token_hash = ? AND expires_at > ?`,
      )
      .get(digest(token), this.now().toISOString());
    return row ? toUser(userRow.parse(row)) : null;
  }

  signOut(token: string): void {
    this.database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
  }
}
