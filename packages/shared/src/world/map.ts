import { POND, WATER_LEVEL, WORLD_LIMIT, WORLD_VISUAL_LIMIT, riverZ, smoothstep, terrainHeight, waterAmount } from "./terrain";

/**
 * The Cursed Village: one connected map.
 *
 * Everything solid is declared here once. The server turns it into colliders and
 * the browser turns the same data into 3D models, so what you see is what blocks you.
 *
 * Axes: +x is east, +z is south, +y is up. Units are metres.
 */

export type Material =
  | "plaster"
  | "laterite"
  | "granite"
  | "wood"
  | "darkwood"
  | "bark"
  | "floor"
  | "ash"
  | "thatch"
  | "cloth";

export interface SolidBox {
  x: number;
  y: number;
  z: number;
  /** Half sizes. */
  hx: number;
  hy: number;
  hz: number;
  mat: Material;
}

export interface SolidCylinder {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
  mat: Material;
  sides?: number;
}

export type TreeKind = "coconut" | "areca" | "jungle" | "dead";

export interface Tree {
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  /** Trunk collision radius, 0 for scenery outside the playable area. */
  r: number;
}

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** "oil" is a warm brass lamp, "cursed" is the red glow of dangerous places. */
  kind: "oil" | "cursed";
}

export interface Roof {
  x: number;
  z: number;
  /** Half sizes at the eaves. */
  hx: number;
  hz: number;
  y: number;
  height: number;
  /** Open courtyard in the middle, as half sizes. */
  hole?: { hx: number; hz: number };
  mat: "tile" | "thatch" | "copper";
}

export interface Landmark {
  id: string;
  name: string;
  malayalam: string;
  description: string;
  x: number;
  z: number;
  r: number;
  open: boolean;
}

export const SOLIDS: SolidBox[] = [];
export const CYLINDERS: SolidCylinder[] = [];
export const TREES: Tree[] = [];
export const LAMPS: Lamp[] = [];
export const ROOFS: Roof[] = [];

/** Adds a box from its minimum and maximum corners. */
function box(mat: Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  SOLIDS.push({
    mat,
    x: (x0 + x1) / 2,
    y: (y0 + y1) / 2,
    z: (z0 + z1) / 2,
    hx: Math.abs(x1 - x0) / 2,
    hy: Math.abs(y1 - y0) / 2,
    hz: Math.abs(z1 - z0) / 2,
  });
}

interface Opening {
  at: number;
  width: number;
  /** Windows keep the wall below and above; doors keep only the lintel. */
  sill?: number;
  top?: number;
}

/** A straight wall with door and window openings cut out of it. */
function wall(
  mat: Material,
  axis: "x" | "z",
  from: number,
  to: number,
  at: number,
  y0: number,
  y1: number,
  openings: Opening[] = [],
  thickness = 0.3,
): void {
  const t = thickness / 2;
  const put = (a: number, b: number, lo: number, hi: number): void => {
    if (b - a < 0.02 || hi - lo < 0.02) return;
    if (axis === "x") box(mat, a, b, lo, hi, at - t, at + t);
    else box(mat, at - t, at + t, lo, hi, a, b);
  };
  let cursor = from;
  for (const o of [...openings].sort((a, b) => a.at - b.at)) {
    const a = o.at - o.width / 2;
    const b = o.at + o.width / 2;
    put(cursor, a, y0, y1);
    if (o.sill) {
      put(a, b, y0, y0 + o.sill);
      for (let i = 1; i < 5; i++) {
        const p = a + ((b - a) * i) / 5;
        if (axis === "x") box("darkwood", p - 0.03, p + 0.03, y0 + o.sill, y0 + (o.top ?? 2.2), at - 0.03, at + 0.03);
        else box("darkwood", at - 0.03, at + 0.03, y0 + o.sill, y0 + (o.top ?? 2.2), p - 0.03, p + 0.03);
      }
    }
    put(a, b, y0 + (o.top ?? 2.2), y1);
    cursor = b;
  }
  put(cursor, to, y0, y1);
}

