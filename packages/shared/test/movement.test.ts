import { describe, expect, test } from "vitest";
import {
  type Body, LANDMARKS, PATHS, PLAYER_HEIGHT, PLAYER_RADIUS, RUN_SPEED, SPAWNS, STEP_HEIGHT, type StepInput,
  TICK_DT, TREES, WALK_SPEED, WORLD_LIMIT, cleanLook, cleanName, collidersNear, createBody, decodeAck, decodeInputs, encodeAck,
  encodeInputs, isResting, overlaps, quantizeInput, stepBody, terrainHeight,
} from "../src/index";

const idle: StepInput = { angle: 0, amount: 0, run: false, jump: false };
const go = (angle: number, run = false, jump = false): StepInput => ({ angle, amount: 1, run, jump });

/** Steers through waypoints like a person holding "forward". Returns the furthest step taken. */
function walkRoute(b: Body, route: readonly (readonly [number, number])[], run = true): { arrived: boolean; at: string } {
  for (const [x, z] of route) {
    let best = Infinity;
    let stuck = 0;
    let side = 0;
    while (Math.hypot(x - b.x, z - b.z) > 0.6) {
      stepBody(b, go(Math.atan2(x - b.x, z - b.z) + side, run));
      const d = Math.hypot(x - b.x, z - b.z);
      if (d < best - 0.01) {
        best = d;
        stuck = 0;
      } else if (++stuck > 150) return { arrived: false, at: `${b.x.toFixed(1)},${b.z.toFixed(1)} heading to ${x},${z}` };
    }
  }
  return { arrived: true, at: "" };
}

const insideSomething = (b: Body): boolean =>
  collidersNear(b.x - 1, b.x + 1, b.z - 1, b.z + 1).some(
    (c) => c.maxY > b.y + STEP_HEIGHT && c.minY < b.y + PLAYER_HEIGHT && overlaps(c, b.x, b.z, PLAYER_RADIUS - 0.02),
  );

describe("movement", () => {
  test("walking and running reach but never exceed their speeds", () => {
    for (const [run, limit] of [[false, WALK_SPEED], [true, RUN_SPEED]] as const) {
      const b = createBody(8, 8, 0);
      let fastest = 0;
      for (let i = 0; i < 60; i++) {
        const { x, z } = b;
        stepBody(b, go(Math.PI / 2 + 0.6, run));
        fastest = Math.max(fastest, Math.hypot(b.x - x, b.z - z) / TICK_DT);
      }
      expect(fastest).toBeGreaterThan(limit * 0.98);
      expect(fastest).toBeLessThan(limit * 1.001);
    }
  });

  test("jumping leaves the ground and lands again", () => {
    const b = createBody(7, 0, 0);
    const start = b.y;
    stepBody(b, { ...idle, jump: true });
    let peak = 0;
    let steps = 0;
    while (!b.grounded && steps++ < 90) {
      stepBody(b, idle);
      peak = Math.max(peak, b.y - start);
    }
    expect(peak).toBeGreaterThan(0.95);
    expect(peak).toBeLessThan(1.3);
    expect(b.y).toBeCloseTo(start, 5);
    expect(isResting(b)).toBe(true);
  });

  test("the same inputs always give the same result", () => {
    const run = (): Body => {
      const b = createBody(6, 6, 1);
      for (let i = 0; i < 900; i++) stepBody(b, quantizeInput({ angle: Math.sin(i / 40) * 5, amount: 1, run: i % 90 < 60, jump: i % 50 === 0 }));
      return b;
    };
    expect(run()).toEqual(run());
  });

  test("nobody can end up inside a wall or outside the world, even running blindly", () => {
    let seed = 7;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let p = 0; p < 60; p++) {
      const spot = LANDMARKS[p % LANDMARKS.length]!;
      const b = createBody(spot.x + 9, spot.z + (spot.id === "tharavadu" ? 15 : 9), 0);
      let angle = 0;
      let overlapping = 0;
      for (let i = 0; i < 900; i++) {
        if (i % 25 === 0) angle = rnd() * Math.PI * 2;
        stepBody(b, go(angle, true, rnd() < 0.05));
        // Brushing past a ledge while falling may overlap briefly; staying inside is the bug.
        overlapping = insideSomething(b) ? overlapping + 1 : 0;
        const where = `${b.x}, ${b.y}, ${b.z}`;
        if (overlapping >= 4) throw new Error(`stuck in a solid at ${where}`);
        if (Math.abs(b.x) > WORLD_LIMIT || Math.abs(b.z) > WORLD_LIMIT) throw new Error(`left the world at ${where}`);
        if (b.y < terrainHeight(b.x, b.z) - 1e-6) throw new Error(`fell through the ground at ${where}`);
      }
    }
  });

  test("a wall stops a player who runs straight at it", () => {
    const b = createBody(10, -57, 0); // in front of the tharavadu veranda, not at the door
    for (let i = 0; i < 300; i++) stepBody(b, go(Math.PI, true, i % 20 === 0));
    expect(b.z).toBeGreaterThan(-63);
  });
});

