/**
 * The most important check in the project: do separate browsers really share one world?
 *
 *   npm run build
 *   npm run test:browsers
 *
 * To check the game online instead, give its address (the restart test is left out):
 *
 *   npm run test:browsers -- https://cursed-mallu.onrender.com
 *
 * Starts the built server, opens Chrome, Edge and a phone-sized Chrome as three different
 * players, and compares what each of them sees. Screenshots go to test-results/browsers.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const PORT = 2599;
const online = process.argv[2]?.replace(/\/$/, "");
const URL_ = online ?? `http://127.0.0.1:${PORT}`;
const out = path.join(root, "test-results/browsers");
const secret = randomBytes(32).toString("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!online && (!existsSync(path.join(root, "apps/server/dist/index.js")) || !existsSync(path.join(root, "apps/web/dist/index.html")))) {
  console.error("Run `npm run build` first.");
  process.exit(1);
}
await mkdir(out, { recursive: true });

let server;
async function startServer() {
  server = spawn(process.execPath, ["apps/server/dist/index.js"], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), SERVER_SECRET: secret, NODE_ENV: "production", ALLOWED_ORIGINS: "", YOUTUBE_CHANNEL_ID: "", YOUTUBE_CHANNEL_URL: "" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${URL_}/healthz`).then((r) => r.ok, () => false)) return;
    await sleep(100);
  }
  throw new Error("The server didn't start");
}

let failed = 0;
function check(what, ok, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${detail ? `  (${detail})` : ""}`);
}

const problems = [];
async function player(browser, label, name, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && problems.push(`${label}: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`${label}: ${e.message}`));
  await page.goto(`${URL_}/`);
  await page.getByRole("main").getByRole("link", { name: "Enter the world" }).click();
  await page.getByLabel("Your name in the village").fill(name);
  if (label === "chrome") await page.screenshot({ path: path.join(out, "enter.png") });
  await page.getByRole("button", { name: "Enter the village" }).click();
  await page.locator('.game[data-phase="playing"][data-ready="true"]').waitFor({ timeout: 30_000 });
  await page.keyboard.press("F3");
  await page.getByTestId("debug").waitFor();
  return { label, name, page, context };
}
const stats = async (p) => JSON.parse(await p.page.getByTestId("debug").getAttribute("data-stats"));
const seen = async (viewer, target) => (await stats(viewer)).others.find((o) => o.name === target.name);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

async function walk(p, ms) {
  await p.page.keyboard.down("KeyW");
  await sleep(ms);
  await p.page.keyboard.up("KeyW");
}

/** Moves one player and checks that the other browser watched it happen. */
async function watch(mover, viewer, move) {
  const before = await seen(viewer, mover);
  await move();
  await sleep(700);
  const own = await stats(mover);
  const after = await seen(viewer, mover);
  check(`${viewer.label} saw ${mover.label} move`, before && after && distance(before, after) > 1, before && after ? `${distance(before, after).toFixed(1)} m` : "not visible");
  check(`${viewer.label} and ${mover.label} agree where ${mover.label} is`, after && distance(own, after) < 0.15, after ? `${(distance(own, after) * 100).toFixed(1)} cm apart` : "not visible");
}

const gpu = ["--enable-gpu", "--ignore-gpu-blocklist"];
let chrome;
let edge;
try {
  if (!online) await startServer();
  [chrome, edge] = await Promise.all([chromium.launch({ channel: "chrome", args: gpu }), chromium.launch({ channel: "msedge", args: gpu })]);
  const desktop = { viewport: { width: 1280, height: 720 } };
  const [a, b, c] = await Promise.all([
    player(chrome, "chrome", "ChromePlayer", desktop),
    player(edge, "edge", "EdgePlayer", desktop),
    player(chrome, "phone", "PhonePlayer", { ...devices["Pixel 7 landscape"] }),
  ]);
  await sleep(800);

  for (const p of [a, b, c]) {
    const names = (await stats(p)).others.map((o) => o.name).sort();
    check(`${p.label} sees the two others`, ["ChromePlayer", "EdgePlayer", "PhonePlayer"].filter((n) => n !== p.name).every((n) => names.includes(n)), names.join(", "));
  }
  const status = await fetch(`${URL_}/api/status`).then((r) => r.json());
  check("the server counts three real players", online ? status.online >= 3 : status.online === 3, `${status.online}`);

  await watch(a, b, () => walk(a, 1500));
  await watch(b, a, () => walk(b, 1500));

  // A thumb on the joystick, sent as real touch events
  const touch = await c.context.newCDPSession(c.page);
  const box = await c.page.getByTestId("joystick").boundingBox();
  const at = { x: box.x + 95, y: box.y + box.height - 90 };
  await watch(c, a, async () => {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x, y: at.y - 60 }] });
    await sleep(800);
    await c.page.screenshot({ path: path.join(out, "phone.png") });
    await sleep(500);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  });

  await Promise.all([a, b].map((p) => p.page.screenshot({ path: path.join(out, `${p.label}.png`) })));
  for (const p of [a, b, c]) {
    const s = await stats(p);
    const ping = (await p.page.locator(".game").innerText()).match(/\d+ ms/)?.[0];
    console.log(`      ${p.label}: ${ping} to the server, ${s.fps} fps, ${s.quality} graphics, ${s.drawCalls} draw calls, ${Math.round(s.triangles / 1000)}k triangles, last correction ${(s.correction * 100).toFixed(1)} cm`);
  }

  // The menu opens, and the character stops
  await a.page.getByRole("button", { name: "Menu" }).click();
  await a.page.screenshot({ path: path.join(out, "menu.png") });
  await a.page.getByRole("button", { name: "low" }).click();
  await a.page.getByRole("button", { name: "Continue" }).click();
  await a.page.waitForFunction(() => JSON.parse(document.querySelector("[data-testid=debug]").dataset.stats).quality === "low", null, { timeout: 8000 });
  check("graphics can be changed while playing", true);

  // Pull the plug on the server, then bring it back
  if (!online) {
  server.kill("SIGKILL");
  await a.page.locator('.game[data-phase="reconnecting"]').waitFor({ timeout: 10_000 });
  check("a lost connection is shown", await a.page.getByText("Connection lost.").isVisible());
  await startServer();
  await Promise.all([a, b, c].map((p) => p.page.locator('.game[data-phase="playing"]').waitFor({ timeout: 45_000 })));
  await sleep(1500);
  const back = await Promise.all([a, b, c].map(async (p) => (await stats(p)).others.length));
  check("everyone found each other again after a server restart", back.every((n) => n === 2), back.join(", "));
  }

  // Leaving is real too
  await b.page.getByRole("button", { name: "Menu" }).click();
  await b.page.getByRole("button", { name: "Leave the village" }).click();
  await b.page.getByRole("heading", { level: 1 }).waitFor();
  await sleep(1000);
  check("leaving removes the player for everyone", !(await seen(a, b)));

  const real = problems.filter((p) => !/ERR_CONNECTION|WebSocket connection|Failed to load resource/.test(p));
  check("no errors in any browser", real.length === 0, [...new Set(real)].join(" | "));
} catch (error) {
  failed++;
  console.error("FAIL ", error);
  console.error(problems);
} finally {
  await Promise.all([chrome?.close(), edge?.close()]);
  server?.kill();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
