/**
 * What happens when the village is full? Runs a server with room for one player and
 * checks that the second person waits in line and then walks in without doing anything.
 *
 *   npm run build
 *   npm run test:full
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const PORT = 2597;
const base = `http://127.0.0.1:${PORT}`;
const out = path.join(root, "test-results/full");
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, ["apps/server/dist/index.js"], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), MAX_PLAYERS: "1", SERVER_SECRET: randomBytes(32).toString("hex"), NODE_ENV: "production", ALLOWED_ORIGINS: "" },
  stdio: ["ignore", "ignore", "inherit"],
});
for (let i = 0; i < 60 && !(await fetch(`${base}/healthz`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 100));

let failed = false;
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const enter = async (name, options) => {
    const page = await (await browser.newContext(options)).newPage();
    await page.goto(`${base}/play`);
    await page.getByLabel("Your name in the village").waitFor();
    await page.screenshot({ path: path.join(out, `form-${name}.png`) });
    await page.getByLabel("Your name in the village").fill(name);
    await page.getByRole("button", { name: "Enter the village" }).click();
    return page;
  };
  const inside = (page) => page.locator('.game[data-phase="playing"][data-ready="true"]').waitFor({ timeout: 20_000 });

  const first = await enter("Inside", { viewport: { width: 1000, height: 640 } });
  await inside(first);
  const second = await enter("Outside", { ...devices["Pixel 7 landscape"] });
  await second.getByText("The village is full. You're next in line.").waitFor({ timeout: 10_000 });
  await second.waitForTimeout(1500);
  await second.screenshot({ path: path.join(out, "waiting.png") });
  console.log("PASS  the second player is told the village is full and that they're next");

  await first.getByRole("button", { name: "Menu" }).click();
  await first.getByRole("button", { name: "Leave the village" }).click();
  const began = Date.now();
  await inside(second);
  console.log(`PASS  they walked in by themselves ${((Date.now() - began) / 1000).toFixed(1)} s after a place was free`);
  await second.waitForTimeout(700);
  await second.screenshot({ path: path.join(out, "landscape.png") });
} catch (error) {
  failed = true;
  console.error("FAIL ", error.message);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
