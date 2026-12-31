import { randomBytes } from "node:crypto";
import { matchMaker } from "@colyseus/core";
import { type EnterResponse, PROTOCOL_VERSION, WORLD_ROOM, cleanLook, cleanName } from "@cursed/shared";
import type { Config } from "../config";
import type { Identities } from "../players/identity";
import type { SeatOptions, VillageOptions, VillageRoom } from "../world/VillageRoom";

const POLL_MS = 3000;
/** Someone who stops asking has closed the page and loses their place. */
const TICKET_LIFETIME_MS = 12_000;

/**
 * The one way into the one world. If there is a free seat the player gets it;
 * otherwise they join a single, first-come-first-served line. It never opens
 * a second copy of the world.
 */
export class FrontDoor {
  readonly #config: Config;
  readonly #identities: Identities;
  /** Insertion order is the order of the line. */
  readonly #line = new Map<string, { lastSeen: number; ip: string }>();
  #worldId: string | null = null;
  #opening: Promise<VillageRoom> | null = null;

  constructor(config: Config, identities: Identities) {
    this.#config = config;
    this.#identities = identities;
  }

  /** Returns the running world, creating it only if there is none. */
  async world(): Promise<VillageRoom> {
    const running = this.runningWorld;
    if (running) return running;
    this.#opening ??= matchMaker
      .createRoom(WORLD_ROOM, { maxPlayers: this.#config.maxPlayers, reconnectSeconds: this.#config.reconnectSeconds } satisfies VillageOptions)
      .then((listing) => {
        this.#worldId = listing.roomId;
        return this.runningWorld!;
      })
      .finally(() => {
        this.#opening = null;
      });
    return this.#opening;
  }

  get runningWorld(): VillageRoom | null {
    if (!this.#worldId) return null;
    return (matchMaker.getLocalRoomById(this.#worldId) as unknown as VillageRoom | undefined) ?? null;
  }

  get waiting(): number {
    this.#expire();
    return this.#line.size;
  }

  async enter(body: unknown, ip: string): Promise<EnterResponse> {
    if (typeof body !== "object" || body === null) return { status: "refused", code: "invalid", reason: "Invalid request." };
    const request = body as Record<string, unknown>;
    if (request.version !== PROTOCOL_VERSION) {
      return { status: "refused", code: "outdated", reason: "The village has changed. Refresh the page to get the latest version." };
    }
    const name = cleanName(request.name);
    if (!name.ok) return { status: "refused", code: "name", reason: name.reason };

    const world = await this.world();
    const known = this.#identities.verify(request.token);
    const returning = known !== null && world.hasPlayer(known);

    if (!returning) {
      const ticket = typeof request.ticket === "string" ? request.ticket : "";
      const verdict = this.#standInLine(ticket, ip, world);
      if (verdict) return verdict;
    }

    const identity = known ? { playerId: known, token: request.token as string } : this.#identities.issue();
    // From here to reserveSeatFor there is no waiting, so two requests can't claim the same seat.
    const resume = world.evictForReturn(identity.playerId);
    world.expect(identity.playerId, ip);
    const seatOptions: SeatOptions = { playerId: identity.playerId, name: name.name, look: cleanLook(request.look), ip, resume };
    const listing = await matchMaker.getRoomById(world.roomId);
    const seat = await matchMaker.reserveSeatFor(listing, seatOptions);
    return { status: "admitted", seat, token: identity.token, playerId: identity.playerId };
  }

  /** Returns null when it is this player's turn. */
  #standInLine(ticket: string, ip: string, world: VillageRoom): EnterResponse | null {
    this.#expire();
    if (world.playersFrom(ip) >= this.#config.maxPerIp) {
      return { status: "refused", code: "too_many", reason: "Too many players are already connected from your network." };
    }
    const held = this.#line.get(ticket);
    const ahead = held ? [...this.#line.keys()].indexOf(ticket) : this.#line.size;
    if (ahead < world.freeSeats) {
      this.#line.delete(ticket);
      return null;
    }
    if (held) {
      held.lastSeen = Date.now();
    } else {
      const mine = [...this.#line.values()].filter((w) => w.ip === ip).length;
      if (this.#line.size >= this.#config.maxWaiting || mine >= this.#config.maxPerIp) {
        return { status: "refused", code: "busy", reason: "The village and its waiting line are both full. Try again in a few minutes." };
      }
      ticket = randomBytes(12).toString("base64url");
      this.#line.set(ticket, { lastSeen: Date.now(), ip });
    }
    return { status: "waiting", ticket, position: ahead + 1, waiting: this.#line.size, capacity: this.#config.maxPlayers, retryMs: POLL_MS };
  }

  #expire(): void {
    const oldest = Date.now() - TICKET_LIFETIME_MS;
    for (const [id, w] of this.#line) if (w.lastSeen < oldest) this.#line.delete(id);
  }
}
