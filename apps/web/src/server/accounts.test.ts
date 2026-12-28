import { openDatabase, RateLimiter, type Database } from '@nexo/database';
import type { SessionUser } from '../shared/types.ts';
import { beforeEach, describe, expect, it } from 'vitest';
import { Accounts, credentialsSchema, newAccountSchema, newPasswordSchema } from './accounts.ts';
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

  it('troca a senha, exige a atual e tira os outros aparelhos', async () => {
    const here = await accounts.signIn(signIn);
    const elsewhere = await accounts.signIn(signIn);
    const next = 'uma-senha-nova-e-longa';
    await expect(accounts.changePassword(ana, here.token, { current: 'errada', next })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      accounts.changePassword(ana, here.token, { current: signIn.password, next: signIn.password }),
    ).rejects.toMatchObject({ status: 400 });
    await accounts.changePassword(ana, here.token, { current: signIn.password, next });
    expect(await accounts.userOf(here.token)).toEqual(ana);
    expect(await accounts.userOf(elsewhere.token)).toBeNull();
    await expect(accounts.signIn(signIn)).rejects.toMatchObject({ status: 401 });
    await expect(accounts.signIn({ ...signIn, password: next })).resolves.toBeDefined();
    expect(newPasswordSchema.safeParse({ current: 'x', next: 'curta' }).success).toBe(false);
  }, 20_000);

  it('barra quem tenta adivinhar a senha atual pela troca', async () => {
    const { token } = await accounts.signIn(signIn);
    const guess = { current: 'errada', next: 'uma-senha-nova-e-longa' };
    for (let index = 0; index < 5; index++) await accounts.changePassword(ana, token, guess).catch(() => undefined);
    await expect(accounts.changePassword(ana, token, guess)).rejects.toMatchObject({ status: 429 });
  }, 20_000);

  it('cria, renova e bloqueia conta de empresa', async () => {
    const email = 'maria.lopes@empresa.example';
    const account = newAccountSchema.parse({
      email: ` ${email.toUpperCase()}`,
      name: 'Maria Lopes',
      department: 'Fiscal',
      operatingSystem: 'Windows 11',
      role: 'analyst',
    });
    const first = await accounts.create(account);
    expect(first).toHaveLength(16);
    await expect(accounts.create(account)).rejects.toThrow('Já existe');
    const { token } = await accounts.signIn({ email, password: first, remember: false });

    const second = await accounts.resetPassword(email);
    expect(await accounts.userOf(token)).toBeNull();
    await expect(accounts.signIn({ email, password: first, remember: false })).rejects.toMatchObject({ status: 401 });
    await accounts.signIn({ email, password: second, remember: false });

    await accounts.block(email);
    await expect(accounts.signIn({ email, password: second, remember: false })).rejects.toMatchObject({ status: 401 });
    expect(await accounts.list()).toMatchObject([
      { id: 'ana', blocked: false },
      { email, role: 'analyst', blocked: true },
    ]);
    await expect(accounts.block('ninguem@empresa.example')).rejects.toThrow('Não há conta');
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

  it('não deixa conta de senha pública nem limpeza automática numa empresa', () => {
    const base = { TICKETS_SERVICE_TOKEN: 'x'.repeat(32), COMPANY_FILE: 'empresa.json' };
    expect(readEnv(base).COMPANY_FILE).toBe('empresa.json');
    expect(() => readEnv({ ...base, DEMO_ACCESS: 'true' })).toThrow(/DEMO_ACCESS/);
    expect(() => readEnv({ ...base, DEMO_RESET_MINUTES: '10' })).toThrow(/DEMO_RESET_MINUTES/);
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
