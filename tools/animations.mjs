/**
 * Shows how characters move, frame by frame, and measures what the eye forgives too easily.
 *
 *   npm run test:animations                 every movement
 *   npm run test:animations -- walk,land    only some
 *
 * Film strips go to test-results/animations.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = path.join(root, "test-results/animations");
await mkdir(out, { recursive: true });
const only = process.argv[2]?.split(",");

const server = await createServer({ root: path.join(root, "apps/web"), server: { port: 5198, strictPort: true, host: "127.0.0.1", hmr: false }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ channel: process.env.BROWSER ?? "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 700 } });
  page.on("pageerror", (e) => (failed++, console.log("error:", e.message)));
  await page.goto("http://127.0.0.1:5198/capture.html");
  await page.waitForFunction(() => "filmStrip" in window);
  for (const name of await page.evaluate(() => window.motions)) {
    if (only && !only.includes(name)) continue;
    // Everyone starts at a different point in their step, so take the worst of three.
    const runs = await page.evaluate((n) => [3, 2, 1].map((seed) => window.filmStrip(n, seed)), name);
    const slide = Math.max(...runs.map((r) => r.slide));
    const broken = runs.some((r) => r.broken);
    const { jump, joint } = runs.reduce((a, b) => (b.jump > a.jump ? b : a));
    await writeFile(path.join(out, `${name}.webp`), Buffer.from(runs[2].picture.split(",")[1], "base64"));
    // While speed or direction changes, no foot can stay perfectly still.
    const allowed = /start|stop|turn/.test(name) ? 2 : 0.3;
    const ok = !broken && slide < allowed && jump < 0.6;
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(10)} standing foot slides ${(slide * 100).toFixed(1)} cm/s, largest jerk ${((jump * 180) / Math.PI).toFixed(0)} degrees in one frame (${joint})${broken ? ", BROKEN NUMBERS" : ""}`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
