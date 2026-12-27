import 'server-only';
import { createHelpCenter, resolveModel } from '@nexo/agent';
import { claimSeed, openDatabase } from '@nexo/database';
import { createLogger, type Logger } from '@nexo/telemetry';
import { startTickets } from '@nexo/tickets';
import { Accounts } from './accounts.ts';
import { ConversationStore } from './conversations.ts';
import { CHAT_SCHEMA } from './database.ts';
import { readEnv, type Env } from './env.ts';
import { createMetrics } from './metrics.ts';
import { seedConversations, seedPeople } from './seed.ts';
import { ServiceDesk } from './service-desk.ts';
import { createTicketsClient } from './tickets-client.ts';

/** O mesmo serviço, com o mesmo contrato HTTP, instável do mesmo jeito. Só muda onde ele roda. */
const startEmbeddedTickets = (env: Env, logger: Logger) =>
  startTickets({
    location: env.DATABASE_URL ?? ':memory:',
    serviceToken: env.TICKETS_SERVICE_TOKEN,
    host: '127.0.0.1',
    port: 0,
    instability: { outageRate: 0.03, outageMs: 2500 },
    resetHours: env.DEMO_RESET_HOURS,
    logger,
  });

async function start() {
  const env = readEnv(process.env);
  const logger = createLogger({ service: 'web', level: env.LOG_LEVEL });
  const database = await openDatabase(env.DATABASE_URL ?? env.WEB_DB, CHAT_SCHEMA);
  const accounts = new Accounts(database);
  const store = new ConversationStore(database);
  const metrics = createMetrics();
  const now = new Date();
  const isFirst = await claimSeed(database, 'chat', now, env.DEMO_RESET_HOURS);
  // Na máquina, trocar a senha no .env vale na partida seguinte. Publicado, repetir isto atrasaria cada partida.
  if (isFirst || !env.DATABASE_URL) await seedPeople(accounts, env.DEMO_PASSWORD);
  if (isFirst) await seedConversations(store, now);
  const embedded = env.TICKETS_EMBEDDED ? await startEmbeddedTickets(env, logger) : null;

  const desk = new ServiceDesk({
    database,
    store,
    metrics,
    logger,
    helpCenter: createHelpCenter(),
    model: resolveModel({ name: env.AGENT_MODEL, url: env.AGENT_BASE_URL, apiKey: env.AGENT_API_KEY }),
    dailyTurns: env.AGENT_DAILY_TURNS,
    tickets: createTicketsClient({
      baseUrl: embedded?.url ?? env.TICKETS_URL,
      token: env.TICKETS_SERVICE_TOKEN,
      onRetry: metrics.ticketsRetry,
    }),
  });
  logger.info('started', { model: env.AGENT_MODEL });
  return { env, logger, database, accounts, metrics, desk };
}

export type Runtime = Awaited<ReturnType<typeof start>>;
const shared = globalThis as typeof globalThis & { nexoRuntime?: Promise<Runtime> };

/** Uma instância por processo. Fica no `globalThis` porque o Next recarrega módulos em desenvolvimento. */
export const runtime = (): Promise<Runtime> => (shared.nexoRuntime ??= start());
