import { type Body, type StepInput, TICK_DT, decodeAck, encodeInputs, isResting, quantizeInput, stepBody } from "@cursed/shared";

const STEPS_PER_SEND = 2;
/** Corrections larger than this are a real relocation, so jump there instead of sliding. */
const SNAP_DISTANCE = 4;

/**
 * Makes the local player respond instantly while the server stays in charge.
 *
 * Every step is simulated here first and sent to the server. When the server answers
 * with the true result, steps it hasn't seen yet are replayed on top. If both agree,
 * nothing visible happens; if not, the difference is blended away over a few frames.
 */
export class Predictor {
  body: Body | null = null;
  /** Largest correction the server has made, for diagnostics. */
  lastCorrection = 0;

  readonly #send: (bytes: Uint8Array) => void;
  #previous: Body | null = null;
  #accumulator = 0;
  #seq = 0;
  #outbox: StepInput[] = [];
  #pending: { seq: number; step: StepInput }[] = [];
  #offset = { x: 0, y: 0, z: 0 };

  constructor(send: (bytes: Uint8Array) => void) {
    this.#send = send;
  }

  advance(seconds: number, wanted: StepInput): void {
    const body = this.body;
    if (!body) return;
    this.#accumulator = Math.min(this.#accumulator + seconds, 0.25);
    while (this.#accumulator >= TICK_DT) {
      this.#accumulator -= TICK_DT;
      this.#previous = { ...body };
      const step = quantizeInput(wanted);
      // Standing still costs no traffic at all.
      if (isResting(body) && step.amount === 0 && !step.jump) {
        this.#flush();
        continue;
      }
      stepBody(body, step);
      // Glide up and down stairs instead of popping.
      const rise = body.y - this.#previous.y;
      if (body.grounded && this.#previous.grounded && Math.abs(rise) > 0.1) this.#offset.y -= rise;
      this.#seq++;
      this.#pending.push({ seq: this.#seq, step });
      this.#outbox.push(step);
      if (this.#outbox.length >= STEPS_PER_SEND) this.#flush();
    }
    const fade = Math.exp(-14 * seconds);
    this.#offset.x *= fade;
    this.#offset.y *= fade;
    this.#offset.z *= fade;
  }

  #flush(): void {
    if (this.#outbox.length === 0) return;
    this.#send(encodeInputs(this.#seq - this.#outbox.length + 1, this.#outbox));
    this.#outbox = [];
  }

  acknowledge(bytes: Uint8Array): void {
    const ack = decodeAck(bytes);
    if (!ack) return;
    this.#pending = this.#pending.filter((p) => p.seq > ack.seq);
    const truth = ack.body;
    for (const p of this.#pending) stepBody(truth, p.step);

    const before = this.body;
    if (!before) {
      this.body = truth;
      this.#previous = { ...truth };
      return;
    }
    const dx = before.x - truth.x;
    const dy = before.y - truth.y;
    const dz = before.z - truth.z;
    const error = Math.hypot(dx, dy, dz);
    this.lastCorrection = error;
    if (error > SNAP_DISTANCE) {
      this.#offset = { x: 0, y: 0, z: 0 };
      this.#previous = { ...truth };
    } else if (error > 0.002) {
      this.#offset.x += dx;
      this.#offset.y += dy;
      this.#offset.z += dz;
      if (this.#previous) {
        this.#previous.x -= dx;
        this.#previous.y -= dy;
        this.#previous.z -= dz;
      }
    }
    this.body = truth;
  }

  /** Where to draw the player right now, smooth at any frame rate. */
  view(): Body | null {
    const b = this.body;
    const a = this.#previous;
    if (!b || !a) return null;
    const t = this.#accumulator / TICK_DT;
    const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    return {
      ...b,
      x: a.x + (b.x - a.x) * t + this.#offset.x,
      y: a.y + (b.y - a.y) * t + this.#offset.y,
      z: a.z + (b.z - a.z) * t + this.#offset.z,
      yaw: a.yaw + turn * t,
    };
  }

  /** After a lost connection: drop unanswered steps and wait for the server's word. */
  resync(): void {
    this.#pending = [];
    this.#outbox = [];
    this.#accumulator = 0;
  }
}
