import { type AnimState, PATCH_MS, type PublicPlayer, fromCm, fromTurn } from "@cursed/shared";

export interface RemoteView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Metres per second along the ground. */
  speed: number;
  anim: AnimState;
}

interface Snapshot extends Omit<RemoteView, "speed"> {
  t: number;
}

/** Other players are shown slightly in the past, so there is always a next position to move towards. */
const DELAY_MS = PATCH_MS * 2 + 25;
const MAX_EXTRAPOLATE_MS = 120;

const shortTurn = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Turns 15 updates per second into smooth motion at any frame rate. */
export class RemotePlayers {
  readonly #tracks = new Map<string, Snapshot[]>();
  #clock = 0;

  /** Call once for every update that arrives from the server. */
  record(players: Iterable<[string, PublicPlayer]>, now: number): void {
    // Updates leave the server at an even pace but arrive unevenly. Follow the even pace.
    const beats = Math.max(1, Math.round((now - this.#clock) / PATCH_MS));
    const expected = this.#clock + beats * PATCH_MS;
    this.#clock = Math.abs(now - expected) < PATCH_MS && beats < 8 ? expected + (now - expected) * 0.1 : now;
    const t = this.#clock;

    const present = new Set<string>();
    for (const [id, p] of players) {
      present.add(id);
      const next: Snapshot = { t, x: fromCm(p.x), y: fromCm(p.y), z: fromCm(p.z), yaw: fromTurn(p.yaw), anim: p.anim as AnimState };
      let track = this.#tracks.get(id);
      if (!track) this.#tracks.set(id, (track = []));
      const last = track[track.length - 1];
      // Nothing is sent while nobody moves. Without this, the next step would be stretched over the whole pause.
      if (last && t - last.t > PATCH_MS * 1.6) track.push({ ...last, t: t - PATCH_MS });
      track.push(next);
      while (track.length > 2 && track[1]!.t < now - DELAY_MS - 200) track.shift();
    }
    for (const id of this.#tracks.keys()) if (!present.has(id)) this.#tracks.delete(id);
  }

  sample(id: string, now: number): RemoteView | null {
    const track = this.#tracks.get(id);
    if (!track || track.length === 0) return null;
    const t = now - DELAY_MS;
    let i = track.length - 1;
    while (i > 0 && track[i]!.t > t) i--;
    const a = track[i]!;
    const b = track[i + 1];
    if (!b) {
      const before = track[i - 1];
      const late = Math.min(t - a.t, MAX_EXTRAPOLATE_MS);
      if (!before || late <= 0) return { ...a, speed: 0 };
      const span = a.t - before.t || 1;
      const k = late / span;
      const moving = t - a.t < MAX_EXTRAPOLATE_MS;
      return {
        x: a.x + (a.x - before.x) * k,
        y: a.y,
        z: a.z + (a.z - before.z) * k,
        yaw: a.yaw,
        anim: a.anim,
        speed: moving ? (Math.hypot(a.x - before.x, a.z - before.z) / span) * 1000 : 0,
      };
    }
    const span = b.t - a.t || 1;
    const k = Math.min(1, Math.max(0, (t - a.t) / span));
    const distance = Math.hypot(b.x - a.x, b.z - a.z);
    if (distance > 5) return { ...b, speed: 0 };
    return {
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
      z: a.z + (b.z - a.z) * k,
      yaw: a.yaw + shortTurn(a.yaw, b.yaw) * k,
      anim: k < 0.5 ? a.anim : b.anim,
      speed: (distance / span) * 1000,
    };
  }

  clear(): void {
    this.#tracks.clear();
  }
}
