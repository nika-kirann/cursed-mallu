import path from "node:path";
import express, { type Application, type NextFunction, type Request, type Response } from "express";
import { LEADERBOARD_CATEGORIES, type LeaderboardResponse, type WorldStatus } from "@cursed/shared";
import type { Config } from "../config";
import type { VideoFeed } from "../youtube";
import type { FrontDoor } from "./frontDoor";
import { RateLimiter, originAllowed } from "./guards";

const CONTENT_SECURITY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://i.ytimg.com",
  "font-src 'self'",
  "connect-src 'self' ws: wss: https:",
  "frame-src https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function setupHttp(app: Application, config: Config, door: FrontDoor, videos: VideoFeed): void {
  const enterLimit = new RateLimiter(30, 5);
  const readLimit = new RateLimiter(120, 20);

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use((_req, res, next) => {
    res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Content-Security-Policy": CONTENT_SECURITY });
    next();
  });

  app.get("/healthz", (_req, res) => {
    const up = door.runningWorld !== null;
    res.status(up ? 200 : 503).json({ ok: up });
  });

  const api = express.Router();
  let proxiesReported = false;
  api.use((req, res, next) => {
    // Hosts rarely document this number, so the first visit after a start reports it. Addresses are not logged.
    if (!proxiesReported && config.production) {
      proxiesReported = true;
      const seen = req.get("x-forwarded-for")?.split(",").length ?? 0;
      console.log(`[proxy] The first visitor came through ${seen} proxies. TRUST_PROXY is ${config.trustProxy}${seen === config.trustProxy ? ", which matches." : `, but should probably be ${seen}.`}`);
    }
    const origin = req.get("origin");
    if (!originAllowed(origin, req.get("host"), config)) {
      res.status(403).json({ error: "This website is not allowed to use the game server." });
      return;
    }
    if (origin) res.set({ "Access-Control-Allow-Origin": origin, Vary: "Origin", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" });
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    res.set("Cache-Control", "no-store");
    const limiter = req.path === "/enter" ? enterLimit : readLimit;
    if (!limiter.allow(req.ip ?? "unknown")) {
      res.status(429).json({ status: "refused", code: "busy", reason: "Too many attempts. Wait a few seconds and try again." });
      return;
    }
    next();
  });

  api.post("/enter", express.json({ limit: "2kb" }), async (req, res) => {
    res.json(await door.enter(req.body, req.ip ?? "unknown"));
  });

  api.get("/status", (_req, res) => {
    const world = door.runningWorld;
    const status: WorldStatus = { up: world !== null, online: world?.online ?? 0, waiting: door.waiting, capacity: config.maxPlayers, event: null };
    res.json(status);
  });

  api.get("/videos", async (_req, res) => {
    res.json(await videos.latest());
  });

  api.get("/leaderboard", (req, res) => {
    const category = LEADERBOARD_CATEGORIES.find((c) => c.id === req.query.category)?.id ?? "level";
    // Nothing is recorded yet, and the page says so. Real rankings arrive with player progression.
    const answer: LeaderboardResponse = { recording: false, category, entries: [] };
    res.json(answer);
  });

  api.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use("/api", api);

  if (config.webDir) {
    const index = path.join(config.webDir, "index.html");
    app.use("/assets", express.static(path.join(config.webDir, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
    app.use(express.static(config.webDir, { maxAge: "1h", index: false }));
    app.use((req, res, next) => {
      if (req.method !== "GET" || path.extname(req.path)) return next();
      res.set("Cache-Control", "no-cache");
      res.sendFile(index);
    });
  }

  app.use((_req, res) => {
    res.status(404).type("text/plain").send("Not found");
  });

  // Express recognises error handlers by their four parameters.
  app.use((error: Error & { status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    const status = error.status && error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error("[http]", error);
    res.status(status).json({ status: "refused", code: "invalid", reason: status === 500 ? "Something went wrong on the server. Try again." : "Invalid request." });
  });
}
