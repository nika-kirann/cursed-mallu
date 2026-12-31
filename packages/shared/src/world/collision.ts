import { CYLINDERS, SOLIDS, TREES } from "./map";

/** Upright box or upright cylinder. Cylinders have r > 0 and use minX/minZ.. only as bounds. */
export interface Collider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  x: number;
  z: number;
  r: number;
}

export const COLLIDERS: Collider[] = [];

const cylinder = (x: number, z: number, r: number, minY: number, maxY: number): Collider => ({
  x, z, r, minY, maxY, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r,
});

for (const b of SOLIDS) {
  COLLIDERS.push({
    x: b.x, z: b.z, r: 0,
    minX: b.x - b.hx, maxX: b.x + b.hx,
    minY: b.y - b.hy, maxY: b.y + b.hy,
    minZ: b.z - b.hz, maxZ: b.z + b.hz,
  });
}
for (const c of CYLINDERS) COLLIDERS.push(cylinder(c.x, c.z, c.r, c.y0, c.y1));
for (const t of TREES) if (t.r > 0) COLLIDERS.push(cylinder(t.x, t.z, t.r, t.y - 1, t.y + 7));

/** Grid lookup, so a movement step only tests the handful of objects nearby. */
const CELL = 6;
const grid = new Map<number, number[]>();
const key = (cx: number, cz: number): number => (cx + 512) * 1024 + (cz + 512);

COLLIDERS.forEach((c, i) => {
  for (let cx = Math.floor(c.minX / CELL); cx <= Math.floor(c.maxX / CELL); cx++) {
    for (let cz = Math.floor(c.minZ / CELL); cz <= Math.floor(c.maxZ / CELL); cz++) {
      const k = key(cx, cz);
      const cell = grid.get(k);
      if (cell) cell.push(i);
      else grid.set(k, [i]);
    }
  }
});

const stamp = new Uint32Array(COLLIDERS.length);
let stampId = 0;
const found: Collider[] = [];

/** Returns a reused array: read it before calling again. */
export function collidersNear(minX: number, maxX: number, minZ: number, maxZ: number): readonly Collider[] {
  found.length = 0;
  stampId = (stampId + 1) >>> 0 || 1;
  for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
    for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
      const cell = grid.get(key(cx, cz));
      if (!cell) continue;
      for (const i of cell) {
        if (stamp[i] === stampId) continue;
        stamp[i] = stampId;
        const c = COLLIDERS[i]!;
        if (c.maxX >= minX && c.minX <= maxX && c.maxZ >= minZ && c.minZ <= maxZ) found.push(c);
      }
    }
  }
  return found;
}

/** Does a circle at x/z overlap the collider when seen from above? */
export function overlaps(c: Collider, x: number, z: number, radius: number): boolean {
  if (c.r > 0) return Math.hypot(x - c.x, z - c.z) < c.r + radius;
  const dx = x - Math.min(c.maxX, Math.max(c.minX, x));
  const dz = z - Math.min(c.maxZ, Math.max(c.minZ, z));
  return dx * dx + dz * dz < radius * radius;
}

/**
 * Distance along a ray to the first solid thing, or `max` if nothing is hit.
 * Used by the camera now and by the ghost's line of sight later.
 */
export function raycast(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  max: number,
): number {
  const ex = ox + dx * max;
  const ez = oz + dz * max;
  let best = max;
  for (const c of collidersNear(Math.min(ox, ex), Math.max(ox, ex), Math.min(oz, ez), Math.max(oz, ez))) {
    let t0 = 0;
    let t1 = best;
    const slab = (o: number, d: number, lo: number, hi: number): void => {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) t1 = -1;
        return;
      }
      const a = (lo - o) / d;
      const b = (hi - o) / d;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    };
    slab(oy, dy, c.minY, c.maxY);
    if (c.r > 0) {
      const fx = ox - c.x;
      const fz = oz - c.z;
      const a = dx * dx + dz * dz;
      const b = fx * dx + fz * dz;
      const q = fx * fx + fz * fz - c.r * c.r;
      if (a < 1e-9) {
        if (q > 0) continue;
      } else {
        const disc = b * b - a * q;
        if (disc < 0) continue;
        const root = Math.sqrt(disc);
        t0 = Math.max(t0, (-b - root) / a);
        t1 = Math.min(t1, (-b + root) / a);
      }
    } else {
      slab(ox, dx, c.minX, c.maxX);
      slab(oz, dz, c.minZ, c.maxZ);
    }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}
