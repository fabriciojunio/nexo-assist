import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createLogger } from '@nexo/telemetry';
import { z } from 'zod';
import { createInstability } from './instability.ts';
import { TicketRepository } from './repository.ts';
import { seedTickets } from './seed.ts';
import { createTicketServer } from './server.ts';

const env = z
  .object({
    TICKETS_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    TICKETS_HOST: z.string().default('127.0.0.1'),
    TICKETS_DB: z.string().default('./data/tickets.db'),
    TICKETS_SERVICE_TOKEN: z.string().min(32),
    TICKETS_OUTAGE_RATE: z.coerce.number().min(0).max(1).default(0.03),
    TICKETS_OUTAGE_MS: z.coerce.number().int().min(0).default(2500),
    LOG_LEVEL: z.string().optional(),
  })
  .parse(process.env);

const logger = createLogger({ service: 'tickets', level: env.LOG_LEVEL });
mkdirSync(dirname(env.TICKETS_DB), { recursive: true });
const repository = new TicketRepository(env.TICKETS_DB);
if (repository.isEmpty()) for (const ticket of seedTickets(new Date())) repository.save(ticket);

const server = createTicketServer({
  repository,
  serviceToken: env.TICKETS_SERVICE_TOKEN,
  isDown: createInstability({ outageRate: env.TICKETS_OUTAGE_RATE, outageMs: env.TICKETS_OUTAGE_MS }),
  logger,
});
server.listen(env.TICKETS_PORT, env.TICKETS_HOST, () => {
  logger.info('listening', { port: env.TICKETS_PORT });
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      repository.close();
      process.exit(0);
    });
  });
}