// ---------------------------------------------------------------------------
// A. Village square: a peepal tree on its stone platform (aalthara), the spawn area
// ---------------------------------------------------------------------------
CYLINDERS.push({ x: 0, z: 0, r: 3.3, y0: -0.4, y1: 0.55, mat: "granite", sides: 12 });
CYLINDERS.push({ x: 0, z: 0, r: 2.7, y0: 0.5, y1: 0.9, mat: "laterite", sides: 12 });
CYLINDERS.push({ x: 0, z: 0, r: 0.85, y0: 0.8, y1: 8, mat: "bark", sides: 9 });
for (let i = 0; i < 6; i++) {
  const a = (i / 6) * Math.PI * 2 + 0.3;
  LAMPS.push({ x: Math.cos(a) * 3.0, y: 0.55, z: Math.sin(a) * 3.0, kind: "oil" });
}

// Village well
CYLINDERS.push({ x: -10, z: 9, r: 1.25, y0: -0.4, y1: 0.85, mat: "laterite", sides: 10 });
box("darkwood", -11.45, -11.25, 0, 2.3, 8.9, 9.1);
box("darkwood", -8.75, -8.55, 0, 2.3, 8.9, 9.1);
box("darkwood", -11.6, -8.4, 2.25, 2.42, 8.9, 9.1);

// Welcome board, facing the spawn point
box("darkwood", 5.9, 6.1, 0, 3.0, -11.1, -10.9);
box("darkwood", 10.9, 11.1, 0, 3.0, -11.1, -10.9);
box("wood", 6.1, 10.9, 1.1, 2.8, -11.06, -10.94);

// Tea shop (chayakada)
box("floor", 10.5, 16.5, -0.3, 0.15, -1.2, 4.2);
wall("wood", "z", -1.2, 4.2, 16.4, 0.15, 2.7, [], 0.18);
wall("wood", "x", 10.5, 16.5, 4.1, 0.15, 2.7, [], 0.18);
wall("wood", "x", 13.2, 16.5, -1.1, 0.15, 2.7, [], 0.18);
box("wood", 13.1, 13.7, 0.15, 1.1, 0.4, 4.0);
box("darkwood", 10.5, 10.65, 0.15, 2.7, -1.2, -1.05);
box("darkwood", 10.5, 10.65, 0.15, 2.7, 4.05, 4.2);
box("wood", 10.8, 12.4, 0.15, 0.6, 2.9, 3.4);
ROOFS.push({ x: 13.5, z: 1.5, hx: 3.9, hz: 3.5, y: 2.7, height: 1.5, mat: "thatch" });
LAMPS.push({ x: 13.4, y: 1.1, z: 0.9, kind: "oil" });

/** Small closed village house with a veranda. */
function house(cx: number, cz: number, face: 1 | -1): void {
  const w = 4;
  const d = 3;
  box("laterite", cx - w - 0.2, cx + w + 0.2, -0.4, 0.35, cz - d - 1.8, cz + d + 1.8);
  box("plaster", cx - w, cx + w, 0.35, 3.0, cz - d, cz + d);
  const front = cz + face * (d + 1.5);
  for (const px of [-w + 0.2, -w / 3, w / 3, w - 0.2]) {
    box("darkwood", cx + px - 0.11, cx + px + 0.11, 0.35, 2.8, front - 0.11, front + 0.11);
  }
  box("darkwood", cx - 0.55, cx + 0.55, 0.35, 2.35, cz + face * d - 0.06, cz + face * d + 0.06);
  ROOFS.push({ x: cx, z: cz, hx: w + 0.8, hz: d + 2.1, y: 2.8, height: 2.3, mat: "tile" });
  LAMPS.push({ x: cx + 1.1, y: 0.35, z: front - face * 0.5, kind: "oil" });
}
house(-24, 17, -1);
house(25, 19, -1);
house(30, -20, 1);

