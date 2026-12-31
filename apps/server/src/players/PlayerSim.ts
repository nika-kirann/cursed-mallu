import { type Body, type StepInput, isResting, stepBody } from "@cursed/shared";

const IDLE: StepInput = { angle: 0, amount: 0, run: false, jump: false };

/** Steps a player may catch up on after a network hiccup (0.4 seconds). */
const MAX_CREDIT = 12;
/** Slightly more than one step per tick, so a device clock running a hair fast doesn't build a backlog. */
const CREDIT_PER_TICK = 1.02;
const MAX_QUEUE = 30;
/** Ticks of silence before the server finishes a jump or slide on its own. */
const COAST_AFTER = 8;

/**
 * The authoritative simulation of one player.
 *
 * The browser only sends intentions ("walk that way for one step"). Each step costs
 * one credit, and credit is earned by real time passing on the server, so sending
 * more steps than time allows achieves nothing: that is what stops speed hacks.
 */
export class PlayerSim {
  readonly body: Body;
  /** Sequence number of the newest step applied to `body`. */
  lastSeq = 0;
  /** Something changed since the last acknowledgement. */
  dirty = true;

  #queue: StepInput[] = [];
  #queuedSeq = 0;
  #credit = MAX_CREDIT;
  #silentTicks = 0;

  constructor(body: Body) {
    this.body = body;
  }

  receive(firstSeq: number, steps: readonly StepInput[]): void {
    steps.forEach((step, i) => {
      const seq = firstSeq + i;
      if (seq <= this.#queuedSeq) return; // replayed or duplicated
      this.#queuedSeq = seq;
      this.#queue.push(step);
    });
    if (this.#queue.length > MAX_QUEUE) this.#queue.splice(0, this.#queue.length - MAX_QUEUE);
  }

  /** Advances by the given number of server ticks. */
  advance(ticks: number): void {
    this.#credit = Math.min(MAX_CREDIT, this.#credit + ticks * CREDIT_PER_TICK);
    while (this.#queue.length > 0 && this.#credit >= 1) {
      this.#credit -= 1;
      stepBody(this.body, this.#queue.shift()!);
      this.lastSeq = this.#queuedSeq - this.#queue.length;
      this.#silentTicks = 0;
      this.dirty = true;
    }
    if (this.#queue.length > 0) return;
    // Without this, a modified browser could hover by going silent in mid-air.
    this.#silentTicks += ticks;
    for (let i = 0; i < ticks && this.#silentTicks > COAST_AFTER && this.#credit >= 1 && !isResting(this.body); i++) {
      this.#credit -= 1;
      stepBody(this.body, IDLE);
      this.dirty = true;
    }
  }

  /** Forget unprocessed intentions, for example when the connection drops. */
  clearQueue(): void {
    this.#queue = [];
  }
}
