import type { StepInput } from "@cursed/shared";
import { type RunningServer, startServer } from "../src/app";
import type { Config } from "../src/config";
import { WorldConnection } from "../../web/src/game/net/WorldConnection";

export const testConfig = (over: Partial<Config> = {}): Config => ({
  port: 0,
  production: false,
  secret: "a-secret-that-only-exists-in-tests-0123456789",
  maxPlayers: 30,
  maxWaiting: 50,
  maxPerIp: 200,
  reconnectSeconds: 5,
  allowedOrigins: [],
  trustProxy: 0,
  youtubeChannelId: null,
  youtubeChannelUrl: null,
  webDir: null,
  ...over,
});

export const start = (over?: Partial<Config>): Promise<RunningServer> => startServer(testConfig(over));

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function until(what: string, check: () => boolean, ms = 6000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`Timed out waiting until ${what}`);
    await sleep(15);
  }
}

export const STILL: StepInput = { angle: 0, amount: 0, run: false, jump: false };

/** A player without a screen, using the same networking code as the real game. */
export class Bot {
  readonly link: WorldConnection;
  readonly url: string;
  input: StepInput = STILL;
  token: string | null;
  #timer: NodeJS.Timeout | undefined;
  #last = performance.now();

  constructor(port: number, name: string, token: string | null = null) {
    this.token = token;
    this.url = `http://127.0.0.1:${port}`;
    this.link = new WorldConnection({
      serverUrl: this.url,
      name,
      look: 1,
      loadToken: () => this.token,
      saveToken: (t) => (this.token = t),
    });
  }

  async enter(): Promise<this> {
    void this.link.enter();
    this.#last = performance.now();
    this.#timer ??= setInterval(() => {
      const now = performance.now();
      if (this.link.phase.kind === "playing") this.link.predictor.advance((now - this.#last) / 1000, this.input);
      this.#last = now;
    }, 16);
    return this;
  }

  async play(): Promise<this> {
    await this.enter();
    await until("the bot is playing", () => this.link.phase.kind === "playing");
    return this;
  }

  /** This bot as another player sees it. */
  seenBy(other: Bot): { x: number; z: number; name: string; away: boolean; anim: number } | undefined {
    const p = this.link.sessionId ? other.link.players?.get(this.link.sessionId) : undefined;
    return p && { x: p.x / 100, z: p.z / 100, name: p.name, away: p.away, anim: p.anim };
  }

  async stop(): Promise<void> {
    clearInterval(this.#timer);
    await this.link.leave();
  }
}
