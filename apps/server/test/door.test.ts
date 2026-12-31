import { matchMaker } from "@colyseus/core";
import { PROTOCOL_VERSION } from "@cursed/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { RunningServer } from "../src/app";
import { RateLimiter, originAllowed } from "../src/networking/guards";
import { Identities } from "../src/players/identity";
import { parseFeed } from "../src/youtube";
import { Bot, start, testConfig, until } from "./helpers";

let server: RunningServer;
let url = "";
beforeAll(async () => {
  server = await start({ maxPlayers: 2, maxWaiting: 2 });
  url = `http://127.0.0.1:${server.port}`;
});
afterAll(() => server.stop());

const enter = async (body: unknown): Promise<Record<string, unknown>> =>
  (await (await fetch(`${url}/api/enter`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json()) as Record<string, unknown>;

describe("a full village", () => {
  test("extra players wait in one fair line, and nobody gets a second world", async () => {
    const [a, b] = [await new Bot(server.port, "First").play(), await new Bot(server.port, "Second").play()];
    const c = await new Bot(server.port, "Third").enter();
    await until("the third is waiting", () => c.link.phase.kind === "waiting");
    const d = await new Bot(server.port, "Fourth").enter();
    await until("the fourth is behind", () => d.link.phase.kind === "waiting" && d.link.phase.position === 2);
    expect(c.link.phase).toMatchObject({ position: 1, capacity: 2 });

    expect(await enter({ version: PROTOCOL_VERSION, name: "Fifth", look: 0 })).toMatchObject({ status: "refused", code: "busy" });
    expect((await matchMaker.query({})).length).toBe(1);
    expect(await (await fetch(`${url}/api/status`)).json()).toMatchObject({ online: 2, waiting: 2, capacity: 2 });

    await a.stop();
    await until("the third gets the free seat", () => c.link.phase.kind === "playing", 5000);
    expect(d.link.phase.kind).toBe("waiting");
    await until("the fourth moves up", () => d.link.phase.kind === "waiting" && d.link.phase.position === 1, 5000);
    await Promise.all([b.stop(), c.stop(), d.stop()]);
    await until("empty", () => server.door.runningWorld!.online === 0);
  });
});

describe("the front door", () => {
  test("refuses old versions, bad names and nonsense with a reason", async () => {
    expect(await enter({ version: 0, name: "Unni", look: 0 })).toMatchObject({ code: "outdated" });
    expect(await enter({ version: PROTOCOL_VERSION, name: "<script>", look: 0 })).toMatchObject({ code: "name" });
    expect(await enter([])).toMatchObject({ status: "refused" });
    const broken = await fetch(`${url}/api/enter`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{nope" });
    expect(broken.status).toBe(400);
    const huge = await fetch(`${url}/api/enter`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "x".repeat(5000) }) });
    expect(huge.status).toBe(413);
  });

  test("health, leaderboard and videos answer honestly", async () => {
    expect((await fetch(`${url}/healthz`)).status).toBe(200);
    expect(await (await fetch(`${url}/api/leaderboard?category=missions`)).json()).toEqual({ recording: false, category: "missions", entries: [] });
    expect(await (await fetch(`${url}/api/videos`)).json()).toEqual({ configured: false, channelUrl: null, videos: [] });
    expect((await fetch(`${url}/api/unknown`)).status).toBe(404);
  });
});

describe("building blocks", () => {
  test("only listed websites may connect in production", () => {
    const config = testConfig({ production: true, allowedOrigins: ["https://cursedmallu.example"] });
    expect(originAllowed("https://cursedmallu.example", "game.example", config)).toBe(true);
    expect(originAllowed("https://game.example", "game.example", config)).toBe(true);
    expect(originAllowed("https://evil.example", "game.example", config)).toBe(false);
    expect(originAllowed("null", "game.example", config)).toBe(false);
    expect(originAllowed(null, "game.example", config)).toBe(true);
  });

  test("rate limiter allows a burst, then a steady pace", () => {
    const limit = new RateLimiter(3, 1);
    expect([1, 2, 3, 4].map(() => limit.allow("ip", 1000))).toEqual([true, true, true, false]);
    expect(limit.allow("other", 1000)).toBe(true);
    expect(limit.allow("ip", 2100)).toBe(true);
  });

  test("identities can't be moved between servers with different secrets", () => {
    const one = new Identities("secret-one");
    const { playerId, token } = one.issue();
    expect(one.verify(token)).toBe(playerId);
    expect(new Identities("secret-two").verify(token)).toBeNull();
    for (const bad of [null, "", "p_x.y", `${token}x`, { token }]) expect(one.verify(bad)).toBeNull();
  });

  test("reads the YouTube feed format", () => {
    const xml = `<feed><title>Channel</title><entry><yt:videoId>abcdefghijk</yt:videoId><title>Yakshi &amp; the well &#3375;</title><published>2026-01-02T03:04:05+00:00</published></entry><entry><title>broken</title></entry></feed>`;
    expect(parseFeed(xml)).toEqual([
      { id: "abcdefghijk", title: "Yakshi & the well ය".replace("ය", String.fromCodePoint(3375)), published: "2026-01-02T03:04:05+00:00", thumbnail: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg" },
    ]);
  });
});
