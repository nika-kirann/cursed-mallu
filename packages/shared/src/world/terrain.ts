/**
 * Ground shape. A pure function of x/z, so the server never has to load a model
 * and the browser can draw exactly the ground the server collides against.
 */

/** Players cannot walk past this distance from the centre on either axis. */
export const WORLD_LIMIT = 96;
/** The rendered ground continues further so nobody sees an edge. */
export const WORLD_VISUAL_LIMIT = 150;
export const WATER_LEVEL = -0.55;

interface FlatZone {
  x: number;
  z: number;
  r: number;
  falloff: number;
}

/** Areas levelled to height 0 so buildings sit properly. */
const FLAT_ZONES: FlatZone[] = [
  { x: 0, z: 0, r: 20, falloff: 10 },
  { x: 0, z: -72, r: 21, falloff: 9 },
  { x: 72, z: -8, r: 15, falloff: 8 },
  { x: 10, z: 78, r: 13, falloff: 8 },
  { x: -78, z: -16, r: 5, falloff: 5 },
  { x: -24, z: 68, r: 4, falloff: 5 },
  { x: 0, z: 36, r: 3, falloff: 4 },
  { x: 0, z: 57, r: 3, falloff: 4 },
  { x: -24, z: 17, r: 6, falloff: 5 },
  { x: 25, z: 19, r: 6, falloff: 5 },
  { x: 30, z: -20, r: 6, falloff: 5 },
];

export const POND = { x: 70, z: 17, r: 6.5 };

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Centre line of the river that crosses the south of the village. */
export function riverZ(x: number): number {
  return 46.5 + 5 * Math.sin(x * 0.045);
}

/** 0 = dry land, 1 = middle of the river or pond. */
export function waterAmount(x: number, z: number): number {
  const river = 1 - smoothstep(3.2, 8.5, Math.abs(z - riverZ(x)));
  const pond = 1 - smoothstep(POND.r - 2.5, POND.r + 0.6, Math.hypot(x - POND.x, z - POND.z));
  return Math.max(river, pond);
}

export function terrainHeight(x: number, z: number): number {
  let rough = 1;
  for (const f of FLAT_ZONES) {
    const d = Math.hypot(x - f.x, z - f.z);
    rough = Math.min(rough, smoothstep(f.r, f.r + f.falloff, d));
  }
  let h =
    rough *
    (0.42 * Math.sin(x * 0.071 + 1.3) * Math.cos(z * 0.063 - 0.4) +
      0.22 * Math.sin(x * 0.137 + z * 0.111) +
      0.28);
  const water = waterAmount(x, z);
  h = h * (1 - water) - 1.5 * water;
  // Hills close the valley beyond the playable limit.
  const edge = Math.max(Math.abs(x), Math.abs(z));
  h += smoothstep(WORLD_LIMIT - 1, WORLD_VISUAL_LIMIT, edge) * 13 * (1 - water * 0.9);
  return h;
}
