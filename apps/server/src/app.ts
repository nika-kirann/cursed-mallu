import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { WORLD_ROOM } from "@cursed/shared";
import type { AddressInfo } from "node:net";
import type { Config } from "./config";
import { FrontDoor } from "./networking/frontDoor";
import { originAllowed } from "./networking/guards";
import { setupHttp } from "./networking/http";
import { Identities } from "./players/identity";
import { VillageRoom } from "./world/VillageRoom";
import { VideoFeed } from "./youtube";

export interface RunningServer {
  port: number;
  door: FrontDoor;
  stop(): Promise<void>;
}

export async function startServer(config: Config, options: { handleSignals?: boolean } = {}): Promise<RunningServer> {
  // Colyseus normally lets browsers create, list and pick rooms. None of that is
  // available here: seats are only ever handed out by the front door.
  matchMaker.controller.exposedMethods = [];

  const door = new FrontDoor(config, new Identities(config.secret));
  const videos = new VideoFeed(config);

  const transport = new WebSocketTransport({
    maxPayload: 1024,
    pingInterval: 4000,
    pingMaxRetries: 2,
    beforeUpgrade: (_request, context) => {
      const allowed = originAllowed(context.headers.get("origin"), context.headers.get("host"), config);
      return allowed ? undefined : new Response("This website is not allowed to use the game server.", { status: 403 });
    },
  });

  const server = new Server({
    greet: false,
    gracefullyShutdown: options.handleSignals ?? false,
    transport,
    express: (app) => setupHttp(app, config, door, videos),
  });
  server.define(WORLD_ROOM, VillageRoom);

  await server.listen(config.port);
  await door.world();

  const address = transport.server?.address() as AddressInfo;
  return { port: address.port, door, stop: () => server.gracefullyShutdown(false) };
}
