/**
 * Opens every page of the website on a computer and on a phone, follows the menu,
 * and reports broken images, errors, and pages that scroll sideways.
 *
 *   npm run build
 *   npm run test:site
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const PORT = 2598;
const base = `http://127.0.0.1:${PORT}`;
const out = path.join(root, "test-results/site");
await mkdir(out, { recursive: true });

const server = spawn(process.execPath, ["apps/server/dist/index.js"], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), SERVER_SECRET: randomBytes(32).toString("hex"), NODE_ENV: "production", ALLOWED_ORIGINS: "", YOUTUBE_CHANNEL_ID: "", YOUTUBE_CHANNEL_URL: "" },
  stdio: ["ignore", "ignore", "inherit"],
});
for (let i = 0; i < 60 && !(await fetch(`${base}/healthz`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 100));

const pages = { home: "/", world: "/world", stories: "/stories", story: "/stories/the-seventh-lamp", leaderboard: "/leaderboard", about: "/about", missing: "/nothing-here" };
let failed = 0;
const fail = (text) => {
  failed++;
  console.log(`FAIL  ${text}`);
};

const browser = await chromium.launch({ channel: "chrome" });
try {
  const visit = async (device, options) => {
    const context = await browser.newContext({ ...options, reducedMotion: "reduce" });
    await Promise.all(
      Object.entries(pages).map(async ([name, url]) => {
        const page = await context.newPage();
        page.on("console", (m) => m.type() === "error" && fail(`${device} ${name}: ${m.text()}`));
        page.on("pageerror", (e) => fail(`${device} ${name}: ${e.message}`));
        page.on("response", (r) => r.status() >= 400 && fail(`${device} ${name}: ${r.status()} ${r.url()}`));
        await page.goto(base + url, { waitUntil: "networkidle" });
        await page.locator("h1").waitFor();
        await page.evaluate(async () => {
          for (const img of document.images) img.loading = "eager";
          await document.fonts.ready;
          await Promise.all([...document.images].map((i) => i.decode().catch(() => undefined)));
        });
        const { broken, wide, headings } = await page.evaluate(() => ({
          broken: [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src),
          wide: document.documentElement.scrollWidth - innerWidth,
          headings: document.querySelectorAll("h1").length,
        }));
        if (broken.length) fail(`${device} ${name}: broken images ${broken}`);
        if (wide > 0) fail(`${device} ${name}: scrolls ${wide}px sideways`);
        if (headings !== 1) fail(`${device} ${name}: ${headings} main headings`);
        await page.screenshot({ path: path.join(out, `${name}-${device}.png`), fullPage: true });
        await page.close();
      }),
    );
    // Follow every menu link by clicking it
    const page = await context.newPage();
    await page.goto(base);
    for (const [label, heading] of [["World", "One village"], ["Stories", "Horror stories"], ["Leaderboard", "Leaderboard"], ["About", "Fear is better with company"], ["Home", "WELCOME TO CURSED MALLU"]]) {
      if (device === "phone") await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label, exact: true }).click();
      await page.getByRole("heading", { level: 1, name: heading }).waitFor({ timeout: 5000 });
    }
    console.log(`PASS  ${device}: ${Object.keys(pages).length} pages opened, menu works`);
    await context.close();
  };
  await visit("computer", { viewport: { width: 1360, height: 850 } });
  await visit("phone", { ...devices["Galaxy S9+"], viewport: { width: 360, height: 740 }, deviceScaleFactor: 1.5 });
} catch (error) {
  fail(error.message);
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `\n${failed} problem(s)` : "\nAll pages are fine");
process.exit(failed ? 1 : 0);
