import { Client, CloseCode, type Room, type SeatReservation } from "@colyseus/sdk";
import { CLOSE, type EnterRequest, type EnterResponse, MSG, PROTOCOL_VERSION, type PublicPlayer } from "@cursed/shared";
import { Predictor } from "./Predictor";
import { RemotePlayers } from "./RemotePlayers";

export type Phase =
  | { kind: "entering" }
  | { kind: "waiting"; position: number; waiting: number; capacity: number }
  | { kind: "joining" }
  | { kind: "playing" }
  | { kind: "reconnecting" }
  | { kind: "closed"; code: "outdated" | "name" | "busy" | "too_many" | "invalid" | "replaced" | "kicked" | "unreachable" | "left"; reason: string };

export interface WorldState {
  players: Map<string, PublicPlayer>;
}

export interface ConnectionOptions {
  serverUrl: string;
  name: string;
  look: number;
  /** Where the guest identity is kept between visits. */
  loadToken: () => string | null;
  saveToken: (token: string) => void;
  onPhase?: (phase: Phase) => void;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const REENTRY_DELAYS = [500, 1500, 3000, 5000, 8000, 10_000, 15_000];

/**
 * One player's link to the shared world: gets in (or waits in line), keeps the
 * connection alive, recovers from drops, and exposes the predicted local player
 * and the interpolated remote ones. Contains no graphics code.
 */
export class WorldConnection {
  readonly predictor = new Predictor((bytes) => this.#room?.sendBytes(MSG.INPUT, bytes));
  readonly remotes = new RemotePlayers();
  phase: Phase = { kind: "entering" };
  /** Round trip to the server in milliseconds, or null before the first measurement. */
  ping: number | null = null;

  readonly #options: ConnectionOptions;
  readonly #client: Client;
  #room: Room<unknown, WorldState> | null = null;
  #stopped = false;
  #run = 0;

  constructor(options: ConnectionOptions) {
    this.#options = options;
    this.#client = new Client(options.serverUrl);
  }

  get sessionId(): string | null {
    return this.#room?.sessionId ?? null;
  }

  get players(): Map<string, PublicPlayer> | null {
    return this.#room?.state?.players ?? null;
  }

  /** Used the next time the player enters. */
  setIdentity(name: string, look: number): void {
    this.#options.name = name;
    this.#options.look = look;
  }

  /** Enters the world. Resolves once playing, or when it is clear that it won't work. */
  async enter(): Promise<Phase> {
    this.#stopped = false;
    const run = ++this.#run;
    this.#setPhase({ kind: "entering" });
    await this.#tryToEnter(run, REENTRY_DELAYS.slice(0, 3));
    return this.phase;
  }

  async leave(): Promise<void> {
    this.#stopped = true;
    this.#run++;
    const room = this.#room;
    this.#room = null;
    this.#setPhase({ kind: "closed", code: "left", reason: "You left the village." });
    await room?.leave().catch(() => undefined);
  }

  measurePing(): void {
    if (this.phase.kind === "playing") this.#room?.ping((ms) => (this.ping = Math.round(ms)));
  }

  /** Closes the socket without saying goodbye, as a dead network would. For tests. */
  simulateDrop(): void {
    this.#room?.connection.close(CloseCode.MAY_TRY_RECONNECT);
  }

  /** Sends arbitrary bytes, as a modified browser could. For tests. */
  sendRaw(type: string, bytes: Uint8Array): void {
    this.#room?.sendBytes(type, bytes);
  }

  #setPhase(phase: Phase): void {
    this.phase = phase;
    this.#options.onPhase?.(phase);
  }

  async #tryToEnter(run: number, delays: readonly number[]): Promise<void> {
    let ticket: string | undefined;
    let attempt = 0;
    while (!this.#stopped && run === this.#run) {
      try {
        const answer = await this.#ask(ticket);
        if (this.#stopped || run !== this.#run) return;
        if (answer.status === "refused") {
          if (answer.code === "busy" && attempt < delays.length) {
            await sleep(delays[attempt++]!);
            continue;
          }
          this.#setPhase({ kind: "closed", code: answer.code, reason: answer.reason });
          return;
        }
        if (answer.status === "waiting") {
          ticket = answer.ticket;
          attempt = 0;
          this.#setPhase({ kind: "waiting", position: answer.position, waiting: answer.waiting, capacity: answer.capacity });
          await sleep(answer.retryMs);
          continue;
        }
        this.#options.saveToken(answer.token);
        if (this.phase.kind !== "reconnecting") this.#setPhase({ kind: "joining" });
        const room = await this.#client.consumeSeatReservation<WorldState>(answer.seat as SeatReservation);
        if (this.#stopped || run !== this.#run) {
          void room.leave();
          return;
        }
        this.#adopt(room, run);
        return;
      } catch {
        if (attempt >= delays.length) {
          if (!this.#stopped && run === this.#run) {
            this.#setPhase({ kind: "closed", code: "unreachable", reason: "The village can't be reached. Check your internet connection and try again." });
          }
          return;
        }
        await sleep(delays[attempt++]!);
      }
    }
  }

  async #ask(ticket: string | undefined): Promise<EnterResponse> {
    const { name, look, serverUrl, loadToken } = this.#options;
    const body: EnterRequest = { version: PROTOCOL_VERSION, name, look, token: loadToken() ?? undefined, ticket };
    const response = await fetch(`${serverUrl}/api/enter`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      // A free host that has gone to sleep can need a minute to wake up.
      signal: AbortSignal.timeout(70_000),
    });
    const answer = (await response.json()) as EnterResponse;
    if (!answer || typeof answer.status !== "string") throw new Error(`Unexpected answer (${response.status})`);
    return answer;
  }

  #adopt(room: Room<unknown, WorldState>, run: number): void {
    this.#room = room;
    room.reconnection.minUptime = 0;
    room.reconnection.maxRetries = 8;
    this.predictor.resync();
    this.predictor.body = null;
    this.remotes.clear();

    const current = (): boolean => run === this.#run && room === this.#room;
    room.onMessage(MSG.ACK, (bytes: Uint8Array) => {
      if (!current()) return;
      this.predictor.acknowledge(bytes);
      if (this.phase.kind !== "playing") this.#setPhase({ kind: "playing" });
    });
    room.onStateChange((state) => {
      if (current() && state.players) this.remotes.record(state.players.entries(), performance.now());
    });
    room.onDrop(() => {
      if (current()) this.#setPhase({ kind: "reconnecting" });
    });
    room.onReconnect(() => {
      if (current()) this.predictor.resync(); // the server's next message completes the return
    });
    room.onError((code, message) => console.warn("[world]", code, message));
    room.onLeave((code) => {
      if (!current() || this.#stopped) return;
      this.#room = null;
      if (code === CLOSE.REPLACED) {
        this.#setPhase({ kind: "closed", code: "replaced", reason: "You entered the village from another tab or device." });
      } else if (code === CLOSE.KICKED || code === CloseCode.WITH_ERROR) {
        this.#setPhase({ kind: "closed", code: "kicked", reason: "The server ended your connection because it received invalid messages." });
      } else {
        // Server restart or a long outage: walk in through the front door again.
        this.#setPhase({ kind: "reconnecting" });
        void this.#tryToEnter(run, REENTRY_DELAYS);
      }
    });
  }
}
