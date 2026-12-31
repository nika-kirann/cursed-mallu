import { MSG, RUN_SPEED, encodeInputs } from "@cursed/shared";
import { describe, expect, test } from "vitest";
import { STILL, sleep, until, useServer } from "./helpers";

const { bot } = useServer();

describe("connection loss", () => {
  test("a dropped player is held in place, comes back and carries on", async () => {
    const a = await bot("Unni").play();
    const b = await bot("Ammu").play();
    await until("they see each other", () => !!a.seenBy(b));
    const id = a.link.sessionId;
    const before = a.seenBy(b)!;
    a.link.simulateDrop();
    await until("B sees that A lost connection", () => a.seenBy(b)?.away === true);
    await until("A is back", () => a.link.phase.kind === "playing" && a.seenBy(b)?.away === false);
    expect(a.link.sessionId).toBe(id);
    expect(a.seenBy(b)!.x).toBeCloseTo(before.x, 1);
    a.input = { angle: 1, amount: 1, run: true, jump: false };
    await until("A moves again", () => Math.hypot(a.seenBy(b)!.x - before.x, a.seenBy(b)!.z - before.z) > 2);
    expect(a.link.predictor.lastCorrection).toBeLessThan(0.05);
  });
});

describe("cheating", () => {
  test("sending steps faster than time passes doesn't make a player faster", async () => {
    const watcher = await bot("Watcher").play();
    const a = await bot("Speedy").play();
    await until("visible", () => !!a.seenBy(watcher));
    const p0 = a.seenBy(watcher)!;
    const t0 = performance.now();
    let seq = 1000;
    const step = { angle: Math.atan2(p0.x, p0.z), amount: 1, run: true, jump: false };
    const send = (bytes: Uint8Array): void => a.link.sendRaw(MSG.INPUT, bytes);
    const flood = setInterval(() => {
      send(encodeInputs(seq, Array.from({ length: 10 }, () => step))); // ten times the honest rate
      seq += 10;
    }, 33);
    await sleep(2000);
    clearInterval(flood);
    const seconds = (performance.now() - t0) / 1000;
    await sleep(100);
    const p1 = a.seenBy(watcher)!;
    const speed = Math.hypot(p1.x - p0.x, p1.z - p0.z) / seconds;
    expect(speed).toBeGreaterThan(1);
    expect(speed).toBeLessThan(RUN_SPEED * 1.35); // the small allowance is the one-time catch-up credit
  });

  test("going silent in mid-air doesn't let a player hover", async () => {
    const watcher = await bot("Watcher").play();
    const a = await bot("Floaty").play();
    await until("visible", () => !!a.seenBy(watcher));
    a.link.sendRaw(MSG.INPUT, encodeInputs(500, [{ angle: 0, amount: 0, run: false, jump: true }, STILL, STILL, STILL]));
    await until("airborne", () => a.seenBy(watcher)!.anim === 3);
    await until("landed", () => a.seenBy(watcher)!.anim === 0, 3000);
  });

  test("garbage gets the sender removed without disturbing anyone", async () => {
    const good = await bot("Honest").play();
    const bad = await bot("Garbage").play();
    await until("visible", () => !!bad.seenBy(good));
    for (let i = 0; i < 6; i++) bad.link.sendRaw(MSG.INPUT, crypto.getRandomValues(new Uint8Array(7)));
    await until("removed", () => bad.link.phase.kind === "closed");
    expect(bad.link.phase).toMatchObject({ code: "kicked" });
    await until("gone for others", () => good.link.players?.size === 1);
    expect(good.link.phase.kind).toBe("playing");
  });

  test("made-up messages such as setPosition are not accepted", async () => {
    const good = await bot("Honest").play();
    const bad = await bot("Teleporter").play();
    await until("visible", () => !!bad.seenBy(good));
    const before = bad.seenBy(good)!;
    bad.link.sendRaw("setPosition", new Uint8Array([1, 2, 3]));
    await sleep(300);
    const now = bad.seenBy(good);
    if (now) expect([now.x, now.z]).toEqual([before.x, before.z]);
    expect(good.link.phase.kind).toBe("playing");
  });

  test("message floods are cut off", async () => {
    const good = await bot("Honest").play();
    const bad = await bot("Flooder").play();
    for (let i = 0; i < 400; i++) bad.link.sendRaw(MSG.INPUT, encodeInputs(i + 1, [STILL]));
    await until("cut off", () => bad.link.phase.kind === "closed" && bad.link.phase.code === "kicked");
    expect(good.link.phase.kind).toBe("playing");
  });
});
