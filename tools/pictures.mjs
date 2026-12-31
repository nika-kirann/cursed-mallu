/**
 * Photographs the real game world.
 *
 *   node tools/pictures.mjs                    makes the website's images
 *   node tools/pictures.mjs --review <folder>  takes a tour of every place, for checking changes
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

/** People are [x, z, facing, character, speed]. Heights are measured from the ground. */
const SITE = {
  village: {
    size: [1920, 1080],
    // The left half stays calm because the headline sits there.
    camera: [9, 1.25, 14], target: [-3.1, 2.75, 3.6], fov: 50,
    people: [[6.9, 8.9, -2.6, 0, 3.3], [6.6, 5.2, 0.35, 1, 0], [4.5, 7.4, -2.4, 3, 3.3], [1.3, 6.3, 0.9, 4, 0]],
  },
  "village-phone": {
    // Phones show the headline over the lower half, so everyone stands in the upper half.
    size: [900, 1500],
    camera: [6.6, 1.5, 14], target: [2.2, -1.35, 5.4], fov: 66,
    people: [[4.9, 8.4, -2.6, 0, 3.3], [2.5, 7.6, 0.55, 1, 0], [4.2, 5.0, 0.25, 4, 0]],
  },
  tharavadu: {
    size: [1280, 800],
    camera: [-7, 1.5, -42.5], target: [1.5, 3.4, -62], fov: 55,
    people: [[-0.6, -49.6, 3.14, 5, 3.3], [1.1, -48.2, 3.1, 1, 3.3]],
  },
  forest: {
    size: [960, 720],
    camera: [-64.5, 1.5, -13], target: [-78, 1.7, -16], fov: 48,
    people: [[-69.6, -14, -1.7, 3, 0]],
  },
};

const spawnPeople = [[3, 6, 2.6, 0, 0], [4.4, 6.6, 2.9, 1, 3.3], [5.8, 6.9, 3.3, 2, 6.2], [1.6, 6.8, 3.1, 3, 0], [0.2, 6.9, 3, 4, 3.3], [-1.3, 7, 2.9, 5, 6.2]];
const pair = [0.3, 1.57, 3.1, -0.9].flatMap((yaw, i) => [[-1.05 + i * 1.55 - 1, 8.5, yaw, 1, 0], [-0.3 + i * 1.55 - 1, 8.5, yaw, 3, 0]]);
const REVIEW = {
  women: { size: [1500, 700], camera: [1.65, 1.15, 14], target: [1.65, 0.95, 8.5], fov: 24, people: pair },
  faces: { size: [1200, 700], camera: [0.4, 1.5, 9.3], target: [0.4, 1.42, 7], fov: 36, people: [[-0.45, 7, 0.1, 0, 0], [0.12, 7, 0.1, 1, 0], [0.7, 7, 0.1, 3, 0], [1.25, 7, 0.1, 2, 0]] },
  "characters-front": { camera: [2.2, 1.3, 2.4 + 9.5], target: [2.2, 0.9, 6.7], fov: 42, people: spawnPeople.map(([x, z, , l, s]) => [x, z, 0.35, l, s]) },
  "characters-side": { camera: [2.2, 1.3, 2.4 + 9.5], target: [2.2, 0.9, 6.7], fov: 42, people: spawnPeople.map(([x, z, , l, s]) => [x, z, 1.5, l, s]) },
  square: { camera: [0, 2.4, 15], target: [0, 1.6, 0], people: spawnPeople },
  "square-shop": { camera: [4, 2, 6], target: [13, 1.4, 1], people: [[8, 3, 1.5, 4, 0]] },
  "square-board": { camera: [7.5, 1.8, -4], target: [8.5, 1.8, -11] },
  tharavadu: { camera: [2, 2, -45], target: [0, 3, -62], people: [[0, -50, 3.1, 0, 3.3]] },
  "tharavadu-court": { camera: [-3.2, 2.4, -69], target: [1.5, 1.4, -74], people: [[1.8, -72, -2, 1, 0]] },
  "tharavadu-room": { camera: [8, 2.2, -72.4], target: [11.5, 1.2, -65] },
  temple: { camera: [55, 2.2, -4], target: [72, 2, -8], people: [[60, -7, 1.5, 4, 3.3]] },
  forest: { camera: [-60, 1.8, -10], target: [-78, 1.8, -16] },
  river: { camera: [-7, 2.2, 32], target: [3, 0.4, 50], people: [[0, 40, 0, 2, 3.3]] },
  cremation: { camera: [2, 2, 68], target: [12, 1, 78] },
  tunnel: { camera: [-20, 1.8, 61], target: [-24, 1.4, 68] },
  "square-low": { quality: "low", camera: [0, 2.4, 15], target: [0, 1.6, 0], people: spawnPeople },
};

const review = process.argv.indexOf("--review");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
const shots = review > 0 ? REVIEW : SITE;
const out = review > 0 ? path.resolve(process.argv[review + 1]) : path.join(root, "apps/web/public/images");
await mkdir(out, { recursive: true });

const server = await createServer({ root: path.join(root, "apps/web"), server: { port: 5199, strictPort: true, host: "127.0.0.1", hmr: false }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ channel: process.env.BROWSER ?? "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  for (const [name, { size = [1120, 630], ...shot }] of Object.entries(shots)) {
    if (only && !only.includes(name)) continue;
    const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
    page.on("console", (m) => m.type() === "error" && console.log(name, "console:", m.text()));
    page.on("pageerror", (e) => console.log(name, "error:", e.message));
    await page.goto("http://127.0.0.1:5199/capture.html");
    await page.waitForFunction(() => "capture" in window);
    const started = Date.now();
    const data = await page.evaluate((s) => window.capture(s), shot);
    const bytes = Buffer.from(data.split(",")[1], "base64");
    await writeFile(path.join(out, `${name}.webp`), bytes);
    console.log(`${name}: ${Math.round(bytes.length / 1024)} KB in ${Date.now() - started} ms`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