// ---------------------------------------------------------------------------
// B. Haunted tharavadu: a nalukettu (house around an open courtyard)
// ---------------------------------------------------------------------------
{
  const F = 0.6; // floor height
  const T = 3.7; // wall top
  // Plinth, leaving the courtyard (x -4..4, z -76..-70) sunken and open to the sky
  box("laterite", -13.3, 13.3, -0.5, F, -83.3, -76);
  box("laterite", -13.3, 13.3, -0.5, F, -70, -59.8);
  box("laterite", -13.3, -4, -0.5, F, -76, -70);
  box("laterite", 4, 13.3, -0.5, F, -76, -70);
  box("floor", -4, 4, -0.5, 0.22, -76, -70);
  // Front steps
  box("granite", -1.7, 1.7, -0.4, 0.3, -59.8, -59.1);
  box("granite", 2.8, 4.2, -0.4, 0.3, -84.0, -83.3);

  const win = (at: number): Opening => ({ at, width: 1.2, sill: 1.0, top: 2.2 });
  wall("plaster", "x", -13, 13, -63, F, T, [win(-10), win(-4.5), { at: 0, width: 1.9 }, win(4.5), win(10)]);
  wall("plaster", "x", -13, 13, -83, F, T, [win(-10), win(-3.5), { at: 3.5, width: 1.5 }, win(10)]);
  wall("plaster", "z", -83, -63, -13, F, T, [win(-79), win(-67)]);
  wall("plaster", "z", -83, -63, 13, F, T, [win(-79), win(-67)]);
  // Inner walls: two west rooms, two east rooms, two north rooms
  wall("plaster", "z", -82.85, -63.15, -7.2, F, T, [{ at: -78, width: 1.3 }, { at: -67.5, width: 1.3 }], 0.24);
  wall("plaster", "z", -82.85, -63.15, 7.2, F, T, [{ at: -78, width: 1.3 }, { at: -67.5, width: 1.3 }], 0.24);
  wall("plaster", "x", -12.85, -7.3, -73, F, T, [], 0.24);
  wall("plaster", "x", 7.3, 12.85, -73, F, T, [{ at: 10, width: 1.2 }], 0.24);
  wall("plaster", "x", -7.1, 7.1, -79.5, F, T, [{ at: -3.5, width: 1.3 }, { at: 3.5, width: 1.3 }], 0.24);
  wall("plaster", "z", -82.85, -79.6, 0, F, T, [], 0.24);

  // Courtyard and veranda pillars
  for (const px of [-4.2, 4.2]) for (const pz of [-76.2, -73, -69.8]) box("darkwood", px - 0.16, px + 0.16, F, T, pz - 0.16, pz + 0.16);
  for (const px of [-12.8, -8.6, -4.4, -2, 2, 4.4, 8.6, 12.8]) box("darkwood", px - 0.15, px + 0.15, F, 3.2, -60.25, -59.95);

  // Ceiling slabs around the courtyard
  box("darkwood", -13.1, 13.1, T, T + 0.12, -83.1, -76.2);
  box("darkwood", -13.1, 13.1, T, T + 0.12, -69.8, -62.9);
  box("darkwood", -13.1, -4.2, T, T + 0.12, -76.2, -69.8);
  box("darkwood", 4.2, 13.1, T, T + 0.12, -76.2, -69.8);

  // Tulasi thara (sacred basil stand) in the courtyard
  box("granite", -0.55, 0.55, 0.22, 0.6, -73.55, -72.45);
  box("laterite", -0.35, 0.35, 0.6, 1.35, -73.35, -72.65);

  // Old furniture
  box("darkwood", -12.2, -10.2, F, F + 0.5, -71, -67.8); // cot
  box("darkwood", 9.4, 11.8, F, F + 0.85, -66.2, -65); // table
  box("darkwood", 11.9, 12.7, F, F + 1.9, -81.5, -79.7); // almirah
  box("wood", -12.4, -11.2, F, F + 0.6, -82, -80.8); // chest
  box("wood", -6.4, -5.2, F, F + 0.9, -82.4, -81.4); // granary box

  ROOFS.push({ x: 0, z: -71.5, hx: 14.3, hz: 12.7, y: 3.5, height: 4.3, hole: { hx: 3.6, hz: 2.6 }, mat: "tile" });
  LAMPS.push({ x: -2.6, y: F, z: -60.9, kind: "oil" });
  LAMPS.push({ x: 2.6, y: F, z: -60.9, kind: "oil" });
  LAMPS.push({ x: 0, y: 1.35, z: -73, kind: "cursed" });
  LAMPS.push({ x: 11.6, y: F + 0.85, z: -65.6, kind: "oil" });
  LAMPS.push({ x: -10, y: F, z: -76, kind: "cursed" });

  // Broken compound wall with an open gateway (padippura)
  wall("laterite", "x", -22, 22, -52, -0.4, 1.5, [{ at: 0, width: 3.4, top: 9 }, { at: -14, width: 2.4, top: 9 }, { at: 16.5, width: 3, top: 9 }], 0.5);
  box("laterite", -2.5, -1.7, -0.4, 2.9, -52.5, -51.5);
  box("laterite", 1.7, 2.5, -0.4, 2.9, -52.5, -51.5);
  ROOFS.push({ x: 0, z: -52, hx: 3.1, hz: 1.4, y: 2.9, height: 1.1, mat: "tile" });
}

