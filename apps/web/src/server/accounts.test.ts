import { openDatabase, RateLimiter, type Database } from '@nexo/database';
import type { SessionUser } from '../shared/types.ts';
import { beforeEach, describe, expect, it } from 'vitest';
import { Accounts, credentialsSchema } from './accounts.ts';
import { CHAT_SCHEMA } from './database.ts';
import { readEnv } from './env.ts';
import { PEOPLE } from './seed.ts';

const ana = PEOPLE[0] as SessionUser;
const signIn = { email: ana.email, password: 'senha-de-teste', remember: false };

const openTestDatabase = () => openDatabase(':memory:', CHAT_SCHEMA);

describe('contas', () => {
  let database: Database;
  let now = new Date('2026-12-16T13:00:00Z');
  let accounts: Accounts;
  beforeEach(async () => {
    database = await openTestDatabase();
    accounts = new Accounts(database, () => now);
    await accounts.add(ana, 'senha-de-teste');
  });

  it('entra, guarda só o hash do token e sai', async () => {
    const { token } = await accounts.signIn(signIn);
    expect(await accounts.userOf(token)).toEqual(ana);
    expect(JSON.stringify(await database.all('SELECT * FROM sessions'))).not.toContain(token);
    await accounts.signOut(token);
    expect(await accounts.userOf(token)).toBeNull();
    expect(await accounts.userOf(undefined)).toBeNull();
  });

  it('expira a sessão, e "manter conectado" dura mais', async () => {
    const short = await accounts.signIn(signIn);
    const long = await accounts.signIn({ ...signIn, remember: true });
    now = new Date(now.getTime() + 24 * 3_600_000);
    expect(await accounts.userOf(short.token)).toBeNull();
    expect((await accounts.userOf(long.token))?.id).toBe('ana');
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

  it('exige o segredo do serviço de chamados, a não ser com ele embutido', () => {
    expect(() => readEnv({})).toThrow(/TICKETS_SERVICE_TOKEN/);
    expect(readEnv({ TICKETS_EMBEDDED: 'true' }).TICKETS_SERVICE_TOKEN).toHaveLength(64);
  });

  it('trata variável vazia como ausente', () => {
    const env = readEnv({ TICKETS_SERVICE_TOKEN: 'x'.repeat(32), DEMO_PASSWORD: 'senha-de-teste', AGENT_BASE_URL: '' });
    expect(env.AGENT_BASE_URL).toBeUndefined();
  });
});

it('limite de uso libera quando a janela passa', async () => {
  let now = 0;
  const limiter = new RateLimiter(await openTestDatabase(), { max: 2, windowMs: 1000, now: () => new Date(now) });
  await limiter.hit('a');
  await limiter.hit('a');
  expect(await limiter.retryAfter('a')).toBe(1);
  expect(await limiter.retryAfter('b')).toBe(0);
  now = 1001;
  expect(await limiter.retryAfter('a')).toBe(0);
});