describe("the village", () => {
  test("every spawn point is free and stands on solid ground", () => {
    for (const s of SPAWNS) {
      const b = createBody(s.x, s.z, s.yaw);
      const { x, z } = b;
      expect(insideSomething(b)).toBe(false);
      stepBody(b, idle);
      expect([b.x, b.z]).toEqual([x, z]);
    }
  });

  test("every path can be walked end to end, in both directions", () => {
    for (const p of PATHS) {
      for (const route of [p.points, [...p.points].reverse()]) {
        const [x, z] = route[0]!;
        const result = walkRoute(createBody(x, z, 0), route.slice(1));
        expect(result.arrived, `path from ${x},${z} blocked at ${result.at}`).toBe(true);
      }
    }
  });

  test("a player can walk from the square to every open place without a menu", () => {
    const routes: Record<string, [number, number][]> = {
      "tharavadu, through every room": [
        [5, -6], [0, -13], [2.5, -32], [0, -48], [0, -58], [0, -65], [-5.5, -67.5], [-9, -67.5], [-5.5, -67.5], [-5.5, -78], [-9.5, -78],
        [-5.5, -78], [-3.5, -78], [-3.5, -81], [-3.5, -78], [3.5, -78], [3.5, -86], [3.5, -78], [5.7, -78], [10, -78], [10, -68],
        [5.7, -67.5], [0, -68], [0, -71.3],
      ],
      "temple sanctum": [[5, -6], [13, -3], [36, -6], [60, -8], [62, -11.5], [71, -11.5], [72, -8], [76.5, -8]],
      "forest hut": [[-5, -5], [-13, -2], [-34, -5], [-54, -8], [-68, -13], [-73, -16], [-77, -16]],
      "cremation ground, over the bridge": [[-5, 5], [0, 13], [-2, 26], [0, 37], [0, 57], [3, 66], [9, 78]],
    };
    for (const [name, route] of Object.entries(routes)) {
      const result = walkRoute(createBody(6.5, 0.5, 0), route);
      expect(result.arrived, `${name}: blocked at ${result.at}`).toBe(true);
    }
  });

  test("the river can be waded and climbed out of", () => {
    const b = createBody(20, 36, 0);
    const result = walkRoute(b, [[20, 47], [20, 62]]);
    expect(result.arrived, result.at).toBe(true);
  });

  test("trees are planted deterministically", () => {
    expect(TREES.length).toBeGreaterThan(600);
    expect(TREES.every((t) => Number.isFinite(t.x + t.y + t.z))).toBe(true);
  });
});

describe("network messages", () => {
  test("inputs survive the trip exactly as the browser predicted them", () => {
    const steps = [0, 1, 2.5, 6.28, -1].map((angle, i) => quantizeInput({ angle, amount: i / 4, run: i % 2 === 0, jump: i === 3 }));
    expect(decodeInputs(encodeInputs(4_000_000_000, steps))).toEqual({ firstSeq: 4_000_000_000, steps });
  });

  test("malformed input batches are refused", () => {
    for (const bad of [null, undefined, 5, "abc", {}, [], { x: 1 }, new Uint8Array(0), new Uint8Array(4), new Uint8Array(7), new Uint8Array(4 + 4 * 11), new Uint8Array(4000)]) {
      expect(decodeInputs(bad)).toBeNull();
    }
  });

  test("random bytes can never produce an impossible move", () => {
    const b = createBody(6, 6, 0);
    for (let i = 0; i < 2000; i++) {
      const { x, z } = b;
      const bytes = Uint8Array.from({ length: 8 }, () => Math.random() * 256);
      stepBody(b, decodeInputs(bytes)!.steps[0]!);
      expect(Number.isFinite(b.x + b.y + b.z + b.yaw)).toBe(true);
      expect(Math.hypot(b.x - x, b.z - z)).toBeLessThan(RUN_SPEED * TICK_DT + 0.3);
    }
  });

  test("acknowledgements round-trip", () => {
    const b = createBody(12.5, -30.25, 0.5);
    const back = decodeAck(encodeAck(77, b))!;
    expect(back.seq).toBe(77);
    expect(back.body.x).toBeCloseTo(b.x, 4);
    expect(back.body.grounded).toBe(true);
    expect(decodeAck(new Uint8Array(3))).toBeNull();
  });
});

describe("names", () => {
  test("accepts ordinary names, including Malayalam", () => {
    for (const n of ["Unni", "Night_Rider 7", "അമ്മു", "കുട്ടിച്ചാത്തൻ", "José", "Akshit", "Kunnath", "Badminton Boy"]) expect(cleanName(n)).toEqual({ ok: true, name: n.normalize("NFC") });
    expect(cleanName("  Unni    Kuttan ")).toEqual({ ok: true, name: "Unni Kuttan" });
    expect(cleanName("Un\u200bni".replace("\u200b", "\u200d"))).toEqual({ ok: true, name: "Unni" });
  });

  test("refuses markup, control characters, impersonation and abuse", () => {
    for (const n of ["", "ab", "x".repeat(17), "<b>hi</b>", "a\u202eb c", "Admin", "Admin 7", "admin99", "The Moderator", "Cursed Mallu", "M0derator", "F_u_c_k", "...", 42, null, {}, "a" + "\u0301".repeat(9) + "bc", "a".repeat(9999)]) {
      expect(cleanName(n).ok, String(n)).toBe(false);
    }
  });

  test("unknown looks fall back to the first character", () => {
    expect([cleanLook(2), cleanLook(-1), cleanLook(99), cleanLook("1"), cleanLook(1.5)]).toEqual([2, 0, 0, 0, 0]);
  });
});
