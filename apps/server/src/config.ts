import { randomBytes } from "node:crypto";

export interface Config {
  port: number;
  production: boolean;
  /** Signs guest identities. Changing it gives every guest a new identity. */
  secret: string;
  /** Most players the one shared world will hold. Everyone else waits in line. */
  maxPlayers: number;
  maxWaiting: number;
  maxPerIp: number;
  /** How long a dropped player keeps their place. */
  reconnectSeconds: number;
  /** Websites allowed to connect, besides the one this server hosts itself. */
  allowedOrigins: string[];
  /** Number of reverse proxies in front of this server (the log suggests it after the first visit). */
  trustProxy: number;
  youtubeChannelId: string | null;
  youtubeChannelUrl: string | null;
  /** Folder of the built website, or null to run the game server alone. */
  webDir: string | null;
}

function integer(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} must be a whole number from ${min} to ${max}, but is "${raw}".`);
  return n;
}

export function loadConfig(webDir: string | null): Config {
  const production = process.env.NODE_ENV === "production";
  let secret = process.env.SERVER_SECRET?.trim() ?? "";
  if (secret && secret.length < 32) throw new Error("SERVER_SECRET must be at least 32 characters long.");
  if (!secret) {
    secret = randomBytes(32).toString("hex");
    if (production) console.warn("[config] SERVER_SECRET is not set. Guests will get a new identity after every restart.");
  }

  const channelId = process.env.YOUTUBE_CHANNEL_ID?.trim() || null;
  if (channelId && !/^UC[\w-]{22}$/.test(channelId)) throw new Error('YOUTUBE_CHANNEL_ID must look like "UC" followed by 22 characters.');
  const channelUrl = process.env.YOUTUBE_CHANNEL_URL?.trim() || (channelId ? `https://www.youtube.com/channel/${channelId}` : null);
  if (channelUrl && !/^https:\/\/(www\.)?youtube\.com\//.test(channelUrl)) throw new Error("YOUTUBE_CHANNEL_URL must start with https://www.youtube.com/");

  return {
    port: integer("PORT", 2567, 0, 65535),
    production,
    secret,
    maxPlayers: integer("MAX_PLAYERS", 30, 1, 200),
    maxWaiting: integer("MAX_WAITING", 200, 0, 5000),
    maxPerIp: integer("MAX_PLAYERS_PER_IP", 10, 1, 200),
    reconnectSeconds: integer("RECONNECT_SECONDS", 20, 0, 120),
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean),
    trustProxy: integer("TRUST_PROXY", 0, 0, 5),
    youtubeChannelId: channelId,
    youtubeChannelUrl: channelUrl,
    webDir,
  };
}
