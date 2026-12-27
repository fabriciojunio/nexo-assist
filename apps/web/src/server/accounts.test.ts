import type { SessionUser } from '../shared/types.ts';
import { beforeEach, describe, expect, it } from 'vitest';
import { Accounts, credentialsSchema } from './accounts.ts';
import { openDatabase } from './database.ts';
import { readEnv } from './env.ts';
import { RateLimiter } from './rate-limit.ts';
import { PEOPLE } from './seed.ts';

const ana = PEOPLE[0] as SessionUser;
const signIn = { email: ana.email, password: 'senha-de-teste', remember: false };

describe('contas', () => {
  const database = openDatabase(':memory:');
  let now = new Date('2026-12-16T13:00:00Z');
  let accounts: Accounts;
  beforeEach(async () => {
    accounts = new Accounts(database, () => now);
    await accounts.add(ana, 'senha-de-teste');
  });

  it('entra, guarda só o hash do token e sai', async () => {
    const { token } = await accounts.signIn(signIn);
    expect(accounts.userOf(token)).toEqual(ana);
    expect(JSON.stringify(database.prepare('SELECT * FROM sessions').all())).not.toContain(token);
    accounts.signOut(token);
    expect(accounts.userOf(token)).toBeNull();
    expect(accounts.userOf(undefined)).toBeNull();
  });

  it('expira a sessão, e "manter conectado" dura mais', async () => {
    const short = await accounts.signIn(signIn);
    const long = await accounts.signIn({ ...signIn, remember: true });
    now = new Date(now.getTime() + 24 * 3_600_000);
    expect(accounts.userOf(short.token)).toBeNull();
    expect(accounts.userOf(long.token)?.id).toBe('ana');
  });

  it('responde igual para senha errada e conta inexistente, e bloqueia após 5 erros', async () => {
    const wrong = { ...signIn, password: 'errada' };
    const ghost = await accounts.signIn({ ...signIn, email: 'ninguem@nexo.com.br' }).catch((error: unknown) => error);
    const failure = await accounts.signIn(wrong).catch((error: unknown) => error);
    expect(ghost).toEqual(failure);
    for (let index = 0; index < 4; index++) await accounts.signIn(wrong).catch(() => undefined);
    await expect(accounts.signIn(signIn)).rejects.toMatchObject({ status: 429 });
  }, 20_000);

  it('normaliza o e-mail', () => {
    expect(credentialsSchema.parse({ email: ' ANA.Souza@nexo.com.br ', password: 'x' }).email).toBe(ana.email);
  });
});

describe('configuração', () => {
  it('aponta a variável errada sem mostrar o valor', () => {
    expect(() => readEnv({ TICKETS_SERVICE_TOKEN: 'curto', DEMO_PASSWORD: 'senha-de-teste' })).toThrow(
      /TICKETS_SERVICE_TOKEN(?!.*'curto')/,
    );
  });

  it('trata variável vazia como ausente', () => {
    const env = readEnv({ TICKETS_SERVICE_TOKEN: 'x'.repeat(32), DEMO_PASSWORD: 'senha-de-teste', AGENT_BASE_URL: '' });
    expect(env.AGENT_BASE_URL).toBeUndefined();
  });
});

it('limite de uso libera quando a janela passa', () => {
  let now = 0;
  const limiter = new RateLimiter({ max: 2, windowMs: 1000, now: () => now });
  limiter.hit('a');
  limiter.hit('a');
  expect(limiter.retryAfter('a')).toBe(1);
  expect(limiter.retryAfter('b')).toBe(0);
  now = 1001;
  expect(limiter.retryAfter('a')).toBe(0);
});
