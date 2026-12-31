/** Bump whenever client and server must be updated together. Old tabs are told to refresh. */
export const PROTOCOL_VERSION = 1;

/** Internal name of the single public world. Players never see or choose it. */
export const WORLD_ROOM = "village";

/** Movement is simulated in fixed steps so browser and server compute identical results. */
export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;
/** The server broadcasts positions every 2nd tick (15 times per second). */
export const TICKS_PER_PATCH = 2;
export const PATCH_MS = (1000 / TICK_RATE) * TICKS_PER_PATCH;

export const PLAYER_RADIUS = 0.35;
export const PLAYER_HEIGHT = 1.75;
export const STEP_HEIGHT = 0.4;

export const WALK_SPEED = 3.3;
export const RUN_SPEED = 6.2;
export const GROUND_ACCEL = 26;
export const GROUND_FRICTION = 22;
export const AIR_ACCEL = 9;
export const GRAVITY = 20;
export const JUMP_SPEED = 6.8;
export const MAX_FALL_SPEED = 28;
export const TURN_RATE = 13;
export const WADE_SPEED_FACTOR = 0.55;

export const NAME_MIN = 3;
export const NAME_MAX = 16;

/** Close codes the server uses so the browser can explain what happened. */
export const CLOSE = {
  REPLACED: 4100,
  KICKED: 4101,
} as const;

export const ANIM = { IDLE: 0, WALK: 1, RUN: 2, AIR: 3 } as const;
export type AnimState = (typeof ANIM)[keyof typeof ANIM];
