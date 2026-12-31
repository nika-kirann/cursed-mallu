/**
 * Fills the village with running players and measures what the server goes through.
 *
 *   npm run test:load              30 players
 *   npm run test:load -- 60        60 players
 *
 * The players run on the same computer as the server, so a real server has less to do.
 */
import { createServer, connect } from "node:net";
import { Bot, sleep, start, until } from "../apps/server/test/bot";

const count = Number(process.argv[2] ?? 30);
const SECONDS = 15;
const server = await start({ maxPlayers: count, maxWaiting: 100 });
const room = await server.door.world();

// One player connects through this relay so its real traffic can be counted.
let down = 0;
let up = 0;
const relay = createServer((client) => {
  const upstream = connect(server.port, "127.0.0.1");
  client.on("data", (d) => (up += d.length)).on("error", () => upstream.destroy());
  upstream.on("data", (d) => (down += d.length)).on("error", () => client.destroy());
  client.pipe(upstream).pipe(client);
});
await new Promise<void>((ready) => relay.listen(0, "127.0.0.1", ready));
const relayPort = (relay.address() as { port: number }).port;

const began = Date.now();
const bots = Array.from({ length: count }, (_, i) => new Bot(i === 0 ? relayPort : server.port, `Runner${i + 1}`));
// The server limits how fast one address may join, so a big crowd arrives over a few seconds.
await Promise.all(bots.map((b, i) => sleep(Math.max(0, i - 25) * 220).then(() => b.play())));
await until("everyone sees everyone", () => bots.every((b) => b.link.players?.size === count), 15_000);
console.log(`${count} players were in one world after ${Date.now() - began} ms`);

const wander = setInterval(() => {
  for (const b of bots) if (Math.random() < 0.3) b.input = { angle: Math.random() * Math.PI * 2, amount: 1, run: true, jump: Math.random() < 0.2 };
}, 500);
await sleep(1000);
down = up = 0;
room.readTickStats();
await sleep(SECONDS * 1000);
const work = room.readTickStats();
const rates = { down: down / SECONDS / 1024, up: up / SECONDS / 1024 };
clearInterval(wander);

const worst = Math.max(...bots.map((b) => b.link.predictor.lastCorrection));
const playing = bots.filter((b) => b.link.phase.kind === "playing").length;
const hourly = (rates.down * 3600) / 1024;
console.log(`Still playing after ${SECONDS} s:      ${playing} of ${count}`);
console.log(`Server work per step:         ${work.avgMs.toFixed(2)} ms on average, ${work.maxMs.toFixed(1)} ms at worst (33 ms available)`);
console.log(`Memory, server and bots:      ${Math.round(process.memoryUsage().rss / 1048576)} MB`);
console.log(`Traffic for one player:       ${rates.down.toFixed(1)} KB/s down, ${rates.up.toFixed(1)} KB/s up (${hourly.toFixed(0)} MB per hour down)`);
console.log(`Traffic for the whole server: ${((hourly * count) / 1024).toFixed(2)} GB out per hour with ${count} players running`);
console.log(`Largest position correction:  ${(worst * 100).toFixed(1)} cm`);

const ok = playing === count && work.avgMs < 10 && worst < 0.5;
console.log(ok ? "\nPASS" : "\nFAIL");
await Promise.all(bots.map((b) => b.stop()));
relay.close();
await server.stop();
process.exit(ok ? 0 : 1);
