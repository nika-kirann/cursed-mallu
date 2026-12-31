import type { Config } from "../config";

/** May a page from this origin talk to the server? Requests without an Origin aren't from a web page. */
export function originAllowed(origin: string | null | undefined, host: string | null | undefined, config: Config): boolean {
  if (!origin) return true;
  if (!config.production) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Allows short bursts, then a steady rate, per key (usually an IP address). */
export class RateLimiter {
  readonly #burst: number;
  readonly #perSecond: number;
  readonly #buckets = new Map<string, { tokens: number; at: number }>();

  constructor(burst: number, perSecond: number) {
    this.#burst = burst;
    this.#perSecond = perSecond;
  }

  allow(key: string, now = Date.now()): boolean {
    if (this.#buckets.size > 5000) {
      const full = (this.#burst / this.#perSecond) * 1000;
      for (const [k, b] of this.#buckets) if (now - b.at > full) this.#buckets.delete(k);
    }
    const b = this.#buckets.get(key) ?? { tokens: this.#burst, at: now };
    b.tokens = Math.min(this.#burst, b.tokens + ((now - b.at) / 1000) * this.#perSecond);
    b.at = now;
    this.#buckets.set(key, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
}
