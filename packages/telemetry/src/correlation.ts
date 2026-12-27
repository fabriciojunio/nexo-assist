import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

export const CORRELATION_HEADER = 'x-correlation-id';
const VALID_ID = /^[\w-]{8,64}$/;

/** Reaproveita o id recebido só quando tem formato seguro: ele vai para o log. */
export const correlationId = (received: string | null | undefined): string =>
  received && VALID_ID.test(received) ? received : randomUUID();

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Compara segredos em tempo constante, inclusive quando os tamanhos são diferentes. */
export const secretsMatch = (received: string, expected: string): boolean =>
  timingSafeEqual(digest(received), digest(expected));
