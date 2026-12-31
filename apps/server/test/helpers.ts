import { afterAll, afterEach, beforeAll } from "vitest";
import type { RunningServer } from "../src/app";
import type { Config } from "../src/config";
import { Bot, start, until } from "./bot";

export * from "./bot";

/** Runs a server for a test file and cleans up its bots after every test. */
export function useServer(over?: Partial<Config>): { server: () => RunningServer; bots: Bot[]; bot: (name: string, token?: string | null) => Bot } {
  let server: RunningServer;
  const bots: Bot[] = [];
  beforeAll(async () => {
    server = await start(over);
  });
  afterEach(async () => {
    await Promise.all(bots.splice(0).map((b) => b.stop()));
    await until("the village is empty", () => server.door.runningWorld!.online === 0);
  });
  afterAll(() => server.stop());
  return {
    server: () => server,
    bots,
    bot: (name, token) => {
      const b = new Bot(server.port, name, token);
      bots.push(b);
      return b;
    },
  };
}