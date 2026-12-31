import { type Client, CloseCode, Room } from "@colyseus/core";
import {
  type Body, CLOSE, MSG, SPAWNS, TICKS_PER_PATCH, TICK_RATE, animOf, createBody, decodeInputs, encodeAck, toCm, toTurn,
} from "@cursed/shared";
import { PlayerSim } from "../players/PlayerSim";
import { PlayerState, VillageState } from "./state";

const TICK_MS = 1000 / TICK_RATE;
/** After a stall, skip time rather than fast-forwarding everyone. */
const MAX_TICKS_PER_LOOP = 10;
const STRIKES_BEFORE_KICK = 5;

export interface VillageOptions {
  maxPlayers: number;
  reconnectSeconds: number;
}

/** Filled in by the server's front door, never by the browser. */
export interface SeatOptions {
  playerId: string;
  name: string;
  look: number;
  ip: string;
  resume?: Body;
}

interface Resident {
  playerId: string;
  ip: string;
  sim: PlayerSim;
  state: PlayerState;
  strikes: number;
  /** Set once the player must not be allowed to reconnect. */
  evicted: boolean;
}

export interface TickStats {
  /** Average and worst milliseconds of work per loop since the last read. */
  avgMs: number;
  maxMs: number;
}

/**
 * The village itself. Exactly one exists for as long as the server runs.
 * (Colyseus calls this a "room"; players never see that word or any choice of rooms.)
 */
export class VillageRoom extends Room<{ state: VillageState }> {
  override state = new VillageState();
  override autoDispose = false;
  override maxMessagesPerSecond = 45;
  override seatReservationTimeout = 15;

  readonly #residents = new Map<string, Resident>();
  readonly #pendingSeats = new Map<string, { ip: string; expires: number }>();
  #reconnectSeconds = 20;
  #lastLoop = 0;
  #accumulator = 0;
  #sincePatch = 0;
  #work = { total: 0, loops: 0, max: 0 };

