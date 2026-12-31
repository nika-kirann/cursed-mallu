import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Guest identities. The server hands out "id.signature"; the browser keeps it and
 * shows it next time. Nobody can invent or alter one without the server's secret,
 * and no account, email or password is involved.
 */
export class Identities {
  readonly #secret: string;

  constructor(secret: string) {
    this.#secret = secret;
  }

  issue(): { playerId: string; token: string } {
    const playerId = `p_${randomBytes(9).toString("base64url")}`;
    return { playerId, token: `${playerId}.${this.#sign(playerId)}` };
  }

  /** Returns the player id, or null if the token was not issued by this server. */
  verify(token: unknown): string | null {
    if (typeof token !== "string" || token.length > 128) return null;
    const match = /^(p_[\w-]{12})\.([\w-]{43})$/.exec(token);
    if (!match) return null;
    const given = Buffer.from(match[2]!);
    const expected = Buffer.from(this.#sign(match[1]!));
    return given.length === expected.length && timingSafeEqual(given, expected) ? match[1]! : null;
  }

  #sign(playerId: string): string {
    return createHmac("sha256", this.#secret).update(`guest:${playerId}`).digest("base64url");
  }
}
