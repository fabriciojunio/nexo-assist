import { createLogger } from '@nexo/telemetry';
import { z } from 'zod';
import { startTickets } from './start.ts';

const env = z
  .object({
    TICKETS_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    TICKETS_HOST: z.string().default('127.0.0.1'),
    TICKETS_DB: z.string().default('./data/tickets.db'),
    TICKETS_SERVICE_TOKEN: z.string().min(32),
    /** O conteúdo é lido pelo chat. Aqui só importa se a instalação é de uma empresa. */
    COMPANY_FILE: z.string().default(''),
    TICKETS_OUTAGE_RATE: z.coerce.number().min(0).max(1).default(0.03),
    TICKETS_OUTAGE_MS: z.coerce.number().int().min(0).default(2500),
    LOG_LEVEL: z.string().optional(),
  })
  .parse(process.env);

const logger = createLogger({ service: 'tickets', level: env.LOG_LEVEL });
const isDemo = env.COMPANY_FILE === '';
const server = await startTickets({
  location: env.TICKETS_DB,
  serviceToken: env.TICKETS_SERVICE_TOKEN,
  isDemo,
  host: env.TICKETS_HOST,
  port: env.TICKETS_PORT,
  instability: { outageRate: isDemo ? env.TICKETS_OUTAGE_RATE : 0, outageMs: env.TICKETS_OUTAGE_MS },
  logger,
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void server.stop());