// ---------------------------------------------------------------------------
// C. Abandoned temple
// ---------------------------------------------------------------------------
{
  const cx = 72;
  const cz = -8;
  // Low enclosure wall, entrance on the west side facing the path
  wall("laterite", "x", cx - 13, cx + 13, cz - 13, -0.4, 1.6, [{ at: cx + 6, width: 2.2, top: 9 }], 0.6);
  wall("laterite", "x", cx - 13, cx + 13, cz + 13, -0.4, 1.6, [{ at: cx - 2, width: 3, top: 9 }], 0.6);
  wall("laterite", "z", cz - 13, cz + 13, cx + 13, -0.4, 1.6, [], 0.6);
  wall("laterite", "z", cz - 13, cz + 13, cx - 13, -0.4, 1.6, [{ at: cz, width: 3.6, top: 9 }], 0.6);
  box("granite", cx - 13.5, cx - 12.5, -0.4, 2.7, cz - 2.7, cz - 1.8);
  box("granite", cx - 13.5, cx - 12.5, -0.4, 2.7, cz + 1.8, cz + 2.7);
  box("granite", cx - 13.6, cx - 12.4, 2.7, 3.05, cz - 3, cz + 3);

  // Sanctum
  box("granite", cx + 1.5, cx + 9.5, -0.4, 0.35, cz - 4, cz + 4);
  box("granite", cx + 2.3, cx + 8.9, 0.35, 0.7, cz - 3.3, cz + 3.3);
  box("granite", cx + 0.9, cx + 1.5, -0.4, 0.18, cz - 1, cz + 1);
  wall("granite", "z", cz - 2.6, cz + 2.6, cx + 3.1, 0.7, 3.3, [{ at: cz, width: 1.3, top: 2.1 }], 0.4);
  wall("granite", "z", cz - 2.6, cz + 2.6, cx + 8.1, 0.7, 3.3, [], 0.4);
  wall("granite", "x", cx + 2.9, cx + 8.3, cz - 2.6, 0.7, 3.3, [], 0.4);
  wall("granite", "x", cx + 2.9, cx + 8.3, cz + 2.6, 0.7, 3.3, [], 0.4);
  box("granite", cx + 6.2, cx + 7.4, 0.7, 1.3, cz - 0.6, cz + 0.6);
  CYLINDERS.push({ x: cx + 6.8, z: cz, r: 0.32, y0: 1.3, y1: 2.15, mat: "granite", sides: 8 });
  ROOFS.push({ x: cx + 5.6, z: cz, hx: 3.9, hz: 3.9, y: 3.2, height: 3.4, mat: "copper" });
  LAMPS.push({ x: cx + 5.4, y: 0.7, z: cz - 1.5, kind: "cursed" });

  // Pillared hall (mandapam)
  box("granite", cx - 7.5, cx - 2.5, -0.4, 0.35, cz - 2.5, cz + 2.5);
  for (const px of [-7.1, -2.9]) for (const pz of [-2.1, 2.1]) box("granite", cx + px - 0.22, cx + px + 0.22, 0.35, 2.9, cz + pz - 0.22, cz + pz + 0.22);
  ROOFS.push({ x: cx - 5, z: cz, hx: 3.2, hz: 3.2, y: 2.85, height: 1.8, mat: "tile" });

  // Stone lamp tower
  CYLINDERS.push({ x: cx - 9.8, z: cz + 3.6, r: 0.75, y0: -0.4, y1: 0.45, mat: "granite", sides: 8 });
  CYLINDERS.push({ x: cx - 9.8, z: cz + 3.6, r: 0.28, y0: 0.4, y1: 4.2, mat: "granite", sides: 8 });
  LAMPS.push({ x: cx - 9.8, y: 4.2, z: cz + 3.6, kind: "oil" });
  LAMPS.push({ x: cx - 2.2, y: 0.35, z: cz + 1.2, kind: "oil" });
  // Fallen pillars
  box("granite", cx - 1.5, cx + 1.8, -0.1, 0.42, cz + 7.6, cz + 8.1);
  box("granite", cx + 5, cx + 5.55, -0.1, 0.45, cz - 11, cz - 8);
}

