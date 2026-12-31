import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./app";
import { loadConfig } from "./config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const envFile = path.join(root, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const webDir = path.join(root, "apps/web/dist");
const config = loadConfig(existsSync(path.join(webDir, "index.html")) ? webDir : null);

const { port } = await startServer(config, { handleSignals: true });

const lan = Object.values(networkInterfaces())
  .flat()
  .find((n) => n?.family === "IPv4" && !n.internal)?.address;
console.log(`[server] The village is open on port ${port}. Room for ${config.maxPlayers} players.`);
if (config.webDir && !config.production) {
  console.log(`[server]   This computer:            http://localhost:${port}`);
  if (lan) console.log(`[server]   Phones on the same Wi-Fi: http://${lan}:${port}`);
}
