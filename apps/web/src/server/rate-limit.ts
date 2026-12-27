type Options = { max: number; windowMs: number; now?: () => number };

const MAX_KEYS = 10_000;

/** Janela deslizante em memória. Com mais de uma instância, trocar por Redis (ver ADR 0004). */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly max: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor({ max, windowMs, now = Date.now }: Options) {
    this.max = max;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Segundos até liberar de novo, ou 0 quando ainda pode. Não conta como uso. */
  retryAfter(key: string): number {
    const recent = this.recent(key);
    const oldest = recent[recent.length - this.max];
    return oldest === undefined ? 0 : Math.ceil((oldest + this.windowMs - this.now()) / 1000);
  }

  hit(key: string): void {
    if (this.hits.size >= MAX_KEYS) this.prune();
    this.hits.set(key, [...this.recent(key), this.now()]);
  }

  clear(key: string): void {
    this.hits.delete(key);
  }

  private recent(key: string): number[] {
    const since = this.now() - this.windowMs;
    return (this.hits.get(key) ?? []).filter((at) => at > since);
  }

  private prune(): void {
    for (const key of this.hits.keys()) if (this.recent(key).length === 0) this.hits.delete(key);
  }
}