// ---------------------------------------------------------------------------
// D. Dark forest: an abandoned hut deep among the trees
// ---------------------------------------------------------------------------
{
  const cx = -78;
  const cz = -16;
  box("floor", cx - 2.6, cx + 2.6, -0.3, 0.2, cz - 2.2, cz + 2.2);
  wall("wood", "x", cx - 2.5, cx + 2.5, cz - 2.1, 0.2, 2.5, [], 0.16);
  wall("wood", "x", cx - 2.5, cx + 2.5, cz + 2.1, 0.2, 2.5, [{ at: cx - 1, width: 1, sill: 0.9, top: 1.8 }], 0.16);
  wall("wood", "z", cz - 2.1, cz + 2.1, cx - 2.5, 0.2, 2.5, [], 0.16);
  wall("wood", "z", cz - 2.1, cz + 2.1, cx + 2.5, 0.2, 2.5, [{ at: cz, width: 1.3, top: 1.95 }], 0.16);
  ROOFS.push({ x: cx, z: cz, hx: 3.2, hz: 2.9, y: 2.45, height: 1.8, mat: "thatch" });
  LAMPS.push({ x: cx - 1.4, y: 0.2, z: cz - 1, kind: "cursed" });
}

// ---------------------------------------------------------------------------
// The river crossing
// ---------------------------------------------------------------------------
box("wood", -1.7, 1.7, 0.02, 0.3, 36.4, 57.2);
for (const side of [-1, 1]) {
  for (let z = 37; z <= 57; z += 2.5) box("darkwood", side * 1.62 - 0.09, side * 1.62 + 0.09, -2, 1.25, z - 0.09, z + 0.09);
  box("darkwood", side * 1.62 - 0.05, side * 1.62 + 0.05, 1.0, 1.15, 36.9, 57.1);
}
LAMPS.push({ x: -1.62, y: 1.25, z: 37, kind: "oil" });
LAMPS.push({ x: 1.62, y: 1.25, z: 57, kind: "cursed" });

// ---------------------------------------------------------------------------
// E. Cremation ground
// ---------------------------------------------------------------------------
{
  const pyre = (x: number, z: number, lit: boolean): void => {
    box("granite", x - 1.4, x + 1.4, -0.3, 0.22, z - 0.8, z + 0.8);
    for (let i = 0; i < 3; i++) box("ash", x - 1.15, x + 1.15, 0.22 + i * 0.2, 0.4 + i * 0.2, z - 0.6 + i * 0.12, z + 0.6 - i * 0.12);
    if (lit) LAMPS.push({ x, y: 0.82, z, kind: "cursed" });
  };
  pyre(6, 76, true);
  pyre(12, 80, false);
  pyre(16, 74, true);
  // Leaning marker stones
  const stones = [
    [2, 82], [4, 85], [8, 87], [13, 86], [18, 84], [20, 79], [3.5, 71.5], [20.5, 73],
  ] as const;
  for (const [x, z] of stones) box("granite", x - 0.32, x + 0.32, -0.3, 0.95, z - 0.11, z + 0.11);
}

