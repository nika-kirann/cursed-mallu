import { matchMaker } from "@colyseus/core";
import { describe, expect, test } from "vitest";
import { STILL, sleep, until, useServer } from "./helpers";

const { server, bots, bot } = useServer();

describe("one shared world", () => {
  test("two players meet in the same village and see each other move, in both directions", async () => {
    const a = await bot("Unni").play();
    const b = await bot("Ammu").play();
    await until("both see each other", () => !!a.seenBy(b) && !!b.seenBy(a));
    expect(a.seenBy(b)!.name).toBe("Unni");
    expect(b.seenBy(a)!.name).toBe("Ammu");

    const a0 = a.seenBy(b)!;
    const b0 = b.seenBy(a)!;
    a.input = { angle: 0.4, amount: 1, run: true, jump: false };
    b.input = { angle: 3.5, amount: 1, run: false, jump: false };
    await until("A is seen running and B walking", () => a.seenBy(b)!.anim === 2 && b.seenBy(a)!.anim === 1);
    await sleep(900);
    a.input = b.input = STILL;
    await sleep(500);
    const moved = (p: { x: number; z: number }, q: { x: number; z: number }): number => Math.hypot(p.x - q.x, p.z - q.z);
    expect(moved(a.seenBy(b)!, a0)).toBeGreaterThan(2);
    expect(moved(b.seenBy(a)!, b0)).toBeGreaterThan(1);

    // What A predicted for itself, what the server decided and what B sees are the same place.
    expect(moved(a.seenBy(b)!, a.link.predictor.body!)).toBeLessThan(0.02);
    expect(a.link.predictor.lastCorrection).toBeLessThan(0.01);
  });

  test("everyone lands in one world, however many arrive at once", async () => {
    await Promise.all(Array.from({ length: 12 }, (_, i) => bot(`Player ${i}`).play()));
    await until("all twelve see all twelve", () => bots.every((b) => b.link.players?.size === 12));
    expect((await matchMaker.query({})).length).toBe(1);
    const status = (await (await fetch(`${bots[0]!.url}/api/status`)).json()) as { online: number };
    expect(status.online).toBe(12);
  });

  test("a leaving player disappears for the others", async () => {
    const a = await bot("Unni").play();
    const b = await bot("Ammu").play();
    await until("they see each other", () => a.link.players?.size === 2);
    await b.stop();
    await until("B is gone", () => a.link.players?.size === 1);
  });

  test("browsers cannot create, list or choose worlds", async () => {
    const url = `http://127.0.0.1:${server().port}`;
    const roomId = server().door.runningWorld!.roomId;
    for (const path of ["create/village", "joinOrCreate/village", "join/village", `joinById/${roomId}`, `reconnect/${roomId}`]) {
      const res = await fetch(`${url}/matchmake/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      expect(res.ok, path).toBe(false);
    }
    const ws = new WebSocket(`ws://127.0.0.1:${server().port}/${matchMaker.processId}/${roomId}?sessionId=guessed`);
    const opened = await new Promise<string>((resolve) => {
      ws.binaryType = "arraybuffer";
      ws.onclose = () => resolve("closed");
      setTimeout(() => resolve(ws.readyState === WebSocket.OPEN ? "open" : "closed"), 1500);
    });
    expect(opened).toBe("closed");
    expect((await matchMaker.query({})).length).toBe(1);
  });
});

describe("identity", () => {
  test("a guest keeps their identity, and a forged one is ignored", async () => {
    const a = await bot("Unni").play();
    const token = a.token!;
    await a.stop();
    const again = await bot("Unni", token).play();
    expect(again.token).toBe(token);
    const forged = `${token.slice(0, -4)}AAAA`;
    const cheat = await bot("Ammu", forged).play();
    expect(cheat.token).not.toBe(forged);
    expect(again.link.phase.kind).toBe("playing");
  });

  test("entering again from a second tab moves the player instead of duplicating them", async () => {
    const watcher = await bot("Watcher").play();
    const a = await bot("Unni").play();
    a.input = { angle: 0.4, amount: 1, run: true, jump: false };
    await sleep(700);
    a.input = STILL;
    await sleep(300);
    const where = { ...a.link.predictor.body! };
    const second = await bot("Unni", a.token).play();
    await until("the first tab is told", () => a.link.phase.kind === "closed");
    expect(a.link.phase).toMatchObject({ code: "replaced" });
    expect(second.link.predictor.body!.x).toBeCloseTo(where.x, 1);
    await until("only two players remain", () => watcher.link.players?.size === 2);
  });

  test("two people with the same name can be told apart", async () => {
    const a = await bot("Unni").play();
    const b = await bot("unni").play();
    await until("they see each other", () => !!b.seenBy(a));
    expect([a.seenBy(b)!.name, b.seenBy(a)!.name]).toEqual(["Unni", "unni#2"]);
  });
});
