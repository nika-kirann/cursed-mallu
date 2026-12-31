import type { Body, StepInput } from "./movement";

/** Message names. Kept to one letter where they are sent many times per second. */
export const MSG = {
  /** browser -> server: a batch of movement steps (binary). */
  INPUT: "i",
  /** server -> one browser: the true state after its latest step (binary). */
  ACK: "a",
} as const;

/** POST /api/enter: the only way into the world. */
export interface EnterRequest {
  version: number;
  name: string;
  look: number;
  /** Signed guest identity from an earlier visit. */
  token?: string;
  /** Held while waiting in line; sent again on every poll. */
  ticket?: string;
}

export type EnterResponse =
  | { status: "admitted"; seat: unknown; token: string; playerId: string }
  | { status: "waiting"; ticket: string; position: number; waiting: number; capacity: number; retryMs: number }
  | { status: "refused"; code: "outdated" | "name" | "busy" | "too_many" | "invalid"; reason: string };

/** What every browser knows about every player in the world. */
export interface PublicPlayer {
  name: string;
  look: number;
  /** Centimetres. */
  x: number;
  y: number;
  z: number;
  /** 65536ths of a full turn. */
  yaw: number;
  anim: number;
  /** Connection lost; the seat is held while they reconnect. */
  away: boolean;
}
export interface WorldStatus {
  up: boolean;
  online: number;
  waiting: number;
  capacity: number;
  /** The running global event, or null. Events arrive in a later phase. */
  event: { name: string; description: string; endsAt: number } | null;
}

export interface VideoItem {
  id: string;
  title: string;
  published: string;
  thumbnail: string;
}

export interface VideosResponse {
  configured: boolean;
  channelUrl: string | null;
  videos: VideoItem[];
}

export const LEADERBOARD_CATEGORIES = [
  { id: "level", label: "Highest level" },
  { id: "missions", label: "Missions completed" },
  { id: "events", label: "Global events" },
  { id: "survival", label: "Longest survival" },
  { id: "escapes", label: "Ghosts escaped" },
  { id: "exploration", label: "Exploration" },
] as const;
export type LeaderboardCategory = (typeof LEADERBOARD_CATEGORIES)[number]["id"];

export interface LeaderboardResponse {
  /** False until the server is recording this category. */
  recording: boolean;
  category: LeaderboardCategory;
  entries: { rank: number; name: string; value: number }[];
}

// ---------------------------------------------------------------------------
// Movement input: u32 sequence of the first step, then 4 bytes per step.
// Every possible bit pattern decodes to a harmless value, so there is no way to
// smuggle in a position, an infinite speed or a NaN.
// ---------------------------------------------------------------------------
export const INPUT_HEADER = 4;
export const INPUT_STEP = 4;
export const MAX_STEPS_PER_MESSAGE = 10;
const TWO_PI = Math.PI * 2;

/** Rounds input to what the wire can carry. The browser predicts with the rounded value too. */
export function quantizeInput(i: StepInput): StepInput {
  const turn = i.angle / TWO_PI;
  return {
    angle: ((Math.round((turn - Math.floor(turn)) * 65536) & 0xffff) / 65536) * TWO_PI,
    amount: Math.round(Math.min(1, Math.max(0, i.amount)) * 255) / 255,
    run: i.run,
    jump: i.jump,
  };
}

export function encodeInputs(firstSeq: number, steps: readonly StepInput[]): Uint8Array {
  const bytes = new Uint8Array(INPUT_HEADER + steps.length * INPUT_STEP);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, firstSeq, true);
  steps.forEach((s, i) => {
    const o = INPUT_HEADER + i * INPUT_STEP;
    view.setUint16(o, Math.round((s.angle / TWO_PI) * 65536) & 0xffff, true);
    view.setUint8(o + 2, Math.round(s.amount * 255));
    view.setUint8(o + 3, (s.run ? 1 : 0) | (s.jump ? 2 : 0));
  });
  return bytes;
}

/** Returns null for anything that is not a well-formed batch. */
export function decodeInputs(data: unknown): { firstSeq: number; steps: StepInput[] } | null {
  if (!(data instanceof Uint8Array)) return null;
  const body = data.byteLength - INPUT_HEADER;
  if (body < INPUT_STEP || body % INPUT_STEP !== 0 || body / INPUT_STEP > MAX_STEPS_PER_MESSAGE) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const steps: StepInput[] = [];
  for (let o = INPUT_HEADER; o < data.byteLength; o += INPUT_STEP) {
    const flags = view.getUint8(o + 3);
    steps.push({
      angle: (view.getUint16(o, true) / 65536) * TWO_PI,
      amount: view.getUint8(o + 2) / 255,
      run: (flags & 1) !== 0,
      jump: (flags & 2) !== 0,
    });
  }
  return { firstSeq: view.getUint32(0, true), steps };
}

// ---------------------------------------------------------------------------
// Acknowledgement: the server's exact result, so the browser can correct itself.
// ---------------------------------------------------------------------------
const ACK_SIZE = 33;

export function encodeAck(seq: number, b: Body): Uint8Array {
  const bytes = new Uint8Array(ACK_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, seq, true);
  [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.yaw].forEach((v, i) => view.setFloat32(4 + i * 4, v, true));
  view.setUint8(32, b.grounded ? 1 : 0);
  return bytes;
}

export function decodeAck(data: Uint8Array): { seq: number; body: Body } | null {
  if (!(data instanceof Uint8Array) || data.byteLength !== ACK_SIZE) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const f = (i: number): number => view.getFloat32(4 + i * 4, true);
  return {
    seq: view.getUint32(0, true),
    body: { x: f(0), y: f(1), z: f(2), vx: f(3), vy: f(4), vz: f(5), yaw: f(6), grounded: view.getUint8(32) === 1 },
  };
}

/** Compact public form of a position: centimetres in 16 bits. */
export const toCm = (v: number): number => Math.max(-32768, Math.min(32767, Math.round(v * 100)));
export const fromCm = (v: number): number => v / 100;
export const toTurn = (yaw: number): number => Math.round((yaw / TWO_PI) * 65536) & 0xffff;
export const fromTurn = (v: number): number => (v / 65536) * TWO_PI;