// ---------------------------------------------------------------------------
// F. Tunnel mouth. Sealed until the tunnel itself is built.
// ---------------------------------------------------------------------------
box("granite", -25.9, -25.1, -0.4, 2.6, 66.8, 69.2);
box("granite", -22.9, -22.1, -0.4, 2.6, 66.8, 69.2);
box("granite", -26.2, -21.8, 2.6, 3.2, 66.6, 69.4);
box("granite", -25.2, -22.8, -0.4, 2.6, 67.7, 69.2);
LAMPS.push({ x: -21.6, y: 0, z: 66.9, kind: "cursed" });

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
export const PATHS: { width: number; points: [number, number][] }[] = [
  { width: 3.4, points: [[0, -12], [2.5, -32], [0, -48], [0, -58]] },
  { width: 3.2, points: [[13, -3], [36, -6], [50, -5], [60, -8], [66, -8]] },
  { width: 3, points: [[-13, -2], [-34, -5], [-54, -8], [-68, -13], [-75, -16]] },
  { width: 3, points: [[0, 13], [-2, 26], [0, 37]] },
  { width: 2.6, points: [[0, 57], [3, 66], [10, 77]] },
  { width: 2.2, points: [[3, -46], [24, -47], [46, -36], [64, -24], [77, -21]] },
  { width: 2.2, points: [[-3, -46], [-28, -46], [-50, -30], [-66, -15]] },
  { width: 2.2, points: [[0, 60], [-12, 64], [-24, 65]] },
  { width: 2, points: [[-9, 12], [-24, 12]] },
  { width: 2, points: [[9, 11], [25, 13.5]] },
  { width: 2, points: [[70, 5], [69, 10]] },
  { width: 2, points: [[26, -5], [30, -15]] },
];

