import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { RateLimiter, type Database } from '@nexo/database';
import { z } from 'zod';
import type { SessionUser } from '../shared/types.ts';
import { AppError } from './errors.ts';
import { hashPassword, verifyPassword } from './passwords.ts';

const HOUR_MS = 60 * 60 * 1000;
const SESSION_MS = 12 * HOUR_MS;
const REMEMBERED_MS = 7 * 24 * HOUR_MS;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(120)),
  password: z.string().min(1).max(200),
  remember: z.boolean().default(false),
});
export type Credentials = z.infer<typeof credentialsSchema>;

export const newPasswordSchema = z.object({
  current: z.string().min(1).max(200),
  next: z.string().min(12, 'A senha nova precisa de 12 caracteres ou mais.').max(200),
});
export const newAccountSchema = z.object({
  email: credentialsSchema.shape.email,
  name: z.string().trim().min(2).max(80),
  department: z.string().trim().min(2).max(60),
  operatingSystem: z.string().trim().min(2).max(40),
  role: z.enum(['employee', 'analyst']),
});

export type NewPassword = z.infer<typeof newPasswordSchema>;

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

/** Nenhuma senha gera este valor, então a conta fica fechada. */
const BLOCKED = 'bloqueada';
const temporaryPassword = (): string => randomBytes(12).toString('base64url');

/** Contas e sessões. O banco guarda só o hash do token: quem lê o banco não consegue entrar. */
export class Accounts {
  private readonly database: Database;
  private readonly now: () => Date;
  private readonly failures: RateLimiter;
  private decoyHash: Promise<string> | undefined;

  constructor(database: Database, now: () => Date = () => new Date()) {
    this.database = database;
    this.now = now;
    this.failures = new RateLimiter(database, { max: 5, windowMs: 15 * 60 * 1000, now });
  }

  async add(user: SessionUser, password: string): Promise<void> {
    await this.database.run(
      `INSERT INTO users (id, email, name, department, operating_system, role, password_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET password_hash = excluded.password_hash`,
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
    const wait = await this.failures.retryAfter(email);
    if (wait > 0) throw new AppError(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.', wait);

    const row = await this.database.get('SELECT * FROM users WHERE email = ?', email);
    const user = row ? userRow.parse(row) : null;
    // Conta inexistente passa pelo mesmo cálculo, para o tempo de resposta não revelar quem tem conta.
    const matches = await verifyPassword(
      password,
      user?.password_hash ?? (await (this.decoyHash ??= hashPassword(randomBytes(16).toString('hex')))),
    );
    if (!user || !matches) {
      await this.failures.hit(email);
      throw new AppError(401, 'E-mail ou senha incorretos.');
    }

    await this.failures.clear(email);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(this.now().getTime() + (remember ? REMEMBERED_MS : SESSION_MS));
    await this.database.run('DELETE FROM sessions WHERE expires_at <= ?', this.now().toISOString());
    await this.database.run(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
      digest(token),
      user.id,
      expiresAt.toISOString(),
    );
    return { token, expiresAt };
  }

  async userOf(token: string | undefined): Promise<SessionUser | null> {
    if (!token) return null;
    const row = await this.database.get(
      `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE token_hash = ? AND expires_at > ?`,
      digest(token),
      this.now().toISOString(),
    );
    return row ? toUser(userRow.parse(row)) : null;
  }

  async changePassword(user: SessionUser, token: string, { current, next }: NewPassword): Promise<void> {
    const wait = await this.failures.retryAfter(user.email);
    if (wait > 0) throw new AppError(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.', wait);
    const row = await this.database.get('SELECT * FROM users WHERE id = ?', user.id);
    if (!row || !(await verifyPassword(current, userRow.parse(row).password_hash))) {
      await this.failures.hit(user.email);
      throw new AppError(400, 'A senha atual não confere.');
    }
    if (current === next) throw new AppError(400, 'Escolha uma senha diferente da atual.');
    await this.failures.clear(user.email);
    await this.database.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(next), user.id);
    // Quem estava com a senha antiga em outro aparelho sai na hora.
    await this.database.run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', user.id, digest(token));
  }

  /** Cria a conta com uma senha provisória, que só existe na resposta deste método. */
  async create(account: z.infer<typeof newAccountSchema>): Promise<string> {
    if (await this.database.get('SELECT id FROM users WHERE email = ?', account.email)) {
      throw new Error(`Já existe conta com o e-mail ${account.email}.`);
    }
    const password = temporaryPassword();
    await this.add({ ...account, id: randomUUID() }, password);
    return password;
  }

  async resetPassword(email: string): Promise<string> {
    const password = temporaryPassword();
    await this.replaceHash(email, await hashPassword(password));
    return password;
  }

  /** O histórico continua, mas a pessoa sai e não entra mais. `resetPassword` desfaz. */
  async block(email: string): Promise<void> {
    await this.replaceHash(email, BLOCKED);
  }

  async list(): Promise<(SessionUser & { blocked: boolean })[]> {
    const rows = await this.database.all('SELECT * FROM users ORDER BY name');
    return rows.map((row) => {
      const parsed = userRow.parse(row);
      return { ...toUser(parsed), blocked: parsed.password_hash === BLOCKED };
    });
  }

  private async replaceHash(email: string, hash: string): Promise<void> {
    const changed = await this.database.run('UPDATE users SET password_hash = ? WHERE email = ?', hash, email);
    if (changed === 0) throw new Error(`Não há conta com o e-mail ${email}.`);
    await this.database.run('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ?)', email);
    await this.failures.clear(email);
  }

  async signOut(token: string): Promise<void> {
    await this.database.run('DELETE FROM sessions WHERE token_hash = ?', digest(token));
  }
}