  override onCreate(options: VillageOptions): void {
    this.maxClients = options.maxPlayers;
    this.#reconnectSeconds = options.reconnectSeconds;
    void this.setPrivate(true);

    this.onMessageBytes(MSG.INPUT, (client: Client, data: unknown) => {
      const resident = this.#residents.get(client.sessionId);
      if (!resident) return;
      const batch = decodeInputs(data);
      if (batch) resident.sim.receive(batch.firstSeq, batch.steps);
      else this.#strike(client, resident);
    });
    this.onMessage("*", (client) => {
      const resident = this.#residents.get(client.sessionId);
      if (resident) this.#strike(client, resident);
    });

    this.patchRate = null; // patches are sent from the loop, right after the simulation
    this.#lastLoop = performance.now();
    this.setSimulationInterval(() => this.#loop(), TICK_MS);
  }

  // -- used by the front door ------------------------------------------------

  get online(): number {
    let n = 0;
    for (const r of this.#residents.values()) if (!r.state.away) n++;
    return n;
  }

  get freeSeats(): number {
    this.#expirePending();
    return Math.max(0, this.maxClients - this.#residents.size - this.#pendingSeats.size);
  }

  playersFrom(ip: string): number {
    this.#expirePending();
    let n = 0;
    for (const r of this.#residents.values()) if (r.ip === ip) n++;
    for (const p of this.#pendingSeats.values()) if (p.ip === ip) n++;
    return n;
  }

  /** Counts a seat as taken between "you may enter" and the browser arriving. */
  expect(playerId: string, ip: string): void {
    this.#pendingSeats.set(playerId, { ip, expires: Date.now() + this.seatReservationTimeout * 1000 });
  }

  hasPlayer(playerId: string): boolean {
    return [...this.#residents.values()].some((r) => r.playerId === playerId);
  }

  /**
   * Removes a player who is entering again from another tab, or after a refresh.
   * Returns where they stood, so they continue from the same spot.
   */
  evictForReturn(playerId: string): Body | undefined {
    this.#pendingSeats.delete(playerId);
    for (const [sessionId, r] of this.#residents) {
      if (r.playerId !== playerId) continue;
      r.evicted = true;
      const body = { ...r.sim.body };
      const client = this.clients.getById(sessionId);
      this.#remove(sessionId);
      client?.leave(CLOSE.REPLACED, "Opened somewhere else");
      return body;
    }
    return undefined;
  }

  readTickStats(): TickStats {
    const { total, loops, max } = this.#work;
    this.#work = { total: 0, loops: 0, max: 0 };
    return { avgMs: loops ? total / loops : 0, maxMs: max };
  }

  // -- player lifecycle ------------------------------------------------------

  override onJoin(client: Client, options: SeatOptions): void {
    this.#pendingSeats.delete(options.playerId);
    const spawn = this.#pickSpawn();
    const sim = new PlayerSim(options.resume ?? createBody(spawn.x, spawn.z, spawn.yaw));
    const state = new PlayerState();
    state.name = this.#uniqueName(options.name);
    state.look = options.look;
    state.away = false;
    const resident: Resident = { playerId: options.playerId, ip: options.ip, sim, state, strikes: 0, evicted: false };
    this.#publish(resident);
    this.#residents.set(client.sessionId, resident);
    this.state.players.set(client.sessionId, state);
  }

  override async onDrop(client: Client, code?: number): Promise<void> {
    const resident = this.#residents.get(client.sessionId);
    if (!resident || resident.evicted || code === CloseCode.WITH_ERROR || this.#reconnectSeconds === 0) return;
    resident.state.away = true;
    resident.sim.clearQueue();
    try {
      await this.allowReconnection(client, this.#reconnectSeconds);
    } catch {
      // Did not come back in time. Colyseus calls onLeave next.
    }
  }

  override onReconnect(client: Client): void {
    const resident = this.#residents.get(client.sessionId);
    if (!resident) {
      client.leave(CLOSE.REPLACED, "Opened somewhere else");
      return;
    }
    resident.state.away = false;
    resident.sim.dirty = true;
  }

  override onLeave(client: Client): void {
    this.#remove(client.sessionId);
  }

  override onUncaughtException(error: Error, where: string): void {
    // One bad message or tick must never take the shared world down.
    console.error(`[world] error in ${where}:`, error);
  }

  // -- simulation ------------------------------------------------------------

  #loop(): void {
    const started = performance.now();
    this.#accumulator += started - this.#lastLoop;
    this.#lastLoop = started;
    let ticks = Math.floor(this.#accumulator / TICK_MS);
    this.#accumulator -= ticks * TICK_MS;
    ticks = Math.min(ticks, MAX_TICKS_PER_LOOP);
    if (ticks === 0) return;

    for (const r of this.#residents.values()) r.sim.advance(ticks);

    this.#sincePatch += ticks;
    if (this.#sincePatch >= TICKS_PER_PATCH) {
      this.#sincePatch = 0;
      for (const [sessionId, r] of this.#residents) {
        if (!r.sim.dirty) continue;
        r.sim.dirty = false;
        this.#publish(r);
        this.clients.getById(sessionId)?.sendBytes(MSG.ACK, encodeAck(r.sim.lastSeq, r.sim.body));
      }
      this.broadcastPatch();
    }

    const spent = performance.now() - started;
    this.#work.total += spent;
    this.#work.loops++;
    this.#work.max = Math.max(this.#work.max, spent);
  }

  #publish({ sim: { body }, state }: Resident): void {
    state.x = toCm(body.x);
    state.y = toCm(body.y);
    state.z = toCm(body.z);
    state.yaw = toTurn(body.yaw);
    state.anim = animOf(body);
  }

  // -- helpers ---------------------------------------------------------------

  #remove(sessionId: string): void {
    this.#residents.delete(sessionId);
    this.state.players.delete(sessionId);
  }

  #strike(client: Client, resident: Resident): void {
    if (++resident.strikes < STRIKES_BEFORE_KICK) return;
    resident.evicted = true;
    this.#remove(client.sessionId);
    client.leave(CLOSE.KICKED, "Invalid messages");
  }

  #expirePending(): void {
    const now = Date.now();
    for (const [id, p] of this.#pendingSeats) if (p.expires < now) this.#pendingSeats.delete(id);
  }

  /** The spawn point furthest from everyone else, so nobody appears inside another player. */
  #pickSpawn(): (typeof SPAWNS)[number] {
    let best = SPAWNS[0]!;
    let bestGap = -1;
    const offset = Math.floor(Math.random() * SPAWNS.length);
    for (let i = 0; i < SPAWNS.length; i++) {
      const s = SPAWNS[(i + offset) % SPAWNS.length]!;
      let gap = Infinity;
      for (const { sim } of this.#residents.values()) gap = Math.min(gap, Math.hypot(sim.body.x - s.x, sim.body.z - s.z));
      if (gap > bestGap) {
        best = s;
        bestGap = gap;
      }
    }
    return best;
  }

  /** "#" is not allowed in chosen names, so "Unni#2" can't be faked. */
  #uniqueName(name: string): string {
    const taken = new Set([...this.#residents.values()].map((r) => r.state.name.toLowerCase()));
    let candidate = name;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${name}#${n}`;
    return candidate;
  }
}
