import type { AddressInfo } from 'node:net';
import { claimSeed, openDatabase, reservePurpose } from '@nexo/database';
import type { Logger } from '@nexo/telemetry';
import { createInstability, type Instability } from './instability.ts';
import { TicketRepository, TICKETS_SCHEMA } from './repository.ts';
import { seedTickets } from './seed.ts';
import { createTicketServer } from './server.ts';

type Options = {
  location: string;
  serviceToken: string;
  /** Falso para uma empresa: começa sem chamados e nada é apagado. */
  isDemo: boolean;
  host: string;
  /** Zero escolhe uma porta livre. */
  port: number;
  instability: Instability;
  logger: Logger;
};

/** Sobe o serviço de chamados. Roda no próprio processo ou dentro do chat, sempre atrás de HTTP. */
export async function startTickets({ location, serviceToken, isDemo, host, port, instability, logger }: Options) {
  const database = await openDatabase(location, TICKETS_SCHEMA);
  const repository = new TicketRepository(database);
  const reset = () => repository.reset(seedTickets(new Date()));
  await reservePurpose(database, isDemo, new Date());
  if (isDemo && (await claimSeed(database, 'tickets', new Date()))) await reset();

  const server = createTicketServer({ repository, serviceToken, isDown: createInstability(instability), logger });
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  const { port: actualPort } = server.address() as AddressInfo;
  logger.info('listening', { port: actualPort });

  return {
    url: `http://${host}:${actualPort}`,
    /** Volta aos chamados de demonstração. */
    reset,
    async stop(): Promise<void> {
      await new Promise((resolve) => server.close(resolve));
      await database.close();
    },
  };
}
