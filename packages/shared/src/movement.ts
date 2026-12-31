import {
  AIR_ACCEL, ANIM, type AnimState, GRAVITY, GROUND_ACCEL, GROUND_FRICTION, JUMP_SPEED, MAX_FALL_SPEED,
  PLAYER_HEIGHT, PLAYER_RADIUS, RUN_SPEED, STEP_HEIGHT, TICK_DT, TURN_RATE, WADE_SPEED_FACTOR, WALK_SPEED,
} from "./constants";
import { collidersNear, overlaps } from "./world/collision";
import { WATER_LEVEL, WORLD_LIMIT, terrainHeight } from "./world/terrain";

/** Authoritative body of a player. `y` is the height of the feet. */
export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Facing. 0 looks along +z; the direction is (sin yaw, cos yaw). */
  yaw: number;
  grounded: boolean;
}

/** One fixed step of player intent. This is all a browser may ever tell the server about movement. */
export interface StepInput {
  /** World direction the player wants to go, in radians. */
  angle: number;
  /** 0 = stand still, 1 = full speed. */
  amount: number;
  run: boolean;
  jump: boolean;
}

/** Feet narrower than the body, so players don't float on ledges. */
const FOOT_RADIUS = 0.22;
const SKIN = 1e-4;

export function createBody(x: number, z: number, yaw: number): Body {
  return { x, y: terrainHeight(x, z), z, vx: 0, vy: 0, vz: 0, yaw, grounded: true };
}

export function wrapAngle(a: number): number {
  return a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
}

/**
 * Advances a body by exactly one tick. Runs in the browser for instant response
 * and on the server as the truth; both must stay in lockstep.
 */
export function stepBody(b: Body, input: StepInput): void {
  const dt = TICK_DT;
  const amount = Math.min(1, Math.max(0, input.amount));
  const wading = b.y < WATER_LEVEL - 0.35;
  const top = (input.run ? RUN_SPEED : WALK_SPEED) * (wading ? WADE_SPEED_FACTOR : 1);
  const wantX = Math.sin(input.angle) * amount * top;
  const wantZ = Math.cos(input.angle) * amount * top;

  // Approach the wanted velocity instead of snapping to it, for weight and smooth starts.
  const rate = (b.grounded ? (amount > 0.01 ? GROUND_ACCEL : GROUND_FRICTION) : AIR_ACCEL) * dt;
  const dvx = wantX - b.vx;
  const dvz = wantZ - b.vz;
  const dv = Math.hypot(dvx, dvz);
  if (dv <= rate) {
    b.vx = wantX;
    b.vz = wantZ;
  } else {
    b.vx += (dvx / dv) * rate;
    b.vz += (dvz / dv) * rate;
  }

  if (amount > 0.05) b.yaw = wrapAngle(b.yaw + wrapAngle(input.angle - b.yaw) * Math.min(1, TURN_RATE * dt));

  if (b.grounded && input.jump) {
    b.vy = JUMP_SPEED;
    b.grounded = false;
  }
  if (!b.grounded) b.vy = Math.max(-MAX_FALL_SPEED, b.vy - GRAVITY * dt);

  moveHorizontally(b, dt);
  moveVertically(b, dt);
}

function moveHorizontally(b: Body, dt: number): void {
  let x = Math.min(WORLD_LIMIT, Math.max(-WORLD_LIMIT, b.x + b.vx * dt));
  let z = Math.min(WORLD_LIMIT, Math.max(-WORLD_LIMIT, b.z + b.vz * dt));
  const reach = PLAYER_RADIUS + 0.5;
  const near = collidersNear(x - reach, x + reach, z - reach, z + reach);

  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const c of near) {
      if (c.maxY <= b.y + STEP_HEIGHT || c.minY >= b.y + PLAYER_HEIGHT) continue;
      let nx: number;
      let nz: number;
      let depth: number;
      if (c.r > 0) {
        nx = x - c.x;
        nz = z - c.z;
        const d = Math.hypot(nx, nz);
        depth = c.r + PLAYER_RADIUS - d;
        if (depth <= 0) continue;
        if (d < 1e-6) {
          nx = 1;
          nz = 0;
        } else {
          nx /= d;
          nz /= d;
        }
      } else {
        const px = Math.min(c.maxX, Math.max(c.minX, x));
        const pz = Math.min(c.maxZ, Math.max(c.minZ, z));
        nx = x - px;
        nz = z - pz;
        const d = Math.hypot(nx, nz);
        if (d >= PLAYER_RADIUS) continue;
        if (d > 1e-6) {
          nx /= d;
          nz /= d;
          depth = PLAYER_RADIUS - d;
        } else {
          // Centre is inside the box: leave through the closest face.
          const left = x - c.minX;
          const right = c.maxX - x;
          const back = z - c.minZ;
          const front = c.maxZ - z;
          const m = Math.min(left, right, back, front);
          nx = m === left ? -1 : m === right ? 1 : 0;
          nz = nx !== 0 ? 0 : m === back ? -1 : 1;
          depth = m + PLAYER_RADIUS;
        }
      }
      x += nx * (depth + SKIN);
      z += nz * (depth + SKIN);
      const into = b.vx * nx + b.vz * nz;
      if (into < 0) {
        b.vx -= nx * into;
        b.vz -= nz * into;
      }
      moved = true;
    }
    if (!moved) break;
  }
  b.x = Math.min(WORLD_LIMIT, Math.max(-WORLD_LIMIT, x));
  b.z = Math.min(WORLD_LIMIT, Math.max(-WORLD_LIMIT, z));
}

function moveVertically(b: Body, dt: number): void {
  let floor = terrainHeight(b.x, b.z);
  let ceiling = Infinity;
  for (const c of collidersNear(b.x - FOOT_RADIUS, b.x + FOOT_RADIUS, b.z - FOOT_RADIUS, b.z + FOOT_RADIUS)) {
    if (!overlaps(c, b.x, b.z, FOOT_RADIUS)) continue;
    if (c.maxY <= b.y + STEP_HEIGHT) floor = Math.max(floor, c.maxY);
    else if (c.minY >= b.y + PLAYER_HEIGHT - 0.1) ceiling = Math.min(ceiling, c.minY);
  }

  let y = b.y + b.vy * dt;
  if (y + PLAYER_HEIGHT > ceiling) {
    y = Math.max(floor, ceiling - PLAYER_HEIGHT);
    b.vy = Math.min(0, b.vy);
  }
  const falling = b.vy <= 0;
  if (falling && (y <= floor || (b.grounded && b.y - floor <= STEP_HEIGHT + 0.05))) {
    b.y = floor;
    b.vy = 0;
    b.grounded = true;
    return;
  }
  b.y = Math.max(y, floor);
  b.grounded = false;
}

/** Height of the surface under a point, for someone whose feet are at `y`. Only used for drawing. */
export function groundBelow(x: number, z: number, y: number): number {
  let floor = terrainHeight(x, z);
  for (const c of collidersNear(x, x, z, z)) {
    if (c.maxY > floor && c.maxY <= y + STEP_HEIGHT && overlaps(c, x, z, 0.02)) floor = c.maxY;
  }
  return floor;
}

export function animOf(b: Body): AnimState {
  if (!b.grounded) return ANIM.AIR;
  const speed = Math.hypot(b.vx, b.vz);
  if (speed < 0.25) return ANIM.IDLE;
  return speed > WALK_SPEED + 0.5 ? ANIM.RUN : ANIM.WALK;
}

/** True when stepping this body with no input would change nothing. */
export function isResting(b: Body): boolean {
  return b.grounded && b.vx === 0 && b.vz === 0;
}
