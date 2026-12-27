import 'server-only';
import { createHelpCenter, resolveModel } from '@nexo/agent';
import { createLogger } from '@nexo/telemetry';
import { Accounts } from './accounts.ts';
import { ConversationStore } from './conversations.ts';
import { openDatabase } from './database.ts';
import { readEnv } from './env.ts';
import { createMetrics } from './metrics.ts';
import { seedConversations, seedPeople } from './seed.ts';
import { ServiceDesk } from './service-desk.ts';
import { createTicketsClient } from './tickets-client.ts';

async function start() {
  const env = readEnv(process.env);
  const logger = createLogger({ service: 'web', level: env.LOG_LEVEL });
  const database = openDatabase(env.WEB_DB);
  const accounts = new Accounts(database);
  const store = new ConversationStore(database);
  const metrics = createMetrics();
  await seedPeople(accounts, env.DEMO_PASSWORD);
  seedConversations(store, new Date());

  const desk = new ServiceDesk({
    store,
    metrics,
    logger,
    helpCenter: createHelpCenter(),
    model: resolveModel({ name: env.AGENT_MODEL, url: env.AGENT_BASE_URL, apiKey: env.AGENT_API_KEY }),
    dailyTurns: env.AGENT_DAILY_TURNS,
    tickets: createTicketsClient({
      baseUrl: env.TICKETS_URL,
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
