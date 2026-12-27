export type Instability = {
  /** Chance de cada requisição iniciar uma queda, de 0 a 1. */
  outageRate: number;
  outageMs: number;
  random?: () => number;
  now?: () => number;
};

/** O sistema legado cai por alguns segundos de vez em quando. Durante a queda, tudo responde 503. */
export function createInstability({
  outageRate,
  outageMs,
  random = Math.random,
  now = Date.now,
}: Instability): () => boolean {
  let downUntil = 0;
  return () => {
    if (now() < downUntil) return true;
    if (random() >= outageRate) return false;
    downUntil = now() + outageMs;
    return true;
  };
}