export function distanceToPath(x: number, z: number): number {
  let best = Infinity;
  for (const p of PATHS) {
    for (let i = 0; i + 1 < p.points.length; i++) {
      const [ax, az] = p.points[i]!;
      const [bx, bz] = p.points[i + 1]!;
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - p.width / 2);
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Trees. Placed by a seeded generator so every machine grows the same forest.
// ---------------------------------------------------------------------------
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CLEARINGS = [
  { x: 0, z: 0, r: 17 },
  { x: 13.5, z: 1.5, r: 7 },
  { x: 0, z: -71.5, r: 21 },
  { x: 72, z: -8, r: 18.5 },
  { x: POND.x, z: POND.z, r: 9 },
  { x: 10, z: 78, r: 14 },
  { x: -78, z: -16, r: 6 },
  { x: -24, z: 68, r: 5 },
  { x: -24, z: 17, r: 8 },
  { x: 25, z: 19, r: 8 },
  { x: 30, z: -20, r: 8 },
  { x: 0, z: -52, r: 5 },
];

export const FOREST = { x: -72, z: -10, r: 36 };

function clearOfEverything(x: number, z: number, margin: number): boolean {
  if (distanceToPath(x, z) < margin) return false;
  if (waterAmount(x, z) > 0.12) return false;
  if (Math.abs(z + 52) < 1.4 && Math.abs(x) < 23) return false;
  if (Math.abs(x) < 3.5 && z > 34 && z < 60) return false;
  return CLEARINGS.every((c) => Math.hypot(x - c.x, z - c.z) > c.r);
}

{
  const rnd = seeded(20260113);
  const place = (kind: TreeKind, count: number, spacing: number, pick: () => [number, number], collide = true): void => {
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 30; tries++) {
      const [x, z] = pick();
      if (collide && !clearOfEverything(x, z, 1.1)) continue;
      if (!collide && waterAmount(x, z) > 0.1) continue;
      if (TREES.some((t) => Math.hypot(t.x - x, t.z - z) < spacing)) continue;
      const scale = 0.8 + rnd() * 0.5;
      const trunk = { coconut: 0.24, areca: 0.14, jungle: 0.42, dead: 0.32 }[kind];
      TREES.push({ kind, x, z, y: terrainHeight(x, z) - 0.08, scale, rot: rnd() * Math.PI * 2, r: collide ? trunk * scale : 0 });
      placed++;
    }
  };
  const anywhere = (): [number, number] => [(rnd() * 2 - 1) * (WORLD_LIMIT - 2), (rnd() * 2 - 1) * (WORLD_LIMIT - 2)];
  const inForest = (): [number, number] => {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * FOREST.r;
    const x = FOREST.x + Math.cos(a) * r;
    return [Math.max(x, -WORLD_LIMIT + 1), FOREST.z + Math.sin(a) * r];
  };
  const nearSquare = (): [number, number] => {
    const a = rnd() * Math.PI * 2;
    const r = 18 + rnd() * 26;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  const nearPyres = (): [number, number] => {
    const a = rnd() * Math.PI * 2;
    const r = 14.5 + rnd() * 8;
    return [10 + Math.cos(a) * r, 78 + Math.sin(a) * r];
  };
  const beyond = (): [number, number] => {
    const side = Math.floor(rnd() * 4);
    const along = (rnd() * 2 - 1) * (WORLD_VISUAL_LIMIT - 12);
    const out = WORLD_LIMIT + 1.5 + rnd() * 30;
    return side === 0 ? [along, out] : side === 1 ? [along, -out] : side === 2 ? [out, along] : [-out, along];
  };
  place("jungle", 185, 2.9, inForest);
  place("dead", 14, 3, nearPyres);
  place("coconut", 46, 4, nearSquare);
  place("areca", 34, 2.4, nearSquare);
  place("coconut", 85, 4.5, anywhere);
  place("areca", 45, 3, anywhere);
  place("jungle", 60, 5, anywhere);
  place("dead", 10, 6, anywhere);
  place("jungle", 210, 4, beyond, false);
  place("coconut", 60, 5, beyond, false);
}

// ---------------------------------------------------------------------------
// Spawn points around the square, facing the peepal tree
// ---------------------------------------------------------------------------
export const SPAWNS: { x: number; z: number; yaw: number }[] = [];
for (let i = 0; i < 24; i++) {
  const ring = i % 2 === 0 ? 6.2 : 7.8;
  const a = (i / 24) * Math.PI * 2 + 0.13;
  const x = Math.cos(a) * ring;
  const z = Math.sin(a) * ring;
  SPAWNS.push({ x, z, yaw: Math.atan2(-x, -z) });
}

export const LANDMARKS: Landmark[] = [
  {
    id: "square",
    name: "Village Square",
    malayalam: "ആൽത്തറ",
    description: "Everyone arrives here, under the old peepal tree. The lamps around it have never gone out.",
    x: 0, z: 0, r: 17, open: true,
  },
  {
    id: "tharavadu",
    name: "Haunted Tharavadu",
    malayalam: "തറവാട്",
    description: "A nalukettu nobody has claimed in three generations. Seven rooms, one courtyard, and a front door that was locked from the inside.",
    x: 0, z: -72, r: 18, open: true,
  },
  {
    id: "temple",
    name: "Abandoned Temple",
    malayalam: "ക്ഷേത്രം",
    description: "The priest left in the middle of a festival. The pond beside it is deeper at night.",
    x: 72, z: -8, r: 16, open: true,
  },
  {
    id: "forest",
    name: "Dark Forest",
    malayalam: "കാട്",
    description: "Thick enough to lose the moon. Someone still lights the lamp in the hut.",
    x: -72, z: -10, r: 26, open: true,
  },
  {
    id: "cremation",
    name: "Cremation Ground",
    malayalam: "ചുടുകാട്",
    description: "Across the river, where the pyres glow long after the families go home.",
    x: 10, z: 78, r: 15, open: true,
  },
  {
    id: "tunnel",
    name: "Underground Tunnel",
    malayalam: "തുരങ്കം",
    description: "Sealed with granite. The stone is warm to the touch.",
    x: -24, z: 68, r: 7, open: false,
  },
];

export function landmarkAt(x: number, z: number): Landmark | undefined {
  return LANDMARKS.find((l) => Math.hypot(x - l.x, z - l.z) < l.r);
}

export { WATER_LEVEL, WORLD_LIMIT, WORLD_VISUAL_LIMIT, POND, riverZ, smoothstep, terrainHeight, waterAmount };
