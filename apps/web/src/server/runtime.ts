import 'server-only';
import { createHelpCenter, resolveModel } from '@nexo/agent';
import { claimSeed, openDatabase, reservePurpose } from '@nexo/database';
import { createLogger, type Logger } from '@nexo/telemetry';
import { startTickets } from '@nexo/tickets';
import { Accounts } from './accounts.ts';
import { readCompany } from './company.ts';
import { ConversationStore } from './conversations.ts';
import { CHAT_SCHEMA } from './database.ts';
import { readEnv, type Env } from './env.ts';
import { createMetrics } from './metrics.ts';
import { seedConversations, seedPeople } from './seed.ts';
import { ServiceDesk } from './service-desk.ts';
import { createTicketsClient } from './tickets-client.ts';

/** O mesmo serviço, com o mesmo contrato HTTP, instável do mesmo jeito. Só muda onde ele roda. */
const startEmbeddedTickets = (env: Env, isDemo: boolean, logger: Logger) =>
  startTickets({
    // Em memória, os chamados sumiriam na próxima partida: serve só para a demonstração.
    location: env.DATABASE_URL ?? (isDemo ? ':memory:' : `${env.WEB_DB}.chamados`),
    serviceToken: env.TICKETS_SERVICE_TOKEN,
    isDemo,
    host: '127.0.0.1',
    port: 0,
    instability: { outageRate: isDemo ? 0.03 : 0, outageMs: 2500 },
    logger,
  });

async function start() {
  const startedAt = performance.now();
  const env = readEnv(process.env);
  const company = readCompany(env.COMPANY_FILE);
  const logger = createLogger({ service: 'web', level: env.LOG_LEVEL });
  const [database, embedded] = await Promise.all([
    openDatabase(env.DATABASE_URL ?? env.WEB_DB, CHAT_SCHEMA),
    env.TICKETS_EMBEDDED ? startEmbeddedTickets(env, company.isDemo, logger) : null,
  ]);
  const accounts = new Accounts(database);
  const store = new ConversationStore(database);
  const metrics = createMetrics();
  const now = new Date();
  await reservePurpose(database, company.isDemo, now);
  const isFirst = company.isDemo && (await claimSeed(database, 'chat', now));
  // Na máquina, trocar a senha no .env vale na partida seguinte. Publicado, repetir isto atrasaria cada partida.
  if (company.isDemo && (isFirst || !env.DATABASE_URL)) await seedPeople(accounts, env.DEMO_PASSWORD);
  if (isFirst) await seedConversations(store, now);

  const desk = new ServiceDesk({
    company: company.name,
    database,
    store,
    metrics,
    logger,
    helpCenter: createHelpCenter(company.articles),
    model: resolveModel({ name: env.AGENT_MODEL, url: env.AGENT_BASE_URL, apiKey: env.AGENT_API_KEY }),
    dailyTurns: env.AGENT_DAILY_TURNS,
    tickets: createTicketsClient({
      baseUrl: embedded?.url ?? env.TICKETS_URL,
      token: env.TICKETS_SERVICE_TOKEN,
      onRetry: metrics.ticketsRetry,
    }),
  });
  /** Quem chega depois de um tempo parado encontra a demonstração como no README, e ninguém a perde no meio do uso. */
  const restartDemoIfIdle = async (): Promise<void> => {
    const idleMs = env.DEMO_RESET_MINUTES * 60_000;
    if (!embedded || idleMs === 0) return;
    const at = new Date();
    if (at.getTime() - (await store.lastActivity()).getTime() < idleMs) return;
    if (!(await claimSeed(database, 'chat', at, idleMs))) return;
    await seedConversations(store, at);
    await embedded.reset();
    logger.info('demo_restarted');
  };

  logger.info('started', {
    demo: company.isDemo,
    model: env.AGENT_MODEL,
    ms: Math.round(performance.now() - startedAt),
  });
  return { env, company, logger, database, accounts, metrics, desk, restartDemoIfIdle };
}

export type Runtime = Awaited<ReturnType<typeof start>>;
const shared = globalThis as typeof globalThis & { nexoRuntime?: Promise<Runtime> };

/** Uma instância por processo. Fica no `globalThis` porque o Next recarrega módulos em desenvolvimento. */
export const runtime = (): Promise<Runtime> => (shared.nexoRuntime ??= start());
